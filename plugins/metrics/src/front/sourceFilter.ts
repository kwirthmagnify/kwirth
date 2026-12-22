import { IMetricsAssets } from '../common/MetricsTypes'

/*
    The tab's filter over the OTLP sources (plans/otlp-metrics D13): Service, as in Traces and Log. OTLP is not Kubernetes
    (D3): a source may be a JBoss on a VM, so there is no namespace or pod to filter by, and the pods are measured by
    cAdvisor anyway. The filter keeps the services UNticked, so a service that starts exporting later is seen without
    ticking it. An asset without 'source' (cAdvisor's, and 'Cluster') always passes: those are chosen by the resource
    selector, not here.
*/

// The services of the sources received, sorted
export const servicesOf = (assets: IMetricsAssets[]): string[] => {
    const services = new Set<string>()
    for (const asset of assets) if (asset.source) services.add(asset.source.service)
    return [...services].sort((a, b) => a.localeCompare(b))
}

export const passesServiceFilter = (asset: IMetricsAssets, hiddenServices: string[]): boolean =>
    !asset.source || !hiddenServices.includes(asset.source.service)
