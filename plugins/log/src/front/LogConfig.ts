import { ELogSortOrder, ILogInstanceConfig } from "./LogTypes"

interface ILogConfig {
    startDiagnostics: boolean
    fromNowOn: boolean
    follow: boolean
    maxMessages: number
    showNames: boolean
    maxPerPodMessages: number
    sortOrder: ELogSortOrder
}

class LogConfig implements ILogConfig {
    startDiagnostics = false
    fromNowOn: boolean = false
    follow = true
    maxMessages = 5000
    maxPerPodMessages = 1000
    sortOrder = ELogSortOrder.TIME
    showNames = false
}

class LogInstanceConfig implements ILogInstanceConfig {
    previous = false
    timestamp = true
    fromStart = false
    startTime? = 0
    otlp = true
    kubernetes = true
}

/*
    The instance config of a log run inside an embedder (Magnify), without OTLP (otlp-metrics PRD D14): an embedder
    shows the logs of the Kubernetes objects it opened, and an OTLP line belongs to no container (otlp-logs D15), so
    with it on every application's lines got mixed into the logs of the pod being looked at.
*/
const externalInstanceConfig = (): LogInstanceConfig => {
    const instanceConfig = new LogInstanceConfig()
    instanceConfig.otlp = false
    return instanceConfig
}

export type { ILogConfig }
export { LogConfig, LogInstanceConfig, externalInstanceConfig }
