/*
    The same telemetry, exported in OTLP/HTTP protobuf and in OTLP/HTTP JSON by the OFFICIAL OpenTelemetry
    serializers, has to come out of the provider as the same event. That is what proves the hand-written
    protobuf decoder (src/protobuf.ts): its field numbers, the ids in hex, the 64-bit integers as text.

    The provider is mounted on a real express server, as the core mounts it with 'rawBody' (express.raw in
    front, which also un-gzips), and the payloads go over HTTP.
*/
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { AddressInfo } from 'node:net'
import { Server } from 'node:http'
import express from 'express'
import { context, trace, SpanKind, SpanStatusCode, SeverityNumber } from '@opentelemetry/api'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { TracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from '@opentelemetry/sdk-trace'
import { LoggerProvider, InMemoryLogRecordExporter, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs'
import { MeterProvider, MetricReader, AggregationType } from '@opentelemetry/sdk-metrics'
import {
    JsonTraceSerializer, ProtobufTraceSerializer,
    JsonLogsSerializer, ProtobufLogsSerializer,
    JsonMetricsSerializer, ProtobufMetricsSerializer
} from '@opentelemetry/otlp-transformer'
import { OtelProvider, OtelSignal } from '../src/index'

const resource = resourceFromAttributes({ 'service.name': 'checkout', 'k8s.namespace.name': 'shop', 'service.instance.id': 'pod-1' })

// ── a provider on a real server, with a subscriber that keeps what it is given ─────────────────────────

let server: Server
let baseUrl = ''
const provider = new OtelProvider(undefined, {} as never)
const received: unknown[] = []
const subscriber = { processProviderEvent: (_id: string, obj: unknown) => { received.push(obj) } }

before(async () => {
    const app = express()
    app.use(express.raw({ type: () => true, limit: '8mb' }))   // what the core puts in front of a 'rawBody' provider
    app.use('/provider/otlp', provider.router)
    await new Promise<void>(resolve => { server = app.listen(0, () => resolve()) })
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/provider/otlp`
    await provider.addSubscriber(subscriber, { spaces: [{ name: 'all', signals: ['traces', 'metrics', 'logs'] }] })
})

after(() => { server.close() })

const post = async (signal: OtelSignal, body: Uint8Array, contentType: string, gzip = false): Promise<Response> => {
    const headers: Record<string, string> = { 'content-type': contentType }
    if (gzip) headers['content-encoding'] = 'gzip'
    return fetch(`${baseUrl}/v1/${signal}`, { method: 'POST', headers, body: gzip ? gzipSync(body) : body })
}

// sends the payload and returns the 'data' of every event delivered for it
const deliver = async (signal: OtelSignal, body: Uint8Array, contentType: string, gzip = false): Promise<unknown[]> => {
    received.length = 0
    const res = await post(signal, body, contentType, gzip)
    assert.equal(res.status, 200, `${contentType} ${signal}: HTTP ${res.status} ${await res.text()}`)
    // two empty lists are equal: without this a comparison of nothing with nothing would pass
    assert.ok(received.length > 0, `${contentType} ${signal}: nothing delivered`)
    return received.map(o => (o as { last: { event: { data: unknown } } }).last.event.data)
}

const PROTOBUF = 'application/x-protobuf'
const JSON_CT = 'application/json'

// ── the telemetry ──────────────────────────────────────────────────────────────────────────────────────

// SDK 3 exports asynchronously even with the simple processor: forceFlush before reading the exporter
const makeSpans = async () => {
    const exporter = new InMemorySpanExporter()
    const tp = new TracerProvider({ resource, spanProcessors: [new SimpleSpanProcessor({ exporter })] })
    const tracer = tp.getTracer('shop-tracer', '1.2.3')

    const t0: [number, number] = [1766390400, 123456789]   // seconds, nanoseconds
    const root = tracer.startSpan('GET /cart', { kind: SpanKind.SERVER, startTime: t0, attributes: {
        'http.method': 'GET', 'http.status_code': 500, 'retry': true, 'ratio': 0.25,
        'tags': ['a', 'b'], 'ints': [1, 2, 3], 'big': 9007199254740991
    }})
    root.addEvent('cache miss', { key: 'cart:42' }, [1766390400, 123556789])
    root.setStatus({ code: SpanStatusCode.ERROR, message: 'boom' })

    const ctx = trace.setSpan(context.active(), root)
    // a child of 300 µs: with milliseconds only it would last 0
    const child = tracer.startSpan('SELECT cart', { kind: SpanKind.CLIENT, startTime: [1766390400, 200000000] }, ctx)
    child.addLink({ context: root.spanContext(), attributes: { why: 'follows' } })
    child.end([1766390400, 200300000])

    root.end([1766390400, 923456789])
    await tp.forceFlush()
    return { spans: exporter.getFinishedSpans(), root, child }
}

const makeLogs = async () => {
    const exporter = new InMemoryLogRecordExporter()
    const lp = new LoggerProvider({ resource, processors: [new SimpleLogRecordProcessor({ exporter })] })
    const logger = lp.getLogger('shop-logger', '0.9.0')

    const tp = new TracerProvider({ resource })
    const span = tp.getTracer('t').startSpan('op')
    const ctx = trace.setSpan(context.active(), span)

    logger.emit({ severityNumber: SeverityNumber.ERROR, severityText: 'ERROR', body: 'payment failed', attributes: { 'order.id': 'o-1', amount: 12.5 }, timestamp: [1766390401, 5], context: ctx })
    logger.emit({ severityNumber: SeverityNumber.INFO, body: { structured: true, count: 3 }, timestamp: [1766390402, 0] })
    span.end()
    await lp.forceFlush()
    return { records: exporter.getFinishedLogRecords(), span }
}

class TestReader extends MetricReader {
    protected onForceFlush = async (): Promise<void> => {}
    protected onShutdown = async (): Promise<void> => {}
}

const makeMetrics = async () => {
    const reader = new TestReader()
    const mp = new MeterProvider({ resource, readers: [reader], views: [
        { instrumentName: 'latency.exp', aggregation: { type: AggregationType.EXPONENTIAL_HISTOGRAM } }
    ]})
    const meter = mp.getMeter('shop-meter', '2.0.0')
    meter.createCounter('requests', { unit: '1', description: 'requests served' }).add(7, { route: '/cart' })
    meter.createUpDownCounter('inflight').add(-3)
    meter.createHistogram('latency', { unit: 'ms' }).record(42.5, { route: '/cart' })
    meter.createHistogram('latency.exp').record(3.3)
    meter.createGauge('temperature').record(21.75)
    const { resourceMetrics } = await reader.collect()
    return resourceMetrics
}

// ── the tests ──────────────────────────────────────────────────────────────────────────────────────────

test('traces: protobuf and JSON give the same event', async () => {
    const { spans } = await makeSpans()
    const fromProto = await deliver('traces', ProtobufTraceSerializer.serializeRequest(spans)!, PROTOBUF)
    const fromJson = await deliver('traces', JsonTraceSerializer.serializeRequest(spans)!, JSON_CT)
    assert.ok(fromProto.length > 0)
    assert.deepEqual(fromProto, fromJson)
})

test('traces: ids in hex, parent, kind, status, attributes, events and links', async () => {
    const { spans, root, child } = await makeSpans()
    const [event] = await deliver('traces', ProtobufTraceSerializer.serializeRequest(spans)!, PROTOBUF) as Array<{
        resource: Record<string, unknown>, scope: { name: string, version?: string }, spans: Array<Record<string, any>>
    }>
    assert.equal(event.resource['service.name'], 'checkout')
    assert.deepEqual(event.scope, { name: 'shop-tracer', version: '1.2.3' })

    const r = event.spans.find(s => s.name === 'GET /cart')!
    const c = event.spans.find(s => s.name === 'SELECT cart')!
    assert.equal(r.traceId, root.spanContext().traceId)
    assert.equal(r.spanId, root.spanContext().spanId)
    assert.equal(r.parentSpanId, undefined)
    assert.equal(c.parentSpanId, root.spanContext().spanId)
    assert.equal(c.spanId, child.spanContext().spanId)
    assert.equal(r.kind, 2)    // SERVER in OTLP (SpanKind + 1)
    assert.equal(c.kind, 3)    // CLIENT
    assert.deepEqual(r.status, { code: 2, message: 'boom' })
    assert.deepEqual(r.attributes, {
        'http.method': 'GET', 'http.status_code': 500, 'retry': true, 'ratio': 0.25,
        'tags': ['a', 'b'], 'ints': [1, 2, 3], 'big': 9007199254740991
    })
    assert.equal(r.events[0].name, 'cache miss')
    assert.deepEqual(r.events[0].attributes, { key: 'cart:42' })
    assert.equal(c.links[0].spanId, root.spanContext().spanId)
    assert.deepEqual(c.links[0].attributes, { why: 'follows' })
})

test('traces: the nanoseconds survive, a 300 µs span does not last 0', async () => {
    const { spans } = await makeSpans()
    const [event] = await deliver('traces', ProtobufTraceSerializer.serializeRequest(spans)!, PROTOBUF) as Array<{ spans: Array<Record<string, any>> }>
    const c = event.spans.find(s => s.name === 'SELECT cart')!
    assert.equal(c.startTimeUnixNano, '1766390400200000000')
    assert.equal(c.endTimeUnixNano, '1766390400200300000')
    assert.equal(BigInt(c.endTimeUnixNano) - BigInt(c.startTimeUnixNano), 300000n)
    assert.equal(c.durationMs, 0)     // what the milliseconds alone said
    const r = event.spans.find(s => s.name === 'GET /cart')!
    assert.equal(r.events[0].timeUnixNano, '1766390400123556789')
})

test('logs: protobuf and JSON give the same event, with traceId and spanId', async () => {
    const { records, span } = await makeLogs()
    const fromProto = await deliver('logs', ProtobufLogsSerializer.serializeRequest(records)!, PROTOBUF)
    const fromJson = await deliver('logs', JsonLogsSerializer.serializeRequest(records)!, JSON_CT)
    assert.deepEqual(fromProto, fromJson)

    const [event] = fromProto as Array<{ records: Array<Record<string, any>> }>
    const err = event.records.find(r => r.severityText === 'ERROR')!
    assert.equal(err.traceId, span.spanContext().traceId)
    assert.equal(err.spanId, span.spanContext().spanId)
    assert.equal(err.body, 'payment failed')
    assert.deepEqual(err.attributes, { 'order.id': 'o-1', amount: 12.5 })
    const info = event.records.find(r => r.severityNumber === SeverityNumber.INFO)!
    assert.deepEqual(info.body, { structured: true, count: 3 })
    assert.equal(info.traceId, undefined)
})

test('metrics: protobuf and JSON give the same event', async () => {
    const rm = await makeMetrics()
    const fromProto = await deliver('metrics', ProtobufMetricsSerializer.serializeRequest(rm)!, PROTOBUF)
    const fromJson = await deliver('metrics', JsonMetricsSerializer.serializeRequest(rm)!, JSON_CT)
    assert.deepEqual(fromProto, fromJson)

    const [event] = fromProto as Array<{ metrics: Array<Record<string, any>> }>
    const byName = (n: string) => event.metrics.find(m => m.name === n)!
    assert.equal(byName('requests').type, 'sum')
    assert.equal(byName('requests').dataPoints[0].value, 7)
    assert.equal(byName('inflight').dataPoints[0].value, -3)
    assert.equal(byName('latency').type, 'histogram')
    assert.equal(byName('latency').dataPoints[0].count, 1)
    assert.equal(byName('latency').dataPoints[0].sum, 42.5)
    assert.equal(byName('latency.exp').type, 'exponentialHistogram')
    assert.equal(byName('temperature').type, 'gauge')
    assert.equal(byName('temperature').dataPoints[0].value, 21.75)
})

test('gzip: a gzipped body gives the same event, in both encodings', async () => {
    const { spans } = await makeSpans()
    const proto = ProtobufTraceSerializer.serializeRequest(spans)!
    const json = JsonTraceSerializer.serializeRequest(spans)!
    assert.deepEqual(await deliver('traces', proto, PROTOBUF, true), await deliver('traces', proto, PROTOBUF))
    assert.deepEqual(await deliver('traces', json, JSON_CT, true), await deliver('traces', json, JSON_CT))
})

test('protobuf: an unknown field is skipped, as protobuf requires', async () => {
    const { spans } = await makeSpans()
    const proto = ProtobufTraceSerializer.serializeRequest(spans)!
    // field 99, varint 1: (99 << 3 | 0) = 792 → varint 0x98 0x06, then the value 0x01
    const withUnknown = Buffer.concat([Buffer.from(proto), Buffer.from([0x98, 0x06, 0x01])])
    assert.deepEqual(await deliver('traces', withUnknown, PROTOBUF), await deliver('traces', proto, PROTOBUF))
})

test('protobuf: an unreadable body is a 400, answered in protobuf (empty)', async () => {
    received.length = 0
    const res = await post('traces', Buffer.from([0x0a, 0xff, 0xff, 0x01]), PROTOBUF)   // a length past the end
    assert.equal(res.status, 400)
    assert.equal(res.headers.get('content-type'), PROTOBUF)
    assert.equal((await res.arrayBuffer()).byteLength, 0)
    assert.equal(received.length, 0)
})

test('JSON: an unreadable body is a 400 with a message', async () => {
    const res = await post('traces', Buffer.from('{not json'), JSON_CT)
    assert.equal(res.status, 400)
    assert.match(((await res.json()) as { message: string }).message, /Unreadable/)
})

test('a successful protobuf export is answered with an empty protobuf body', async () => {
    const { spans } = await makeSpans()
    const res = await post('traces', ProtobufTraceSerializer.serializeRequest(spans)!, PROTOBUF)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('content-type'), PROTOBUF)
    assert.equal((await res.arrayBuffer()).byteLength, 0)
})

test('a delivery carries only the event: there is no "all" growing with every export', async () => {
    const { spans } = await makeSpans()
    received.length = 0
    await post('traces', ProtobufTraceSerializer.serializeRequest(spans)!, PROTOBUF)
    await post('traces', ProtobufTraceSerializer.serializeRequest(spans)!, PROTOBUF)
    assert.equal(received.length, 2)
    for (const obj of received) assert.deepEqual(Object.keys(obj as object), ['last'])
})

test('a core without rawBody: JSON already parsed still works', async () => {
    const { spans } = await makeSpans()
    const app = express()
    app.use(express.json({ limit: '8mb' }))            // what an older core does: the global bodyParser.json
    app.use('/provider/otlp', provider.router)
    const old = await new Promise<Server>(resolve => { const s = app.listen(0, () => resolve(s)) })
    try {
        const url = `http://127.0.0.1:${(old.address() as AddressInfo).port}/provider/otlp/v1/traces`
        received.length = 0
        const json = JsonTraceSerializer.serializeRequest(spans)!
        assert.equal((await fetch(url, { method: 'POST', headers: { 'content-type': JSON_CT }, body: json })).status, 200)
        const viaOld = received.map(o => (o as { last: { event: { data: unknown } } }).last.event.data)
        // and protobuf reaches the router's own express.raw
        received.length = 0
        const proto = ProtobufTraceSerializer.serializeRequest(spans)!
        assert.equal((await fetch(url, { method: 'POST', headers: { 'content-type': PROTOBUF }, body: proto })).status, 200)
        const protoViaOld = received.map(o => (o as { last: { event: { data: unknown } } }).last.event.data)
        assert.deepEqual(viaOld, protoViaOld)
    }
    finally { old.close() }
})
