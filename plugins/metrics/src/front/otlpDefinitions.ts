import type { MetricDefinition } from '@kwirthmagnify/kwirth-common-front'
import { EOtlpMetricKind, IOtlpMetricInfo } from '../common/MetricsTypes'

/*
    The OTLP metrics as the channel lists and draws them (plans/otlp-metrics D5, D7): one name per thing to draw.
      - gauge and counter: 'otlp:<name>' (a counter is drawn as its rate per second)
      - histogram:         'otlp:<name>:avg', ':rate' and ':p95'
      - exponential one:   ':avg' and ':rate' (the provider gives it no buckets)
    The back already sends the final value, so every one is a 'gauge' to the chart.
*/

export const OTLP_PREFIX = 'otlp:'

const SUFFIXES: Record<EOtlpMetricKind, string[]> = {
    [EOtlpMetricKind.GAUGE]: [''],
    [EOtlpMetricKind.COUNTER]: [''],
    [EOtlpMetricKind.HISTOGRAM]: ['avg', 'rate', 'p95'],
    [EOtlpMetricKind.EXPHISTOGRAM]: ['avg', 'rate']
}

const SUFFIX_TEXT: Record<string, string> = {
    avg: 'average',
    rate: 'observations per second',
    p95: '95th percentile'
}

export const isOtlpName = (metricName: string): boolean => metricName.startsWith(OTLP_PREFIX)

const unitText = (unit: string | undefined, perSecond: boolean): string => {
    if (perSecond) return unit && !unit.startsWith('{') ? `${unit}/s` : '/s'
    return unit ?? ''
}

const definition = (metric: string, help: string): MetricDefinition => ({ metric, type: 'gauge', help, eval: '' })

// What one name says in its tooltip: the description, what is drawn and in which unit
const helpOf = (info: IOtlpMetricInfo, suffix: string): string => {
    const perSecond = info.kind === EOtlpMetricKind.COUNTER || suffix === 'rate'
    const what = suffix ? SUFFIX_TEXT[suffix] : perSecond ? 'rate per second' : 'value'
    const unit = suffix === 'rate' ? '/s' : unitText(info.unit, perSecond)
    return [info.description, `${what}${unit ? ` (${unit})` : ''}`].filter(Boolean).join(' · ')
}

// Every name the catalog's metrics give, with its definition
export const otlpDefinitions = (catalog: IOtlpMetricInfo[]): Map<string, MetricDefinition> => {
    const result = new Map<string, MetricDefinition>()
    for (const info of catalog) {
        for (const suffix of SUFFIXES[info.kind] ?? []) {
            const name = `${OTLP_PREFIX}${info.name}${suffix ? `:${suffix}` : ''}`
            result.set(name, definition(name, helpOf(info, suffix)))
        }
    }
    return result
}

/*
    The definition of an OTLP name the tab is drawing: from the catalog, or, if the metric has left it (nothing exported
    for 10 minutes, D8), made from the name alone, so the chart keeps its place instead of 'definition not found'.
*/
export const otlpDefinitionOf = (metricName: string, catalog: IOtlpMetricInfo[] | undefined): MetricDefinition | undefined => {
    if (!isOtlpName(metricName)) return undefined
    return otlpDefinitions(catalog ?? []).get(metricName) ?? definition(metricName, '')
}

// How the Setup shows a name: 'queue.size', 'http.server.request.duration (p95)'
export const otlpLabelOf = (metricName: string): string => {
    const rest = metricName.substring(OTLP_PREFIX.length)
    const match = rest.match(/^(.+):(avg|rate|p95)$/)
    return match ? `${match[1]} (${match[2]})` : rest
}
