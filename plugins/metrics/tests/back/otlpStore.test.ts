import { test } from 'node:test'
import assert from 'node:assert/strict'
import events from '../fixtures/otel-metric-events.json'
import { OtlpStore, kindOf, parseOtlpName, percentileOf, sourceName, sourceOf } from '../../src/back/otlpStore'
import { EOtlpMetricKind, IMetricsAssets } from '../../src/common/MetricsTypes'

/*
    The OTLP metrics store (plans/otlp-metrics, S1), fed with events captured from the real otel provider
    (tests/fixtures/otel-metric-events.json):
      0, 1  checkout · checkout-1 (pod in 'shop'), 15 s apart: gauge, cumulative counter, histogram, non-monotonic sum
      2     billing · vm-01 (a VM, no k8s.*): a delta counter
      3     a resource with nothing: unknown_service
      4     checkout · checkout-2: an exponential histogram and a summary (the summary is not offered)
    The numbers give round results: if a formula changes, the value stops being round.
*/

const T0 = Date.parse('2026-12-22T10:00:00.000Z')
const T1 = T0 + 15_000
const NOW = T1 + 5_000

const fed = (upTo: number = events.length): OtlpStore => {
    const store = new OtlpStore()
    events.slice(0, upTo).forEach(e => store.ingest(e, NOW))
    return store
}

const valueOf = (assets: IMetricsAssets[], assetName: string, metricName: string): number | undefined =>
    assets.find(a => a.assetName === assetName)?.values.find(v => v.metricName === metricName)?.metricValue

const close = (actual: number | undefined, expected: number) => {
    assert.ok(actual !== undefined, 'no value')
    assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)
}

test('kinds: gauge, monotonic sum, histograms; summary and unknown types are not offered', () => {
    assert.equal(kindOf('gauge', undefined), EOtlpMetricKind.GAUGE)
    assert.equal(kindOf('sum', true), EOtlpMetricKind.COUNTER)
    assert.equal(kindOf('sum', false), EOtlpMetricKind.GAUGE)
    assert.equal(kindOf('histogram', undefined), EOtlpMetricKind.HISTOGRAM)
    assert.equal(kindOf('exponentialHistogram', undefined), EOtlpMetricKind.EXPHISTOGRAM)
    assert.equal(kindOf('summary', undefined), undefined)
    assert.equal(kindOf('whatever', undefined), undefined)
})

test('the catalog lists every offered metric, with kind and unit, and no summary', () => {
    const catalog = fed().catalogInfo()
    assert.deepEqual(catalog.map(m => m.name), ['db.connections', 'http.server.request.duration', 'http.server.requests', 'jobs.done', 'queue.size', 'rpc.duration', 'temperature'])
    const duration = catalog.find(m => m.name === 'http.server.request.duration')!
    assert.equal(duration.kind, EOtlpMetricKind.HISTOGRAM)
    assert.equal(duration.unit, 's')
    assert.equal(catalog.find(m => m.name === 'db.connections')!.kind, EOtlpMetricKind.GAUGE)
    assert.equal(catalog.find(m => m.name === 'rpc.duration')!.kind, EOtlpMetricKind.EXPHISTOGRAM)
})

test('sources: from a pod, from a VM without k8s, and from nothing', () => {
    // the k8s.* attributes only name the instance when service.instance.id is missing: OTLP is not Kubernetes (D3)
    assert.deepEqual(sourceOf(events[0].resource), { service: 'checkout', instance: 'checkout-1' })
    assert.deepEqual(sourceOf(events[2].resource), { service: 'billing', instance: 'vm-01' })
    assert.deepEqual(sourceOf(events[3].resource), { service: 'unknown_service' })
    assert.deepEqual(sourceOf({ 'service.name': 's', 'k8s.pod.name': 'p' }), { service: 's', instance: 'p' })
    assert.deepEqual(sourceOf(undefined), { service: 'unknown_service' })
    assert.equal(sourceName({ service: 'billing', instance: 'vm-01' }), 'billing · vm-01')
    assert.equal(sourceName({ service: 'unknown_service' }), 'unknown_service')
})

test('names: otlp: prefix and the histogram suffixes', () => {
    assert.deepEqual(parseOtlpName('otlp:queue.size'), { name: 'queue.size' })
    assert.deepEqual(parseOtlpName('otlp:http.server.request.duration:p95'), { name: 'http.server.request.duration', suffix: 'p95' })
    assert.equal(parseOtlpName('container_cpu_usage_seconds_total'), undefined)
})

