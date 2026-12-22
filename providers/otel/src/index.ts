import express, { Request, Response } from 'express'
import { IExtensionLogger, KwirthData, IProvider, IProviderSubscriber } from '@kwirthmagnify/kwirth-common-back'
import { decodeLogsRequest, decodeMetricsRequest, decodeTracesRequest } from './protobuf'

// ─── Public config types ───────────────────────────────────────────────────────

export type OtelSignal = 'traces' | 'metrics' | 'logs'

/**
 * Maps one or more OTel signals to a space name.
 * 'services' is an optional whitelist filtering by the resource attribute 'service.name'.
 */
export interface IOtelSpaceMapping {
    name: string
    signals: OtelSignal[]
    services?: string[]
}

/**
 * Config passed by a channel when subscribing to this provider.
 *
 * Example — one space receiving all signals, another only critical logs from a specific service:
 *   {
 *     spaces: [
 *       { name: 'observability', signals: ['traces', 'metrics', 'logs'] },
 *       { name: 'alerts',        signals: ['logs'], services: ['payment-service'] }
 *     ]
 *   }
 *
 * OTel exporters must point to:
 *   http://<kwirth-host>:<port>/provider/otlp/v1/traces
 *   http://<kwirth-host>:<port>/provider/otlp/v1/metrics
 *   http://<kwirth-host>:<port>/provider/otlp/v1/logs
 *
 * Supported encodings (0.4.0): OTLP/HTTP JSON (Content-Type: application/json) and OTLP/HTTP protobuf
 * (Content-Type: application/x-protobuf), gzipped or not. OTLP over gRPC is not: it needs its own port.
 */
export interface IOtelProviderConfig {
    spaces: IOtelSpaceMapping[]
}

// ─── Normalized event types ────────────────────────────────────────────────────

export interface IOtelTraceEvent {
    signal: 'trace'
    resource: Record<string, unknown>
    scope: { name: string; version?: string }
    spans: Array<{
        traceId: string
        spanId: string
        parentSpanId?: string
        traceState?: string
        name: string
        kind: number
        startTime: string       // ISO from nanoseconds
        endTime: string
        durationMs: number
        startTimeUnixNano: string   // (0.4.0) the original nanoseconds, as text: they do not fit in a number,
        endTimeUnixNano: string     // and the ISO above keeps only milliseconds — a 300 µs span would last 0
        attributes: Record<string, unknown>
        status: { code: number; message?: string }
        events: Array<{ time: string; timeUnixNano: string; name: string; attributes: Record<string, unknown> }>
        links: Array<{ traceId: string; spanId: string; attributes: Record<string, unknown> }>
    }>
}

export interface IOtelMetricDataPoint {
    startTime?: string
    time?: string
    attributes: Record<string, unknown>
    value?: number
    count?: number
    sum?: number
    bucketCounts?: number[]
    explicitBounds?: number[]
}

export interface IOtelMetricEvent {
    signal: 'metric'
    resource: Record<string, unknown>
    scope: { name: string; version?: string }
    metrics: Array<{
        name: string
        description?: string
        unit?: string
        type: 'gauge' | 'sum' | 'histogram' | 'exponentialHistogram' | 'summary' | 'unknown'
        isMonotonic?: boolean
        aggregationTemporality?: number
        dataPoints: IOtelMetricDataPoint[]
    }>
}

export interface IOtelLogEvent {
    signal: 'log'
    resource: Record<string, unknown>
    scope: { name: string; version?: string }
    records: Array<{
        timestamp?: string
        observedTimestamp?: string
        severityNumber?: number
        severityText?: string
        body?: unknown
        attributes: Record<string, unknown>
        traceId?: string
        spanId?: string
        flags?: number
    }>
}

export type OtelEvent = IOtelTraceEvent | IOtelMetricEvent | IOtelLogEvent

// ─── Provider ─────────────────────────────────────────────────────────────────

export class OtelProvider implements IProvider {
    /*
        Starts writing to the console — what it did before — and the core replaces it as soon as the
        provider is built. With an older core nobody calls setLogger and everything stays as it was.
    */
    private log: IExtensionLogger = {
        info: (message: unknown) => console.log(`[otel] ${message}`),
        trace: (message: unknown) => console.log(`[otel] ${message}`),
        warning: (message: unknown) => console.warn(`[otel] ${message}`),
        error: (message: unknown) => console.error(`[otel] ${message}`)
    }
    setLogger = (logger: IExtensionLogger): void => { this.log = logger }
    public readonly id = 'otel'
    public readonly providesRouter = true
    public readonly requiresApiKeyApi = false
    public router = express.Router()
    public routerAlias = 'otlp'
    public apiKeyApi = undefined

