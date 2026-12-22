import { EOtlpMetricKind, IMetricsAssets, IMetricsAssetsValue, IOtlpMetricInfo, IOtlpMetricSource } from '../common/MetricsTypes'

/*
    The OpenTelemetry metrics the channel has received (plans/otlp-metrics/PRD.md), kept in memory and turned into
    one asset per source for each send cycle. Pure: no Kubernetes, no WebSocket, so the harness covers all of it.

    - Every metric gets in, from a pod, a VM or anywhere (D3): a series is a metric of a SOURCE (service + instance)
      with one set of point attributes. The k8s.* of the resource only label the source.
    - Of each series only its last two points are kept (D2): enough for a rate or a delta.
    - Each kind is drawn as D7 says. A source's value adds up all its series (D6); averages and percentiles are built
      from components (Δsum, Δcount, Δbuckets) and divided at the end, never added up already divided.
    - A series that stops arriving stops counting (D8): 2 × its export interval, or 5 minutes with one point; at
      10 minutes it is forgotten. At most 20,000 series.

    The provider's event is read as unknown, each field checked, as Log does with its logs: the plugin does not
    depend on the provider's package to compile.
*/

export const OTLP_PREFIX = 'otlp:'
const UNKNOWN_SERVICE = 'unknown_service'
const SERIES_TTL = 10 * 60_000
const CATALOG_TTL = 10 * 60_000
const ONE_POINT_STALE = 5 * 60_000
const MAX_SERIES = 20_000
const P95 = 0.95

// One point as the store keeps it (D2: the last two of each series)
interface IOtlpPoint {
    time: number            // ms, from the provider's ISO 'time'
    start?: number          // ms, from 'startTime' (a delta's interval, a counter's reset)
    value?: number          // gauge and sum
    count?: number          // histograms
    sum?: number
    buckets?: number[]      // explicit-bucket histogram only (D7: p95)
    bounds?: number[]
}

// One series: a metric of a source with one set of point attributes (D3)
interface IOtlpSeries {
    metric: string          // the OTLP name
    kind: EOtlpMetricKind
    delta: boolean          // aggregationTemporality 1; false = cumulative (2)
    source: IOtlpMetricSource
    sourceKey: string       // '<service>/<instance>': what groups the series into one asset
    prev?: IOtlpPoint
    last: IOtlpPoint
    total?: number          // a non-monotonic delta sum: the deltas added up since it was first seen (D7)
}

