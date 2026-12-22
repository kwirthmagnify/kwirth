/*
    OTLP/HTTP protobuf → the same object OTLP/HTTP JSON would have sent, so the parsers in index.ts serve both.

    A hand-written decoder of the protobuf wire format, only for the messages of the three OTLP export
    requests, instead of protobufjs plus the .proto files: an extension has to weigh little, and this is all
    that is needed to read them. Field numbers are those of opentelemetry-proto (v1); the tests check them by
    serializing the same telemetry with the official OpenTelemetry serializers, in protobuf and in JSON, and
    comparing what comes out of the provider.

    It follows the OTLP JSON mapping (https://opentelemetry.io/docs/specs/otlp/#json-protobuf-encoding):
      - field names in lowerCamelCase;
      - trace and span ids as HEX strings (not base64, as the generic protobuf JSON mapping would have them);
      - 64-bit integers (timestamps in nanoseconds, counts, intValue) as decimal STRINGS, which do not lose
        precision: a timestamp in nanoseconds does not fit in a JavaScript number;
      - enums as their number;
      - bytesValue in base64.
    Unknown fields are skipped, as protobuf requires, so a newer exporter does not break it.
*/

type Obj = Record<string, unknown>

const WIRE_VARINT = 0
const WIRE_FIXED64 = 1
const WIRE_LEN = 2
const WIRE_FIXED32 = 5

class ProtoReader {
    private pos: number
    constructor(private readonly buf: Buffer, start = 0, private readonly end = buf.length) {
        this.pos = start
    }

    done = (): boolean => this.pos >= this.end

    varint = (): bigint => {
        let result = 0n
        let shift = 0n
        for (;;) {
            if (this.pos >= this.end) throw new Error('truncated varint')
            const b = this.buf[this.pos++]
            result |= BigInt(b & 0x7f) << shift
            if ((b & 0x80) === 0) return result
            shift += 7n
            if (shift > 63n) throw new Error('varint too long')
        }
    }

    tag = (): { field: number, wire: number } => {
        const t = Number(this.varint())
        return { field: t >>> 3, wire: t & 7 }
    }

    private take = (n: number): number => {
        if (this.pos + n > this.end) throw new Error('truncated field')
        const at = this.pos
        this.pos += n
        return at
    }

    fixed64 = (): bigint => this.buf.readBigUInt64LE(this.take(8))
    sfixed64 = (): bigint => this.buf.readBigInt64LE(this.take(8))
    double = (): number => this.buf.readDoubleLE(this.take(8))
    fixed32 = (): number => this.buf.readUInt32LE(this.take(4))

    // a length-delimited field: the reader of its content, which the caller decodes as the message it is
    sub = (): ProtoReader => {
        const len = Number(this.varint())
        const at = this.take(len)
        return new ProtoReader(this.buf, at, at + len)
    }

    bytes = (): Buffer => {
        const len = Number(this.varint())
        const at = this.take(len)
        return this.buf.subarray(at, at + len)
    }

    string = (): string => this.bytes().toString('utf-8')

    skip = (wire: number): void => {
        switch (wire) {
            case WIRE_VARINT: this.varint(); break
            case WIRE_FIXED64: this.take(8); break
            case WIRE_LEN: this.take(Number(this.varint())); break
            case WIRE_FIXED32: this.take(4); break
            default: throw new Error(`unsupported wire type ${wire}`)
        }
    }
}

// A packed repeated field (proto3's default for scalars) or, as protobuf allows, the same field unpacked.
const readRepeated = <T>(r: ProtoReader, wire: number, one: (r: ProtoReader) => T, into: T[]): void => {
    if (wire === WIRE_LEN) {
        const packed = r.sub()
        while (!packed.done()) into.push(one(packed))
    }
    else into.push(one(r))
}

// Decodes a message: 'onField' handles the fields it knows and returns false for the rest, which are skipped.
const readMessage = (r: ProtoReader, onField: (field: number, wire: number) => boolean): void => {
    while (!r.done()) {
        const { field, wire } = r.tag()
        if (!onField(field, wire)) r.skip(wire)
    }
}