    private subscribers = new Map<IProviderSubscriber, IOtelProviderConfig>()

    /*
        What this provider knows about itself: how many consumers it has RIGHT NOW. The contract
        (IProvider.getStats, optional since kwirth-common-back 0.5.50) asks for it to be CHEAP — what is
        already held is returned, nothing is computed — and it is what lets kwirth say whether this is
        being consumed or emitting for nobody.
    */
    /*
        Deliveries since startup: one per call to a subscriber. One delivery per accepted signal and subscriber.
    */
    private deliveries = 0

    getStats = () => ({ subscribers: this.subscribers.size, events: this.deliveries })

    /*
        (0.4.0) The body arrives as it came, as a Buffer and already un-gzipped: the core puts express.raw in front
        of the providers that ask for it, before its global bodyParser.json, with its body limit (8 MB by default).
        The provider then reads JSON or protobuf by the Content-Type. A core that does not know 'rawBody' still
        hands JSON over already parsed, and protobuf reaches the express.raw of the router below: both are handled.
    */
    public readonly rawBody = true

    constructor(_clusterInfo: unknown, _kwirthData: KwirthData) {
        // only for a core without 'rawBody': with it the body is already a Buffer and this does nothing
        this.router.use(express.raw({ type: 'application/x-protobuf', limit: '8mb' }))

        this.router.post('/v1/traces',  (req, res) => this.handleSignal('traces',  req, res))
        this.router.post('/v1/metrics', (req, res) => this.handleSignal('metrics', req, res))
        this.router.post('/v1/logs',    (req, res) => this.handleSignal('logs',    req, res))
    }

    addSubscriber = async (subscriber: IProviderSubscriber, config: IOtelProviderConfig) => {
        this.subscribers.set(subscriber, config ?? { spaces: [] })
    }

    removeSubscriber = async (subscriber: IProviderSubscriber) => {
        this.subscribers.delete(subscriber)
    }

    startProvider = async () => {}
    stopProvider  = async () => {}

    // ── HTTP handlers ──────────────────────────────────────────────────────────

    /*
        The answer goes in the encoding of the request, as OTLP asks: an exporter that sent protobuf parses the
        answer as protobuf, and an empty Export<X>ServiceResponse is an empty body. A body that cannot be read
        is a 400 (OTLP: do not retry it), not a 500, which the exporter would keep retrying.
    */
    private handleSignal = (signal: OtelSignal, req: Request, res: Response): void => {
        const protobuf = (req.headers['content-type'] ?? '').includes('application/x-protobuf')
        const answer = (status: number, message?: string): void => {
            if (protobuf) res.status(status).type('application/x-protobuf').end()
            else res.status(status).json(message ? { message } : {})
        }

        let body: Record<string, unknown>
        try {
            body = this.readBody(signal, req.body, protobuf)
        }
        catch (err) {
            this.log.warning(`unreadable ${protobuf ? 'protobuf' : 'JSON'} ${signal}: ${err}`)
            answer(400, `Unreadable OTLP ${signal} body`)
            return
        }

        try {
            for (const event of this.parseSignal(signal, body)) this.dispatch(signal, event)
            answer(200)
        }
        catch (err) {
            this.log.error(`error processing ${signal}: ${err}`)
            answer(500)
        }
    }

    /*
        The body as the OTLP JSON object, whatever it arrived as: a Buffer (the core's raw body, JSON or
        protobuf) or an object (a core without 'rawBody' parsed the JSON already).
    */
    private readBody = (signal: OtelSignal, raw: unknown, protobuf: boolean): Record<string, unknown> => {
        if (!Buffer.isBuffer(raw)) {
            if (raw && typeof raw === 'object') return raw as Record<string, unknown>
            throw new Error('empty body')
        }
        if (protobuf) {
            switch (signal) {
                case 'traces':  return decodeTracesRequest(raw)
                case 'metrics': return decodeMetricsRequest(raw)
                case 'logs':    return decodeLogsRequest(raw)
            }
        }
        const parsed: unknown = JSON.parse(raw.toString('utf-8'))
        if (!parsed || typeof parsed !== 'object') throw new Error('not a JSON object')
        return parsed as Record<string, unknown>
    }

    // ── Dispatch ───────────────────────────────────────────────────────────────