test('a gauge adds up its series; a non-monotonic cumulative sum is its value', () => {
    const assets = fed().sourceAssets(['otlp:queue.size', 'otlp:db.connections'], false, NOW)
    close(valueOf(assets, 'checkout · checkout-1', 'otlp:queue.size'), 7.5)
    close(valueOf(assets, 'checkout · checkout-1', 'otlp:db.connections'), 7)
})

test('a cumulative counter is a rate: (130 - 100) / 15 s = 2/s; with one point there is no rate', () => {
    close(valueOf(fed().sourceAssets(['otlp:http.server.requests'], false, NOW), 'checkout · checkout-1', 'otlp:http.server.requests'), 2)
    close(valueOf(fed(1).sourceAssets(['otlp:http.server.requests'], false, T0 + 1000), 'checkout · checkout-1', 'otlp:http.server.requests'), 0)
})

test('a counter that goes down was restarted: it counts from its startTime', () => {
    const store = fed(2)
    store.ingest({
        resource: events[0].resource,
        metrics: [{ name: 'http.server.requests', type: 'sum', isMonotonic: true, aggregationTemporality: 2,
            dataPoints: [{ startTime: new Date(T1 + 5_000).toISOString(), time: new Date(T1 + 15_000).toISOString(), attributes: { 'http.route': '/pay' }, value: 20 }] }]
    }, T1 + 16_000)
    close(valueOf(store.sourceAssets(['otlp:http.server.requests'], false, T1 + 16_000), 'checkout · checkout-1', 'otlp:http.server.requests'), 2)
})

test('a delta counter: 6 over its 15 s interval = 0.4/s, from a VM', () => {
    const assets = fed().sourceAssets(['otlp:jobs.done'], false, NOW)
    close(valueOf(assets, 'billing · vm-01', 'otlp:jobs.done'), 0.4)
    assert.deepEqual(assets.find(a => a.assetName === 'billing · vm-01')!.source, { service: 'billing', instance: 'vm-01' })
})

test('a histogram: avg (2.7-1.5)/(16-10) = 0.2 s, rate 6/15 s = 0.4/s, p95 of the buckets [3,2,1,0] = 0.85 s', () => {
    const assets = fed().sourceAssets(['otlp:http.server.request.duration:avg', 'otlp:http.server.request.duration:rate', 'otlp:http.server.request.duration:p95', 'otlp:http.server.request.duration'], false, NOW)
    const asset = 'checkout · checkout-1'
    close(valueOf(assets, asset, 'otlp:http.server.request.duration:avg'), 0.2)
    close(valueOf(assets, asset, 'otlp:http.server.request.duration:rate'), 0.4)
    close(valueOf(assets, asset, 'otlp:http.server.request.duration:p95'), 0.85)
    assert.equal(valueOf(assets, asset, 'otlp:http.server.request.duration'), undefined)   // a histogram has no bare value
})

test('percentile: interpolated in its bucket; the open last bucket gives its lower bound; nothing gives 0', () => {
    close(percentileOf([3, 2, 1, 0], [0.1, 0.5, 1]), 0.85)
    close(percentileOf([0, 0, 0, 10], [0.1, 0.5, 1]), 1)
    close(percentileOf([10, 0, 0, 0], [0.1, 0.5, 1], 0.5), 0.05)
    assert.equal(percentileOf([0, 0], [1]), 0)
})

test('an exponential histogram with one cumulative point has no interval yet, and no p95', () => {
    const assets = fed().sourceAssets(['otlp:rpc.duration:avg', 'otlp:rpc.duration:rate', 'otlp:rpc.duration:p95'], false, NOW)
    close(valueOf(assets, 'checkout · checkout-2', 'otlp:rpc.duration:avg'), 0)
    close(valueOf(assets, 'checkout · checkout-2', 'otlp:rpc.duration:rate'), 0)
    assert.equal(valueOf(assets, 'checkout · checkout-2', 'otlp:rpc.duration:p95'), undefined)
})

test('a source is sent only if it has some of the metrics asked for; cAdvisor names are ignored', () => {
    const store = fed()
    assert.deepEqual(store.sourceAssets(['otlp:temperature'], false, NOW).map(a => a.assetName), ['unknown_service'])
    assert.deepEqual(store.sourceAssets(['container_memory_working_set_bytes'], false, NOW), [])
    assert.deepEqual(store.sourceAssets(['otlp:not.there'], false, NOW), [])
})

