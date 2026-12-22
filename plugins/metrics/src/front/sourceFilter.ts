import { IMetricsAssets, IOtlpMetricSource } from '../common/MetricsTypes'

/*
    The tab's filters over the OTLP sources (plans/otlp-metrics D13): Service, Namespace and Pod. Each keeps the values
    UNticked, so a source that starts exporting later is seen without ticking it. An asset without 'source' (cAdvisor's,
    and 'Cluster') always passes: those are chosen by the resource selector, not here.
*/

export const NO_VALUE = ''        // a source without k8s.* attributes: '(none)' in the lists

type TSourceField = 'service' | 'namespace' | 'pod'

const valueOf = (source: IOtlpMetricSource, field: TSourceField): string => source[field] ?? NO_VALUE

// The values one field takes over the sources received, sorted, '(none)' last
export const sourceValuesOf = (assets: IMetricsAssets[], field: TSourceField): string[] => {
    const values = new Set<string>()
    for (const asset of assets) if (asset.source) values.add(valueOf(asset.source, field))
    return [...values].sort((a, b) => a === NO_VALUE ? 1 : b === NO_VALUE ? -1 : a.localeCompare(b))
}

export const passesSourceFilters = (asset: IMetricsAssets, hiddenServices: string[], hiddenNamespaces: string[], hiddenPods: string[]): boolean => {
    const source = asset.source
    if (!source) return true
    return !hiddenServices.includes(valueOf(source, 'service'))
        && !hiddenNamespaces.includes(valueOf(source, 'namespace'))
        && !hiddenPods.includes(valueOf(source, 'pod'))
}