const push = (o: Obj, key: string, value: unknown): void => {
    const arr = (o[key] as unknown[] | undefined) ?? []
    arr.push(value)
    o[key] = arr
}

const hex = (b: Buffer): string => b.toString('hex')
// proto3 zigzag for sint32
const zigzag = (n: bigint): number => Number((n >> 1n) ^ -(n & 1n))
// int64 as a varint is two's complement: above 2^63 it is negative
const int64 = (n: bigint): bigint => BigInt.asIntN(64, n)

// ─── common ───────────────────────────────────────────────────────────────────

const anyValue = (r: ProtoReader): Obj => {
    const o: Obj = {}
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.stringValue = r.string(); return true
            case 2: o.boolValue = r.varint() !== 0n; return true
            case 3: o.intValue = int64(r.varint()).toString(); return true
            case 4: o.doubleValue = r.double(); return true
            case 5: o.arrayValue = valueList(r.sub(), anyValue); return true
            case 6: o.kvlistValue = valueList(r.sub(), keyValue); return true
            case 7: o.bytesValue = r.bytes().toString('base64'); return true
            default: return false
        }
    })
    return o
}

// ArrayValue and KeyValueList: both are { values: [...] } on field 1
const valueList = (r: ProtoReader, item: (r: ProtoReader) => Obj): Obj => {
    const values: Obj[] = []
    readMessage(r, (f) => {
        if (f !== 1) return false
        values.push(item(r.sub()))
        return true
    })
    return { values }
}

const keyValue = (r: ProtoReader): Obj => {
    const o: Obj = {}
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.key = r.string(); return true
            case 2: o.value = anyValue(r.sub()); return true
            default: return false
        }
    })
    return o
}

const resource = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: push(o, 'attributes', keyValue(r.sub())); return true
            case 2: o.droppedAttributesCount = Number(r.varint()); return true
            default: return false
        }
    })
    return o
}

const scope = (r: ProtoReader): Obj => {
    const o: Obj = {}
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.name = r.string(); return true
            case 2: o.version = r.string(); return true
            case 3: push(o, 'attributes', keyValue(r.sub())); return true
            case 4: o.droppedAttributesCount = Number(r.varint()); return true
            default: return false
        }
    })
    return o
}

/*
    The three requests share their outer layers: Resource<X>s { resource = 1, scope<X>s = 2, schemaUrl = 3 }
    and Scope<X>s { scope = 1, items = 2, schemaUrl = 3 }. Only the names and the item change.
*/
const exportRequest = (buf: Buffer, outer: string, middle: string, items: string, item: (r: ProtoReader) => Obj): Obj => {
    const scopeGroup = (r: ProtoReader): Obj => {
        const o: Obj = { [items]: [] }
        readMessage(r, (f) => {
            switch (f) {
                case 1: o.scope = scope(r.sub()); return true
                case 2: push(o, items, item(r.sub())); return true
                case 3: o.schemaUrl = r.string(); return true
                default: return false
            }
        })
        return o
    }
    const resourceGroup = (r: ProtoReader): Obj => {
        const o: Obj = { [middle]: [] }
        readMessage(r, (f) => {
            switch (f) {
                case 1: o.resource = resource(r.sub()); return true
                case 2: push(o, middle, scopeGroup(r.sub())); return true
                case 3: o.schemaUrl = r.string(); return true
                default: return false
            }
        })
        return o
    }

    const groups: Obj[] = []
    const r = new ProtoReader(buf)
    readMessage(r, (f) => {
        if (f !== 1) return false
        groups.push(resourceGroup(r.sub()))
        return true
    })
    return { [outer]: groups }
}

// ─── traces ───────────────────────────────────────────────────────────────────

const spanEvent = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.timeUnixNano = r.fixed64().toString(); return true
            case 2: o.name = r.string(); return true
            case 3: push(o, 'attributes', keyValue(r.sub())); return true
            case 4: o.droppedAttributesCount = Number(r.varint()); return true
            default: return false
        }
    })
    return o
}

