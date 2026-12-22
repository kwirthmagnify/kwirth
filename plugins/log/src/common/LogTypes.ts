import { IInstanceMessage } from "@kwirthmagnify/kwirth-common"

export interface ILogInstanceConfig {
    previous: boolean
    timestamp: boolean
    fromStart: boolean
    startTime?: number
    otlp?: boolean                 // include the logs the applications export through the otel provider (absent = true)
    kubernetes?: boolean           // stream the containers' stdout/stderr from Kubernetes (absent = true)
}

// Where a line comes from.
export enum ELogSource {
    KUBERNETES = 'kubernetes',     // the container's stdout/stderr
    OTLP = 'otlp'                  // exported by the application to the otel provider
}

// The six levels of the OTLP logs data model (SeverityNumber, by ranges of four), in increasing order.
export enum ELogSeverity {
    TRACE = 'TRACE',
    DEBUG = 'DEBUG',
    INFO = 'INFO',
    WARN = 'WARN',
    ERROR = 'ERROR',
    FATAL = 'FATAL'
}

// What the back says about itself on START: where the applications must export their OpenTelemetry logs to.
export interface ILogExportInfo {
    inClusterEndpoint?: string   // http://<service>.<namespace>.svc:<port><rootpath>/provider/otlp; absent when not running as a pod
}

export interface ILogMessage extends IInstanceMessage {
    msgtype: 'logmessage'
    timestamp?: Date
    text: string
    namespace: string
    pod: string
    container: string
    controller?: string            // Kubernetes lines: the pod's controller, '<Kind>/<name>' (Deployment/shop); absent when it has none
    source?: ELogSource            // absent = KUBERNETES (what the back sent before)
    severity?: string              // OTLP severityText, or the name of its severityNumber
    traceId?: string               // OTLP: the span the log was written in (not drawn yet)
    spanId?: string
    attributes?: Record<string, unknown>   // OTLP: the resource's attributes and the record's (the record's win)
}
