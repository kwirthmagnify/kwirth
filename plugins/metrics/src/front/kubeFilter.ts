import { EInstanceConfigView } from '@kwirthmagnify/kwirth-common'
import { EMetricsSource, IMetricsAssets } from '../common/MetricsTypes'

/*
    The tab's bar, as in Log: Source (Kubernetes / OpenTelemetry), the Kubernetes filters (Namespace → Controller → Pod,
    in cascade) over the cAdvisor series, and Service over the OTLP sources (sourceFilter.ts).

    A cAdvisor series is what the view chose: a namespace, a controller, a pod or a container. It carries its object in
    'kube' (the back fills it), as far as the view goes: the namespace view offers no Controller nor Pod, the group view
    no Pod. With aggregate there is one series adding up several objects: it carries no 'kube' and no Kubernetes filter
    hides it (they are disabled then). Neither do they hide 'Cluster', the whole cluster.
*/

export const NO_CONTROLLER = ''        // a pod without owner: '(no controller)' in the list

export const sourceOfAsset = (asset: IMetricsAssets): EMetricsSource => asset.source ? EMetricsSource.OTLP : EMetricsSource.KUBERNETES

export const viewHasController = (view: EInstanceConfigView): boolean => view !== EInstanceConfigView.NAMESPACE
export const viewHasPod = (view: EInstanceConfigView): boolean => view === EInstanceConfigView.POD || view === EInstanceConfigView.CONTAINER

const kubeAssets = (assets: IMetricsAssets[]) => assets.filter(a => a.kube).map(a => a.kube!)
const sorted = (values: string[]): string[] => [...new Set(values)].sort()

// The values each filter offers, from the series received, sorted
export const namespacesOf = (assets: IMetricsAssets[]): string[] => sorted(kubeAssets(assets).map(k => k.namespace))
export const controllersOf = (assets: IMetricsAssets[], view: EInstanceConfigView): string[] =>
    viewHasController(view) ? sorted(kubeAssets(assets).map(k => k.controller ?? NO_CONTROLLER)) : []
export const podsOf = (assets: IMetricsAssets[], view: EInstanceConfigView): string[] =>
    viewHasPod(view) ? sorted(kubeAssets(assets).filter(k => k.pod).map(k => k.pod!)) : []

/*
    The cascade, as in Log: a value is disabled in its list when every series it has is already hidden by the filter above
    (a controller by its namespace; a pod by its namespace or its controller). Every series, not one: the same name may
    live in two namespaces, and it stays enabled while one of them is shown.
*/
const hiddenByAbove = (assets: IMetricsAssets[], valueOf: (a: IMetricsAssets) => string | undefined, isHidden: (a: IMetricsAssets) => boolean): string[] => {
    const shown = new Set<string>()
    const all = new Set<string>()
    for (const asset of assets) {
        if (!asset.kube) continue
        const value = valueOf(asset)
        if (value === undefined) continue
        all.add(value)
        if (!isHidden(asset)) shown.add(value)
    }
    return [...all].filter(v => !shown.has(v)).sort()
}
export const controllersHiddenBy = (assets: IMetricsAssets[], hiddenNamespaces: string[]): string[] =>
    hiddenNamespaces.length === 0 ? [] : hiddenByAbove(assets, a => a.kube!.controller ?? NO_CONTROLLER, a => hiddenNamespaces.includes(a.kube!.namespace))
export const podsHiddenBy = (assets: IMetricsAssets[], hiddenNamespaces: string[], hiddenControllers: string[]): string[] =>
    hiddenNamespaces.length === 0 && hiddenControllers.length === 0 ? [] :
        hiddenByAbove(assets, a => a.kube!.pod, a => hiddenNamespaces.includes(a.kube!.namespace) || hiddenControllers.includes(a.kube!.controller ?? NO_CONTROLLER))

// Whether a series passes the Source selector and the Kubernetes filters; each `hidden…` holds the values unticked
export const passesKubeFilters = (asset: IMetricsAssets, sources: EMetricsSource[], hiddenNamespaces: string[], hiddenControllers: string[], hiddenPods: string[]): boolean => {
    if (!sources.includes(sourceOfAsset(asset))) return false
    const kube = asset.kube
    if (!kube) return true
    if (hiddenNamespaces.includes(kube.namespace)) return false
    if (hiddenControllers.includes(kube.controller ?? NO_CONTROLLER)) return false
    if (kube.pod && hiddenPods.includes(kube.pod)) return false
    return true
}