const spanLink = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.traceId = hex(r.bytes()); return true
            case 2: o.spanId = hex(r.bytes()); return true
            case 3: o.traceState = r.string(); return true
            case 4: push(o, 'attributes', keyValue(r.sub())); return true
            case 5: o.droppedAttributesCount = Number(r.varint()); return true
            case 6: o.flags = r.fixed32(); return true
            default: return false
        }
    })
    return o
}

const spanStatus = (r: ProtoReader): Obj => {
    const o: Obj = {}
    readMessage(r, (f) => {
        switch (f) {
            case 2: o.message = r.string(); return true
            case 3: o.code = Number(r.varint()); return true
            default: return false
        }
    })
    return o
}

const span = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [], events: [], links: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.traceId = hex(r.bytes()); return true
            case 2: o.spanId = hex(r.bytes()); return true
            case 3: o.traceState = r.string(); return true
            case 4: {
                // proto3 has no 'absent' for bytes: an empty parent is a root span, as in JSON
                const parent = hex(r.bytes())
                if (parent !== '') o.parentSpanId = parent
                return true
            }
            case 5: o.name = r.string(); return true
            case 6: o.kind = Number(r.varint()); return true
            case 7: o.startTimeUnixNano = r.fixed64().toString(); return true
            case 8: o.endTimeUnixNano = r.fixed64().toString(); return true
            case 9: push(o, 'attributes', keyValue(r.sub())); return true
            case 10: o.droppedAttributesCount = Number(r.varint()); return true
            case 11: push(o, 'events', spanEvent(r.sub())); return true
            case 12: o.droppedEventsCount = Number(r.varint()); return true
            case 13: push(o, 'links', spanLink(r.sub())); return true
            case 14: o.droppedLinksCount = Number(r.varint()); return true
            case 15: o.status = spanStatus(r.sub()); return true
            case 16: o.flags = r.fixed32(); return true
            default: return false
        }
    })
    return o
}

export const decodeTracesRequest = (buf: Buffer): Obj => exportRequest(buf, 'resourceSpans', 'scopeSpans', 'spans', span)

// ─── logs ─────────────────────────────────────────────────────────────────────

const logRecord = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.timeUnixNano = r.fixed64().toString(); return true
            case 2: o.severityNumber = Number(r.varint()); return true
            case 3: o.severityText = r.string(); return true
            case 5: o.body = anyValue(r.sub()); return true
            case 6: push(o, 'attributes', keyValue(r.sub())); return true
            case 7: o.droppedAttributesCount = Number(r.varint()); return true
            case 8: o.flags = r.fixed32(); return true
            case 9: {
                const id = hex(r.bytes())
                if (id !== '') o.traceId = id
                return true
            }
            case 10: {
                const id = hex(r.bytes())
                if (id !== '') o.spanId = id
                return true
            }
            case 11: o.observedTimeUnixNano = r.fixed64().toString(); return true
            case 12: o.eventName = r.string(); return true
            default: return false
        }
    })
    return o
}

export const decodeLogsRequest = (buf: Buffer): Obj => exportRequest(buf, 'resourceLogs', 'scopeLogs', 'logRecords', logRecord)

// ─── metrics ──────────────────────────────────────────────────────────────────

// NumberDataPoint: the gauges' and the sums'
const numberDataPoint = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 7: push(o, 'attributes', keyValue(r.sub())); return true
            case 2: o.startTimeUnixNano = r.fixed64().toString(); return true
            case 3: o.timeUnixNano = r.fixed64().toString(); return true
            case 4: o.asDouble = r.double(); return true
            case 6: o.asInt = r.sfixed64().toString(); return true
            case 8: o.flags = Number(r.varint()); return true
            default: return false
        }
    })
    return o
}

const histogramDataPoint = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [], bucketCounts: [], explicitBounds: [] }
    readMessage(r, (f, w) => {
        switch (f) {
            case 9: push(o, 'attributes', keyValue(r.sub())); return true
            case 2: o.startTimeUnixNano = r.fixed64().toString(); return true
            case 3: o.timeUnixNano = r.fixed64().toString(); return true
            case 4: o.count = r.fixed64().toString(); return true
            case 5: o.sum = r.double(); return true
            case 6: readRepeated(r, w, x => x.fixed64().toString(), o.bucketCounts as string[]); return true
            case 7: readRepeated(r, w, x => x.double(), o.explicitBounds as number[]); return true
            case 10: o.flags = Number(r.varint()); return true
            case 11: o.min = r.double(); return true
            case 12: o.max = r.double(); return true
            default: return false
        }
    })
    return o
}