// One metric of the catalog (D4): what the Setup lists, and when it last had a point (D8)
interface IOtlpCatalogEntry {
    info: IOtlpMetricInfo
    lastSeen: number        // ms
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const textOf = (v: unknown): string | undefined => typeof v === 'string' && v !== '' ? v : undefined
const numberOf = (v: unknown): number | undefined => typeof v === 'number' && Number.isFinite(v) ? v : undefined
const timeOf = (v: unknown): number | undefined => {
    const t = typeof v === 'string' ? Date.parse(v) : NaN
    return Number.isNaN(t) ? undefined : t
}
const numbersOf = (v: unknown): number[] | undefined =>
    Array.isArray(v) && v.length > 0 && v.every(n => numberOf(n) !== undefined) ? v as number[] : undefined

// Who emits a metric, from its resource (§5 of the PRD)
export const sourceOf = (resource: unknown): IOtlpMetricSource => {
    const r = isRecord(resource) ? resource : {}
    const source: IOtlpMetricSource = { service: textOf(r['service.name']) ?? UNKNOWN_SERVICE }
    const instance = textOf(r['service.instance.id']) ?? textOf(r['k8s.pod.name']) ?? textOf(r['host.name'])
    if (instance) source.instance = instance
    const namespace = textOf(r['k8s.namespace.name'])
    if (namespace) source.namespace = namespace
    const pod = textOf(r['k8s.pod.name'])
    if (pod) source.pod = pod
    const container = textOf(r['k8s.container.name'])
    if (container) source.container = container
    return source
}

// How a metric is drawn, from its OTLP type (D10); undefined for what is not offered (summary, unknown)
export const kindOf = (type: unknown, isMonotonic: unknown): EOtlpMetricKind | undefined => {
    switch (type) {
        case 'gauge': return EOtlpMetricKind.GAUGE
        case 'sum': return isMonotonic === true ? EOtlpMetricKind.COUNTER : EOtlpMetricKind.GAUGE
        case 'histogram': return EOtlpMetricKind.HISTOGRAM
        case 'exponentialHistogram': return EOtlpMetricKind.EXPHISTOGRAM
        default: return undefined
    }
}

// The asset name of a source (D10): '<service> · <instance>', or the service alone (no instance, or aggregate)
export const sourceName = (source: IOtlpMetricSource): string => source.instance ? `${source.service} · ${source.instance}` : source.service

// 'otlp:<name>[:avg|:rate|:p95]' → the OTLP name and the suffix (D5); undefined if it is not an OTLP name
export const parseOtlpName = (metricName: string): { name: string, suffix?: string } | undefined => {
    if (!metricName.startsWith(OTLP_PREFIX)) return undefined
    const rest = metricName.substring(OTLP_PREFIX.length)
    const match = rest.match(/^(.+):(avg|rate|p95)$/)
    return match ? { name: match[1], suffix: match[2] } : { name: rest }
}

// The rate per second of a counter (value) or of a histogram's observations (count), as D7 says
const rateOf = (series: IOtlpSeries, read: (p: IOtlpPoint) => number | undefined): number => {
    const last = series.last
    const v2 = read(last)
    if (v2 === undefined) return 0
    if (series.delta) {
        const seconds = last.start !== undefined ? (last.time - last.start) / 1000 : 0
        return seconds > 0 ? v2 / seconds : 0
    }
    const prev = series.prev
    const v1 = prev ? read(prev) : undefined
    if (!prev || v1 === undefined) return 0             // one point: no rate, not an invented one
    if (v2 < v1) {                                       // the application restarted: count since its start
        const from = last.start ?? prev.time
        const seconds = (last.time - from) / 1000
        return seconds > 0 ? v2 / seconds : 0
    }
    const seconds = (last.time - prev.time) / 1000
    return seconds > 0 ? (v2 - v1) / seconds : 0
}

// What a histogram series observed in its last interval: Δsum, Δcount and Δbuckets
const intervalOf = (series: IOtlpSeries): { sum: number, count: number, buckets?: number[] } => {
    const last = series.last
    const prev = series.prev
    const whole = { sum: last.sum ?? 0, count: last.count ?? 0, buckets: last.buckets }
    if (series.delta) return whole
    if (!prev) return { sum: 0, count: 0 }             // cumulative with one point: no interval yet
    if ((last.count ?? 0) < (prev.count ?? 0)) return whole   // restarted: all of it is this interval
    const sameBounds = last.buckets && prev.buckets && last.buckets.length === prev.buckets.length
    return {
        sum: (last.sum ?? 0) - (prev.sum ?? 0),
        count: (last.count ?? 0) - (prev.count ?? 0),
        buckets: sameBounds ? last.buckets!.map((b, i) => b - prev.buckets![i]) : undefined
    }
}

// The 95th percentile of some buckets, interpolating inside the bucket that crosses it (D7)
export const percentileOf = (buckets: number[], bounds: number[], q: number = P95): number => {
    const total = buckets.reduce((a, b) => a + b, 0)
    if (total <= 0) return 0
    const target = q * total
    let below = 0
    for (let i = 0; i < buckets.length; i++) {
        const count = buckets[i]
        if (below + count >= target && count > 0) {
            const lower = i === 0 ? 0 : bounds[i - 1]
            if (i >= bounds.length) return lower         // the last bucket has no upper bound
            return lower + (bounds[i] - lower) * ((target - below) / count)
        }
        below += count
    }
    return bounds[bounds.length - 1] ?? 0
}

export class OtlpStore {
    private series = new Map<string, IOtlpSeries>()
    private catalog = new Map<string, IOtlpCatalogEntry>()
    private warnedFull = false
    private warnedBounds = false

