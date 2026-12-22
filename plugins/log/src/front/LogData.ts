import { ELogSource, ILogExportInfo } from '../common/LogTypes'

export interface ILogLine {
    namespace: string
    pod: string
    container: string
    controller?: string            // Kubernetes only: '<Kind>/<name>' of the pod's controller
    timestamp?: Date
    type: string
    text: string
    source?: ELogSource            // absent = KUBERNETES
    severity?: string              // OTLP only
    traceId?: string               // OTLP only (not drawn yet)
    spanId?: string
    attributes?: Record<string, unknown>
}

export interface ILogData {
    messages: ILogLine[]
    pending: boolean
    backgroundNotification: boolean
    counters: Map<string, number>
    buffers: Map<string, string>
    paused: boolean
    started: boolean
    exportInfo?: ILogExportInfo     // what the back said about itself on START: where applications must export to
}

export class LogData implements ILogData {
    messages: ILogLine[] = []
    pending = false
    backgroundNotification = true
    counters = new Map()
    buffers = new Map()
    paused = false
    started = false
    exportInfo?: ILogExportInfo
}