const expBuckets = (r: ProtoReader): Obj => {
    const o: Obj = { bucketCounts: [] }
    readMessage(r, (f, w) => {
        switch (f) {
            case 1: o.offset = zigzag(r.varint()); return true
            case 2: readRepeated(r, w, x => x.varint().toString(), o.bucketCounts as string[]); return true
            default: return false
        }
    })
    return o
}

const expHistogramDataPoint = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: push(o, 'attributes', keyValue(r.sub())); return true
            case 2: o.startTimeUnixNano = r.fixed64().toString(); return true
            case 3: o.timeUnixNano = r.fixed64().toString(); return true
            case 4: o.count = r.fixed64().toString(); return true
            case 5: o.sum = r.double(); return true
            case 6: o.scale = zigzag(r.varint()); return true
            case 7: o.zeroCount = r.fixed64().toString(); return true
            case 8: o.positive = expBuckets(r.sub()); return true
            case 9: o.negative = expBuckets(r.sub()); return true
            case 10: o.flags = Number(r.varint()); return true
            case 12: o.min = r.double(); return true
            case 13: o.max = r.double(); return true
            case 14: o.zeroThreshold = r.double(); return true
            default: return false
        }
    })
    return o
}

const valueAtQuantile = (r: ProtoReader): Obj => {
    const o: Obj = {}
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.quantile = r.double(); return true
            case 2: o.value = r.double(); return true
            default: return false
        }
    })
    return o
}

const summaryDataPoint = (r: ProtoReader): Obj => {
    const o: Obj = { attributes: [], quantileValues: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 7: push(o, 'attributes', keyValue(r.sub())); return true
            case 2: o.startTimeUnixNano = r.fixed64().toString(); return true
            case 3: o.timeUnixNano = r.fixed64().toString(); return true
            case 4: o.count = r.fixed64().toString(); return true
            case 5: o.sum = r.double(); return true
            case 6: push(o, 'quantileValues', valueAtQuantile(r.sub())); return true
            case 8: o.flags = Number(r.varint()); return true
            default: return false
        }
    })
    return o
}

// Gauge, Sum, Histogram, ExponentialHistogram and Summary: dataPoints = 1, aggregationTemporality = 2, isMonotonic = 3
const metricData = (r: ProtoReader, point: (r: ProtoReader) => Obj): Obj => {
    const o: Obj = { dataPoints: [] }
    readMessage(r, (f) => {
        switch (f) {
            case 1: push(o, 'dataPoints', point(r.sub())); return true
            case 2: o.aggregationTemporality = Number(r.varint()); return true
            case 3: o.isMonotonic = r.varint() !== 0n; return true
            default: return false
        }
    })
    return o
}

const metric = (r: ProtoReader): Obj => {
    const o: Obj = {}
    readMessage(r, (f) => {
        switch (f) {
            case 1: o.name = r.string(); return true
            case 2: o.description = r.string(); return true
            case 3: o.unit = r.string(); return true
            case 5: o.gauge = metricData(r.sub(), numberDataPoint); return true
            // proto3 does not send a field with its default value: a Sum without isMonotonic is a non-monotonic one,
            // and JSON says so explicitly
            case 7: o.sum = { isMonotonic: false, ...metricData(r.sub(), numberDataPoint) }; return true
            case 9: o.histogram = metricData(r.sub(), histogramDataPoint); return true
            case 10: o.exponentialHistogram = metricData(r.sub(), expHistogramDataPoint); return true
            case 11: o.summary = metricData(r.sub(), summaryDataPoint); return true
            default: return false
        }
    })
    return o
}

export const decodeMetricsRequest = (buf: Buffer): Obj => exportRequest(buf, 'resourceMetrics', 'scopeMetrics', 'metrics', metric)
