import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ITracesSpan } from '../src/common/TracesTypes'
import { ITrace, ITracesFilter } from '../src/front/TracesData'
import { buildWaterfall, formatDuration, ingest, matchesFilter, searchTexts, spanKindLabel, traceDurationMs, traceRoot } from '../src/front/traceStore'

// A span starting `startMs` after a fixed base, lasting `durMs`.
const BASE = 1_800_000_000_000_000_000n
const span = (traceId: string, spanId: string, over: Partial<ITracesSpan> & { startMs?: number, durMs?: number } = {}): ITracesSpan => {
    const { startMs = 0, durMs = 10, ...rest } = over
    const start = BASE + BigInt(Math.round(startMs * 1e6))
    return {
        traceId, spanId, name: `op-${spanId}`, kind: 2,
        startTimeUnixNano: start.toString(), endTimeUnixNano: (start + BigInt(Math.round(durMs * 1e6))).toString(),
        attributes: {}, status: { code: 0 }, events: [], links: [],
        service: 'api', resource: { 'service.name': 'api' },
        ...rest
    }
}

const noFilter: ITracesFilter = { services: [], errorsOnly: false, minDurationMs: 0 }

test('ingest groups the spans of a batch by traceId and works out start, end, root and services', () => {
    const traces = new Map<string, ITrace>()
    const touched = ingest(traces, [
        span('t1', 'a', { durMs: 100 }),
        span('t1', 'b', { parentSpanId: 'a', startMs: 10, durMs: 120, service: 'db' }),
        span('t2', 'c')
    ], 1000, 1)
    assert.deepEqual([...touched].sort(), ['t1', 't2'])
    const t1 = traces.get('t1')!
    assert.equal(t1.spans.size, 2)
    assert.equal(t1.rootSpanId, 'a')
    assert.equal(traceRoot(t1)?.name, 'op-a')
    assert.deepEqual(t1.services, ['api', 'db'])
    assert.equal(traceDurationMs(t1), 130, 'from the earliest start to the latest end, even past the root')
    assert.equal(t1.hasError, false)
})

test('a trace grows across batches, and a repeated span replaces the previous one', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [span('t1', 'b', { parentSpanId: 'a', startMs: 5 })], 1000, 1)
    assert.equal(traces.get('t1')!.rootSpanId, undefined, '(no root) while the root has not arrived')
    ingest(traces, [span('t1', 'a', { durMs: 50 }), span('t1', 'b', { parentSpanId: 'a', startMs: 5, status: { code: 2, message: 'boom' } })], 1000, 2)
    const t1 = traces.get('t1')!
    assert.equal(t1.spans.size, 2)
    assert.equal(t1.rootSpanId, 'a')
    assert.equal(t1.hasError, true, 'the replaced span brought the error')
    assert.equal(t1.lastUpdate, 2)
})

test('the cap drops the trace that has gone longest without news, not the oldest created', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [span('t1', 'a')], 3, 1)
    ingest(traces, [span('t2', 'a')], 3, 2)
    ingest(traces, [span('t3', 'a')], 3, 3)
    ingest(traces, [span('t1', 'b', { parentSpanId: 'a' })], 3, 4)        // t1 is still growing
    const touched = ingest(traces, [span('t4', 'a')], 3, 5)
    assert.deepEqual([...traces.keys()], ['t3', 't1', 't4'])
    assert.ok(!traces.has('t2'))
    assert.deepEqual([...touched], ['t4'])
    const dropped = ingest(traces, [span('t5', 'a'), span('t6', 'a'), span('t7', 'a'), span('t8', 'a')], 3, 6)
    assert.equal(traces.size, 3)
    assert.deepEqual([...dropped], ['t6', 't7', 't8'], 'a trace dropped in the same batch is not reported as touched')
})

test('filters: errors only, minimum duration and services', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [
        span('fast', 'a', { durMs: 5 }),
        span('slow', 'a', { durMs: 500, service: 'checkout' }),
        span('bad', 'a', { status: { code: 2 }, attributes: { 'http.route': '/pay' } })
    ], 1000, 1)
    const pick = (f: Partial<ITracesFilter>) => [...traces.values()].filter(t => matchesFilter(t, { ...noFilter, ...f })).map(t => t.traceId)
    assert.deepEqual(pick({}), ['fast', 'slow', 'bad'])
    assert.deepEqual(pick({ errorsOnly: true }), ['bad'])
    assert.deepEqual(pick({ minDurationMs: 100 }), ['slow'])
    assert.deepEqual(pick({ services: ['checkout'] }), ['slow'])
    assert.deepEqual(pick({ services: ['nobody'] }), [])
})