test('aggregate: one asset per service, with only the service as source', () => {
    const assets = fed().sourceAssets(['otlp:queue.size', 'otlp:rpc.duration:rate'], true, NOW)
    const checkout = assets.filter(a => a.assetName === 'checkout')
    assert.equal(checkout.length, 1)
    assert.deepEqual(checkout[0].source, { service: 'checkout' })
    close(valueOf(assets, 'checkout', 'otlp:queue.size'), 7.5)
    assert.ok(valueOf(assets, 'checkout', 'otlp:rpc.duration:rate') !== undefined)
})

test('a series stops counting at 2 × its interval (one point: 5 min), and the sweep forgets it at 10 min', () => {
    const store = fed()
    assert.equal(valueOf(store.sourceAssets(['otlp:queue.size'], false, T1 + 30_000), 'checkout · checkout-1', 'otlp:queue.size'), 7.5)
    assert.deepEqual(store.sourceAssets(['otlp:queue.size'], false, T1 + 31_000), [])
    assert.equal(store.sourceAssets(['otlp:temperature'], false, T0 + 300_000).length, 1)
    assert.equal(store.sourceAssets(['otlp:temperature'], false, T0 + 301_000).length, 0)
    const before = store.seriesCount
    store.sweep(T1 + 600_000)
    assert.equal(before, 8)                         // checkout-1: 5 series at T1; jobs.done, temperature, rpc.duration at T0
    assert.equal(store.seriesCount, 5)              // the T0 ones are gone; the T1 ones are exactly at 10 min
    store.sweep(T1 + 600_001)
    assert.equal(store.seriesCount, 0)
    store.sweep(NOW + 600_001)
    assert.deepEqual(store.catalogInfo(), [])
})

test('p95 of a service: equal bounds are added up; series with other bounds are left out, with one warning', () => {
    const warnings: string[] = []
    const store = new OtlpStore(m => warnings.push(m))
    const histogram = (instance: string, buckets: number[], bounds: number[]) => ({
        resource: { 'service.name': 'api', 'service.instance.id': instance },
        metrics: [{ name: 'lat', type: 'histogram', aggregationTemporality: 1,
            dataPoints: [{ startTime: new Date(T0 - 15_000).toISOString(), time: new Date(T0).toISOString(), count: buckets.reduce((a, b) => a + b, 0), sum: 1, bucketCounts: buckets, explicitBounds: bounds }] }]
    })
    store.ingest(histogram('a', [3, 0, 0, 0], [0.1, 0.5, 1]), T0)
    store.ingest(histogram('b', [0, 2, 1, 0], [0.1, 0.5, 1]), T0)
    store.ingest(histogram('c', [0, 0, 9], [2, 4]), T0)
    close(valueOf(store.sourceAssets(['otlp:lat:p95'], true, T0), 'api', 'otlp:lat:p95'), 0.85)
    assert.equal(warnings.length, 1)
    store.sourceAssets(['otlp:lat:p95'], true, T0)
    assert.equal(warnings.length, 1)
})

test('a late point does not replace a newer one', () => {
    const store = fed(2)
    store.ingest(events[0], NOW)
    close(valueOf(store.sourceAssets(['otlp:http.server.requests'], false, NOW), 'checkout · checkout-1', 'otlp:http.server.requests'), 2)
})

test('at 20,000 series new ones are ignored, with one warning', () => {
    const warnings: string[] = []
    const store = new OtlpStore(m => warnings.push(m))
    const dataPoints = Array.from({ length: 20_005 }, (_, i) => ({ time: new Date(T0).toISOString(), attributes: { i }, value: 1 }))
    store.ingest({ resource: {}, metrics: [{ name: 'many', type: 'gauge', dataPoints }] }, T0)
    assert.equal(store.seriesCount, 20_000)
    assert.equal(warnings.length, 1)
})

test('garbage is ignored', () => {
    const store = new OtlpStore()
    store.ingest(undefined, NOW)
    store.ingest({ metrics: 'x' }, NOW)
    store.ingest({ resource: {}, metrics: [null, { name: '', type: 'gauge' }, { name: 'x', type: 'gauge', dataPoints: [null] }] }, NOW)
    assert.equal(store.seriesCount, 0)
    assert.deepEqual(store.catalogInfo().map(m => m.name), ['x'])
})
