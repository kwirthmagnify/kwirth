import { ITracesSpan } from '../common/TracesTypes'
import { ITrace, ITracesFilter } from './TracesData'

/*
    The trace logic of the front, with no React: grouping the spans of each batch into their traces, the cap,
    the filters and the rows of the waterfall. Kept apart so the tests can drive it.
*/

export const STATUS_ERROR = 2

const toBigInt = (text: string): bigint => {
    try { return BigInt(text) }
    catch { return 0n }
}

export const spanStart = (span: ITracesSpan): bigint => toBigInt(span.startTimeUnixNano)
export const spanEnd = (span: ITracesSpan): bigint => toBigInt(span.endTimeUnixNano)

export const traceDurationMs = (trace: ITrace): number => Number(trace.endUnixNano - trace.startUnixNano) / 1e6
export const spanDurationMs = (span: ITracesSpan): number => Number(spanEnd(span) - spanStart(span)) / 1e6

// What a trace is called in the list: its root span, or '(no root)' while the root has not arrived.
export const traceRoot = (trace: ITrace): ITracesSpan | undefined => trace.rootSpanId ? trace.spans.get(trace.rootSpanId) : undefined

// Everything derived from the spans, worked out again after each batch that touches the trace.
const recompute = (trace: ITrace): void => {
    let start: bigint | undefined
    let end: bigint | undefined
    let hasError = false
    let rootSpanId: string | undefined
    const services: string[] = []
    for (const span of trace.spans.values()) {
        const s = spanStart(span)
        const e = spanEnd(span)
        if (start === undefined || s < start) start = s
        if (end === undefined || e > end) end = e
        if (span.status?.code === STATUS_ERROR) hasError = true
        if (!span.parentSpanId && rootSpanId === undefined) rootSpanId = span.spanId
        if (!services.includes(span.service)) services.push(span.service)
    }
    trace.startUnixNano = start ?? 0n
    trace.endUnixNano = end ?? 0n
    trace.hasError = hasError
    trace.rootSpanId = rootSpanId
    trace.services = services
}

/*
    Puts a batch of spans in their traces. A trace that receives spans goes to the END of the map: the map is
    kept in order of last update, so the cap drops from the front the trace that has gone longest without news
    (D10), and a trace still growing is never the one dropped. Returns the traceIds that changed.
*/
export const ingest = (traces: Map<string, ITrace>, spans: ITracesSpan[], cap: number, now: number): Set<string> => {
    const touched = new Set<string>()
    for (const span of spans) {
        let trace = traces.get(span.traceId)
        if (!trace) {
            trace = { traceId: span.traceId, spans: new Map(), services: [], startUnixNano: 0n, endUnixNano: 0n, hasError: false, lastUpdate: now }
        }
        trace.spans.set(span.spanId, span)
        trace.lastUpdate = now
        traces.delete(span.traceId)
        traces.set(span.traceId, trace)
        touched.add(span.traceId)
    }
    for (const id of touched) recompute(traces.get(id)!)
    while (traces.size > cap) {
        const oldest = traces.keys().next().value
        if (oldest === undefined) break
        traces.delete(oldest)
        touched.delete(oldest)
    }
    return touched
}

// RF5: the filters of the screen; 'services' looks in any span's service. The text box is the table's (searchTexts).
export const matchesFilter = (trace: ITrace, filter: ITracesFilter): boolean => {
    if (filter.errorsOnly && !trace.hasError) return false
    if (filter.minDurationMs > 0 && traceDurationMs(trace) < filter.minDurationMs) return false
    if (filter.services.length > 0 && !trace.services.some(s => filter.services.includes(s))) return false
    return true
}

/*
    What the text box of the list searches in a trace: of every span, its name, service, error message, event names
    and attribute values. The error message matters most: 'deadlock' has to find the traces that failed with it.
*/
export const searchTexts = (trace: ITrace): string[] => {
    const texts: string[] = []
    for (const span of trace.spans.values()) {
        texts.push(span.name, span.service)
        if (span.status?.message) texts.push(span.status.message)
        for (const e of span.events ?? []) texts.push(e.name)
        for (const v of Object.values(span.attributes ?? {})) texts.push(typeof v === 'string' ? v : JSON.stringify(v))
    }
    return texts
}

// One line of the waterfall: a span, how deep it hangs, and where its bar goes, in % of the trace.
export interface IWaterfallRow {
    span: ITracesSpan
    depth: number
    orphan: boolean                    // its parent has not arrived (or is not instrumented): it hangs from the trace
    hasChildren: boolean
    offsetPct: number
    widthPct: number
}

/*
    The waterfall: depth first, siblings by start time. A span whose parent is not in the trace hangs from the
    top as an orphan, and finds its place as soon as the parent arrives (acceptance 3). A collapsed span hides
    its descendants.
*/
export const buildWaterfall = (trace: ITrace, collapsed: Set<string>): IWaterfallRow[] => {
    const children = new Map<string, ITracesSpan[]>()
    const tops: ITracesSpan[] = []
    for (const span of trace.spans.values()) {
        if (span.parentSpanId && trace.spans.has(span.parentSpanId)) {
            const list = children.get(span.parentSpanId) ?? []
            list.push(span)
            children.set(span.parentSpanId, list)
        }
        else tops.push(span)
    }
    const byStart = (a: ITracesSpan, b: ITracesSpan): number => {
        const d = spanStart(a) - spanStart(b)
        return d < 0n ? -1 : d > 0n ? 1 : 0
    }
    const total = trace.endUnixNano - trace.startUnixNano
    const pct = (n: bigint): number => total > 0n ? Number((n * 1_000_000n) / total) / 10_000 : 0

    const rows: IWaterfallRow[] = []
    const visit = (span: ITracesSpan, depth: number, orphan: boolean): void => {
        const kids = (children.get(span.spanId) ?? []).sort(byStart)
        const offset = pct(spanStart(span) - trace.startUnixNano)
        rows.push({
            span, depth, orphan, hasChildren: kids.length > 0,
            offsetPct: offset,
            // a span too short to see still gets a sliver, and never runs past the end
            widthPct: Math.min(100 - offset, Math.max(pct(spanEnd(span) - spanStart(span)), 0.2))
        })
        if (collapsed.has(span.spanId)) return
        for (const kid of kids) visit(kid, depth + 1, false)
    }
    for (const top of tops.sort(byStart)) visit(top, 0, Boolean(top.parentSpanId))
    return rows
}

// Durations as a person reads them: µs under a millisecond, ms under a second, s above.
export const formatDuration = (ms: number): string => {
    if (ms < 1) return `${Math.round(ms * 1000)} µs`
    if (ms < 1000) return `${ms < 10 ? ms.toFixed(2) : ms < 100 ? ms.toFixed(1) : Math.round(ms)} ms`
    return `${(ms / 1000).toFixed(2)} s`
}

// The span kind as OTLP numbers it.
export const SPAN_KINDS = ['unspecified', 'internal', 'server', 'client', 'producer', 'consumer']
export const spanKindLabel = (kind: number): string => SPAN_KINDS[kind] ?? String(kind)
