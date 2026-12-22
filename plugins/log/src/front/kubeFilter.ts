import { EInstanceMessageType } from '@kwirthmagnify/kwirth-common'
import { ELogSource } from '../common/LogTypes'
import { ILogLine } from './LogData'

/*
    The Kubernetes filters of the tab (Namespace, Controller, Pod), over the lines of the containers' stdout. The
    counterpart of the OpenTelemetry ones (otlpFilter): a filter on a Kubernetes field leaves only Kubernetes lines, and
    with Kubernetes unticked in Source they are disabled and filter nothing.

    The tab's notices (the core's "Container ADDED/DELETED", type SIGNAL) carry a namespace and a pod but are no line of
    stdout: they offer no value (nor a false '(no controller)', having none) and no filter hides them.
*/

const isNotice = (line: ILogLine): boolean => line.type === EInstanceMessageType.SIGNAL
const kubernetesLines = (lines: ILogLine[]): ILogLine[] => lines.filter(l => l.source !== ELogSource.OTLP && l.pod && !isNotice(l))
const sorted = (values: string[]): string[] => [...new Set(values)].sort()

// The values of each field among the Kubernetes lines received, sorted: what each filter offers.
export const namespacesOf = (lines: ILogLine[]): string[] => sorted(kubernetesLines(lines).map(l => l.namespace))
export const controllersOf = (lines: ILogLine[]): string[] => sorted(kubernetesLines(lines).map(l => l.controller ?? ''))   // '' = no controller
export const podsOf = (lines: ILogLine[]): string[] => sorted(kubernetesLines(lines).map(l => l.pod))

// The cascade of the filters: a value is disabled in its list when every line it has is already hidden by the one above
// (a controller by its namespace; a pod by its namespace or its controller). Every line, not one: the same name may live
// in two namespaces, and it stays enabled while one of them is shown.
const hiddenByAbove = (lines: ILogLine[], valueOf: (l: ILogLine) => string, isHidden: (l: ILogLine) => boolean): string[] => {
    const shown = new Set<string>()
    const all = new Set<string>()
    for (const l of kubernetesLines(lines)) {
        all.add(valueOf(l))
        if (!isHidden(l)) shown.add(valueOf(l))
    }
    return [...all].filter(v => !shown.has(v)).sort()
}
export const controllersHiddenBy = (lines: ILogLine[], hiddenNamespaces: string[]): string[] =>
    hiddenNamespaces.length === 0 ? [] : hiddenByAbove(lines, l => l.controller ?? '', l => hiddenNamespaces.includes(l.namespace))
export const podsHiddenBy = (lines: ILogLine[], hiddenNamespaces: string[], hiddenControllers: string[]): string[] =>
    hiddenNamespaces.length === 0 && hiddenControllers.length === 0 ? [] :
        hiddenByAbove(lines, l => l.pod, l => hiddenNamespaces.includes(l.namespace) || hiddenControllers.includes(l.controller ?? ''))

// Whether a line passes the Kubernetes filters; each `hidden…` holds the values unticked.
export const passesKubeFilters = (line: ILogLine, sources: ELogSource[], hiddenNamespaces: string[], hiddenControllers: string[], hiddenPods: string[]): boolean => {
    if (!sources.includes(ELogSource.KUBERNETES) || isNotice(line)) return true
    if (hiddenNamespaces.length === 0 && hiddenControllers.length === 0 && hiddenPods.length === 0) return true
    if (line.source === ELogSource.OTLP) return false
    if (hiddenNamespaces.includes(line.namespace)) return false
    if (hiddenControllers.includes(line.controller ?? '')) return false
    if (hiddenPods.includes(line.pod)) return false
    return true
}