    constructor(private warn: (message: string) => void = () => {}) {}

    get seriesCount(): number { return this.series.size }

    // One event of the otel provider (signal 'metric'): every point of every metric
    ingest = (event: unknown, now: number): void => {
        if (!isRecord(event) || !Array.isArray(event.metrics)) return
        const source = sourceOf(event.resource)
        const sourceKey = `${source.service}/${source.instance ?? ''}`
        for (const metric of event.metrics) {
            if (!isRecord(metric)) continue
            const name = textOf(metric.name)
            const kind = kindOf(metric.type, metric.isMonotonic)
            if (!name || !kind) continue
            const info: IOtlpMetricInfo = { name, kind }
            const unit = textOf(metric.unit)
            if (unit) info.unit = unit
            const description = textOf(metric.description)
            if (description) info.description = description
            this.catalog.set(name, { info, lastSeen: now })

            const delta = metric.aggregationTemporality === 1
            for (const dp of Array.isArray(metric.dataPoints) ? metric.dataPoints : []) {
                if (!isRecord(dp)) continue
                const point: IOtlpPoint = { time: timeOf(dp.time) ?? now }
                const start = timeOf(dp.startTime)
                if (start !== undefined) point.start = start
                const value = numberOf(dp.value)
                if (value !== undefined) point.value = value
                const count = numberOf(dp.count)
                if (count !== undefined) point.count = count
                const sum = numberOf(dp.sum)
                if (sum !== undefined) point.sum = sum
                const buckets = numbersOf(dp.bucketCounts)
                const bounds = numbersOf(dp.explicitBounds)
                if (kind === EOtlpMetricKind.HISTOGRAM && buckets && bounds) {
                    point.buckets = buckets
                    point.bounds = bounds
                }
                const attributes = isRecord(dp.attributes) ? Object.entries(dp.attributes).sort(([a], [b]) => a.localeCompare(b)) : []
                this.add(`${sourceKey}\u0000${name}\u0000${JSON.stringify(attributes)}`, { metric: name, kind, delta, source, sourceKey, last: point })
            }
        }
    }

    private add = (key: string, incoming: IOtlpSeries): void => {
        const point = incoming.last
        const known = this.series.get(key)
        if (!known) {
            if (this.series.size >= MAX_SERIES) {
                if (!this.warnedFull) this.warn(`OTLP metrics: ${MAX_SERIES} series in memory, new ones are ignored`)
                this.warnedFull = true
                return
            }
            if (incoming.delta && incoming.kind === EOtlpMetricKind.GAUGE) incoming.total = point.value ?? 0
            this.series.set(key, incoming)
            return
        }
        if (point.time < known.last.time) return                  // late: older than what is held
        if (point.time > known.last.time) known.prev = known.last
        known.last = point
        known.source = incoming.source
        if (known.delta && known.kind === EOtlpMetricKind.GAUGE) known.total = (known.total ?? 0) + (point.value ?? 0)
    }

    // Whether a series still counts (D8): 2 × its export interval since its last point, or 5 minutes with one
    private isLive = (series: IOtlpSeries, now: number): boolean => {
        const limit = series.prev ? 2 * (series.last.time - series.prev.time) : ONE_POINT_STALE
        return now - series.last.time <= Math.max(limit, 1)
    }

    // What the Setup lists (D4), by name
    catalogInfo = (): IOtlpMetricInfo[] =>
        [...this.catalog.values()].map(entry => entry.info).sort((a, b) => a.name.localeCompare(b.name))