    private dispatch(signal: OtelSignal, event: OtelEvent): void {
        const serviceName = (event.resource?.['service.name'] as string) ?? ''

        for (const [subscriber, config] of this.subscribers) {
            for (const mapping of config.spaces) {
                if (!mapping.signals.includes(signal)) continue
                if (mapping.services?.length && !mapping.services.includes(serviceName)) continue

                /*
                    Only the event itself (0.4.0). It used to go with 'all': every event received since startup,
                    kept in memory and never emptied, so with traffic the back grew without limit and each
                    delivery carried more. Nobody read it.
                */
                this.deliveries++
                subscriber.processProviderEvent(this.id, {
                    last: {
                        type: 'event',
                        timestamp: Date.now().toString(),
                        event: { space: mapping.name, type: signal, data: event },
                    }
                })
            }
        }
    }

    // ── Signal parsers ─────────────────────────────────────────────────────────

    private parseSignal(signal: OtelSignal, body: Record<string, unknown>): OtelEvent[] {
        switch (signal) {
            case 'traces':  return this.parseTraces(body)
            case 'metrics': return this.parseMetrics(body)
            case 'logs':    return this.parseLogs(body)
        }
    }

    private parseTraces(body: Record<string, unknown>): IOtelTraceEvent[] {
        const events: IOtelTraceEvent[] = []
        for (const rs of (body.resourceSpans as any[]) ?? []) {
            const resource = normalizeAttributes(rs.resource?.attributes)
            for (const ss of rs.scopeSpans ?? []) {
                const scope = { name: ss.scope?.name ?? '', version: ss.scope?.version as string | undefined }
                const spans = (ss.spans ?? []).map((s: any) => {
                    const startNs = BigInt(s.startTimeUnixNano ?? '0')
                    const endNs   = BigInt(s.endTimeUnixNano   ?? '0')
                    return {
                        traceId:      s.traceId ?? '',
                        spanId:       s.spanId  ?? '',
                        parentSpanId: s.parentSpanId as string | undefined,
                        traceState:   s.traceState   as string | undefined,
                        name:         s.name ?? '',
                        kind:         s.kind ?? 0,
                        startTime:    nsToIso(startNs),
                        endTime:      nsToIso(endNs),
                        durationMs:   Number((endNs - startNs) / BigInt(1_000_000)),
                        startTimeUnixNano: startNs.toString(),
                        endTimeUnixNano:   endNs.toString(),
                        attributes:   normalizeAttributes(s.attributes),
                        status:       { code: s.status?.code ?? 0, message: s.status?.message as string | undefined },
                        events: (s.events ?? []).map((e: any) => ({
                            time:       nsToIso(BigInt(e.timeUnixNano ?? '0')),
                            timeUnixNano: BigInt(e.timeUnixNano ?? '0').toString(),
                            name:       e.name ?? '',
                            attributes: normalizeAttributes(e.attributes),
                        })),
                        links: (s.links ?? []).map((l: any) => ({
                            traceId:    l.traceId ?? '',
                            spanId:     l.spanId  ?? '',
                            attributes: normalizeAttributes(l.attributes),
                        })),
                    }
                })
                events.push({ signal: 'trace', resource, scope, spans })
            }
        }
        return events
    }

    private parseMetrics(body: Record<string, unknown>): IOtelMetricEvent[] {
        const events: IOtelMetricEvent[] = []
        for (const rm of (body.resourceMetrics as any[]) ?? []) {
            const resource = normalizeAttributes(rm.resource?.attributes)
            for (const sm of rm.scopeMetrics ?? []) {
                const scope   = { name: sm.scope?.name ?? '', version: sm.scope?.version as string | undefined }
                const metrics = (sm.metrics ?? []).map(normalizeMetric)
                events.push({ signal: 'metric', resource, scope, metrics })
            }
        }
        return events
    }

    private parseLogs(body: Record<string, unknown>): IOtelLogEvent[] {
        const events: IOtelLogEvent[] = []
        for (const rl of (body.resourceLogs as any[]) ?? []) {
            const resource = normalizeAttributes(rl.resource?.attributes)
            for (const sl of rl.scopeLogs ?? []) {
                const scope   = { name: sl.scope?.name ?? '', version: sl.scope?.version as string | undefined }
                const records = (sl.logRecords ?? []).map((r: any) => ({
                    timestamp:         r.timeUnixNano         ? nsToIso(BigInt(r.timeUnixNano))         : undefined,
                    observedTimestamp: r.observedTimeUnixNano ? nsToIso(BigInt(r.observedTimeUnixNano)) : undefined,
                    severityNumber:    r.severityNumber  as number | undefined,
                    severityText:      r.severityText    as string | undefined,
                    body:              normalizeAnyValue(r.body),
                    attributes:        normalizeAttributes(r.attributes),
                    traceId:           r.traceId as string | undefined,
                    spanId:            r.spanId  as string | undefined,
                    flags:             r.flags   as number | undefined,
                }))
                events.push({ signal: 'log', resource, scope, records })
            }
        }
        return events
    }
}