test('the text box searches names, services, error messages, events and attribute values of every span', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [
        span('t', 'a', { service: 'checkout' }),
        span('t', 'b', { parentSpanId: 'a', name: 'INSERT', status: { code: 2, message: 'deadlock detected' },
            events: [{ timeUnixNano: '0', name: 'retry', attributes: {} }], attributes: { 'db.statement': 'insert into x', rows: 3, ok: false } })
    ], 1000, 1)
    const texts = searchTexts(traces.get('t')!)
    for (const expected of ['op-a', 'checkout', 'INSERT', 'api', 'deadlock detected', 'retry', 'insert into x', '3', 'false']) {
        assert.ok(texts.includes(expected), expected)
    }
})

test('waterfall: depth first, siblings by start, bars in % of the trace', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [
        span('t', 'root', { durMs: 100 }),
        span('t', 'late', { parentSpanId: 'root', startMs: 60, durMs: 40 }),
        span('t', 'early', { parentSpanId: 'root', startMs: 10, durMs: 20 }),
        span('t', 'deep', { parentSpanId: 'early', startMs: 15, durMs: 0 })
    ], 1000, 1)
    const rows = buildWaterfall(traces.get('t')!, new Set())
    assert.deepEqual(rows.map(r => [r.span.spanId, r.depth]), [['root', 0], ['early', 1], ['deep', 2], ['late', 1]])
    assert.deepEqual(rows.map(r => r.hasChildren), [true, true, false, false])
    assert.equal(rows[0].offsetPct, 0)
    assert.equal(rows[0].widthPct, 100)
    assert.equal(rows[3].offsetPct, 60)
    assert.equal(rows[3].widthPct, 40)
    assert.equal(rows[2].widthPct, 0.2, 'a zero-length span still gets a sliver')
    assert.ok(rows.every(r => r.offsetPct + r.widthPct <= 100))
})

test('waterfall: a collapsed span hides its descendants', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [span('t', 'root'), span('t', 'k', { parentSpanId: 'root' }), span('t', 'g', { parentSpanId: 'k' })], 1000, 1)
    assert.deepEqual(buildWaterfall(traces.get('t')!, new Set(['k'])).map(r => r.span.spanId), ['root', 'k'])
    assert.deepEqual(buildWaterfall(traces.get('t')!, new Set(['root'])).map(r => r.span.spanId), ['root'])
})

test('waterfall: an orphan hangs from the top and finds its place when its parent arrives', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [span('t', 'child', { parentSpanId: 'parent', startMs: 5 })], 1000, 1)
    let rows = buildWaterfall(traces.get('t')!, new Set())
    assert.deepEqual(rows.map(r => [r.span.spanId, r.depth, r.orphan]), [['child', 0, true]])
    ingest(traces, [span('t', 'parent', { durMs: 50 })], 1000, 2)
    rows = buildWaterfall(traces.get('t')!, new Set())
    assert.deepEqual(rows.map(r => [r.span.spanId, r.depth, r.orphan]), [['parent', 0, false], ['child', 1, false]])
})

test('a span with an unreadable time does not throw', () => {
    const traces = new Map<string, ITrace>()
    ingest(traces, [span('t', 'a', { startTimeUnixNano: 'garbage', endTimeUnixNano: '' })], 1000, 1)
    assert.equal(traceDurationMs(traces.get('t')!), 0)
    assert.equal(buildWaterfall(traces.get('t')!, new Set()).length, 1)
})

test('durations and span kinds as a person reads them', () => {
    assert.equal(formatDuration(0.25), '250 µs')
    assert.equal(formatDuration(3.456), '3.46 ms')
    assert.equal(formatDuration(42.34), '42.3 ms')
    assert.equal(formatDuration(420.6), '421 ms')
    assert.equal(formatDuration(1234), '1.23 s')
    assert.equal(spanKindLabel(2), 'server')
    assert.equal(spanKindLabel(3), 'client')
    assert.equal(spanKindLabel(9), '9')
})