    // Forgets the series and the catalog's metrics with nothing in 10 minutes (D8)
    sweep = (now: number): void => {
        for (const [key, series] of this.series) if (now - series.last.time > SERIES_TTL) this.series.delete(key)
        for (const [name, entry] of this.catalog) if (now - entry.lastSeen > CATALOG_TTL) this.catalog.delete(name)
    }

    /*
        One asset per source with live series of some of these metrics (a service per asset with aggregate), with one
        value per metric (D3, D6). Names that are not 'otlp:' are ignored: they are cAdvisor's.
    */
    sourceAssets = (metricNames: string[], aggregate: boolean, now: number): IMetricsAssets[] => {
        const wanted = metricNames.map(m => ({ metricName: m, parsed: parseOtlpName(m) })).filter(w => w.parsed)
        if (wanted.length === 0) return []
        const groups = new Map<string, IOtlpSeries[]>()
        for (const series of this.series.values()) {
            if (!this.isLive(series, now)) continue
            const group = aggregate ? series.source.service : series.sourceKey
            const list = groups.get(group)
            if (list) list.push(series)
            else groups.set(group, [series])
        }
        const assets: IMetricsAssets[] = []
        for (const list of groups.values()) {
            const values: IMetricsAssetsValue[] = []
            for (const { metricName, parsed } of wanted) {
                const value = this.valueOf(list.filter(s => s.metric === parsed!.name), parsed!.suffix)
                if (value !== undefined) values.push({ metricName, metricValue: value })
            }
            if (values.length === 0) continue
            const source: IOtlpMetricSource = aggregate ? { service: list[0].source.service } : list[0].source
            assets.push({ assetName: sourceName(source), values, source })
        }
        return assets.sort((a, b) => a.assetName.localeCompare(b.assetName))
    }

    // The value of one metric over some series of a source (or a service), as D7 says; undefined if it has none
    private valueOf = (list: IOtlpSeries[], suffix: string | undefined): number | undefined => {
        if (list.length === 0) return undefined
        const kind = list[0].kind
        switch (kind) {
            case EOtlpMetricKind.GAUGE:
                if (suffix) return undefined
                return list.reduce((total, s) => total + ((s.delta ? s.total : s.last.value) ?? 0), 0)
            case EOtlpMetricKind.COUNTER:
                if (suffix) return undefined
                return list.reduce((total, s) => total + rateOf(s, p => p.value), 0)
            case EOtlpMetricKind.HISTOGRAM:
            case EOtlpMetricKind.EXPHISTOGRAM:
                switch (suffix) {
                    case 'rate':
                        return list.reduce((total, s) => total + rateOf(s, p => p.count), 0)
                    case 'avg': {
                        const intervals = list.map(intervalOf)
                        const count = intervals.reduce((total, i) => total + i.count, 0)
                        return count > 0 ? intervals.reduce((total, i) => total + i.sum, 0) / count : 0
                    }
                    case 'p95':
                        return kind === EOtlpMetricKind.HISTOGRAM ? this.p95Of(list) : undefined
                    default:
                        return undefined
                }
        }
    }

    // The p95 of the buckets of several series, added up by equal bounds; other bounds are left out, with a warning once
    private p95Of = (list: IOtlpSeries[]): number => {
        let bounds: number[] | undefined
        let buckets: number[] | undefined
        for (const series of list) {
            const interval = intervalOf(series)
            const these = series.last.bounds
            if (!interval.buckets || !these) continue
            if (!bounds || !buckets) {
                bounds = these
                buckets = [...interval.buckets]
                continue
            }
            if (these.length !== bounds.length || these.some((b, i) => b !== bounds![i])) {
                if (!this.warnedBounds) this.warn(`OTLP metrics: ${series.metric} has series with different bucket bounds; the p95 uses the first ones`)
                this.warnedBounds = true
                continue
            }
            interval.buckets.forEach((b, i) => { buckets![i] += b })
        }
        return bounds && buckets ? percentileOf(buckets, bounds) : 0
    }
}