// ─── OTLP JSON normalization helpers ──────────────────────────────────────────

function nsToIso(ns: bigint): string {
    return new Date(Number(ns / BigInt(1_000_000))).toISOString()
}

function normalizeAnyValue(av: unknown): unknown {
    if (av === null || av === undefined) return undefined
    const a = av as Record<string, unknown>
    if (a.stringValue !== undefined) return a.stringValue
    if (a.intValue    !== undefined) return Number(a.intValue)
    if (a.doubleValue !== undefined) return a.doubleValue
    if (a.boolValue   !== undefined) return a.boolValue
    if (a.bytesValue  !== undefined) return a.bytesValue
    if (a.arrayValue)  return ((a.arrayValue as any).values ?? []).map(normalizeAnyValue)
    if (a.kvlistValue) return normalizeAttributes((a.kvlistValue as any).values ?? [])
    return av
}

function normalizeAttributes(kvs: Array<{ key: string; value: unknown }> | undefined): Record<string, unknown> {
    const result: Record<string, unknown> = {}
    for (const kv of (kvs ?? [])) result[kv.key] = normalizeAnyValue(kv.value)
    return result
}

function normalizeNumberDataPoints(dps: any[]): IOtelMetricDataPoint[] {
    return (dps ?? []).map((dp: any) => ({
        startTime:  dp.startTimeUnixNano ? nsToIso(BigInt(dp.startTimeUnixNano)) : undefined,
        time:       dp.timeUnixNano      ? nsToIso(BigInt(dp.timeUnixNano))      : undefined,
        attributes: normalizeAttributes(dp.attributes),
        value:      dp.asDouble !== undefined ? dp.asDouble : dp.asInt !== undefined ? Number(dp.asInt) : undefined,
    }))
}

function normalizeHistogramDataPoints(dps: any[]): IOtelMetricDataPoint[] {
    return (dps ?? []).map((dp: any) => ({
        startTime:      dp.startTimeUnixNano ? nsToIso(BigInt(dp.startTimeUnixNano)) : undefined,
        time:           dp.timeUnixNano      ? nsToIso(BigInt(dp.timeUnixNano))      : undefined,
        attributes:     normalizeAttributes(dp.attributes),
        count:          dp.count !== undefined ? Number(dp.count) : undefined,
        sum:            dp.sum   as number | undefined,
        bucketCounts:   (dp.bucketCounts  ?? []).map(Number),
        explicitBounds: dp.explicitBounds as number[] | undefined,
    }))
}

function normalizeMetric(m: any): IOtelMetricEvent['metrics'][number] {
    let type: IOtelMetricEvent['metrics'][number]['type'] = 'unknown'
    let dataPoints: IOtelMetricDataPoint[] = []
    let isMonotonic: boolean | undefined
    let aggregationTemporality: number | undefined

    if (m.gauge) {
        type       = 'gauge'
        dataPoints = normalizeNumberDataPoints(m.gauge.dataPoints)
    } else if (m.sum) {
        type                   = 'sum'
        isMonotonic            = m.sum.isMonotonic
        aggregationTemporality = m.sum.aggregationTemporality
        dataPoints             = normalizeNumberDataPoints(m.sum.dataPoints)
    } else if (m.histogram) {
        type                   = 'histogram'
        aggregationTemporality = m.histogram.aggregationTemporality
        dataPoints             = normalizeHistogramDataPoints(m.histogram.dataPoints)
    } else if (m.exponentialHistogram) {
        type                   = 'exponentialHistogram'
        aggregationTemporality = m.exponentialHistogram.aggregationTemporality
        dataPoints             = normalizeHistogramDataPoints(m.exponentialHistogram.dataPoints)
    } else if (m.summary) {
        type       = 'summary'
        dataPoints = normalizeNumberDataPoints(m.summary.dataPoints)
    }

    return { name: m.name ?? '', description: m.description, unit: m.unit, type, isMonotonic, aggregationTemporality, dataPoints }
}

export default OtelProvider
