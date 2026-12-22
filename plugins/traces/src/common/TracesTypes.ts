import { IInstanceMessage, IExtensionScope } from '@kwirthmagnify/kwirth-common'

/*
    The types of the traces plugin, validated on 2026-12-22 (plans/trace-viewer/PRD.md).

    They live HERE and nowhere else (D8): not in kwirth-common, where whoever does not use OTLP would carry
    them, and not imported from the otel provider's package, which the plugin must not depend on to
    compile. The first block copies the shape the provider delivers (otel ≥ 0.4.0), only what this plugin
    reads; the provider's own declarations stay the source of truth.
*/

// ── what the otel provider delivers ───────────────────────────────────────────────────────────────────

export interface IOtelSpanEvent {
    timeUnixNano: string
    name: string
    attributes: Record<string, unknown>
}

export interface IOtelSpanLink {
    traceId: string
    spanId: string
    attributes: Record<string, unknown>
}

export interface IOtelSpan {
    traceId: string
    spanId: string
    parentSpanId?: string
    name: string
    kind: number                       // OTLP: 0 unspecified, 1 internal, 2 server, 3 client, 4 producer, 5 consumer
    startTimeUnixNano: string          // nanoseconds as text: they do not fit in a number
    endTimeUnixNano: string
    attributes: Record<string, unknown>
    status: { code: number, message?: string }   // 0 unset, 1 ok, 2 error
    events: IOtelSpanEvent[]
    links: IOtelSpanLink[]
}

export interface IOtelTraceEvent {
    signal: 'trace'
    resource: Record<string, unknown>
    scope: { name: string, version?: string }
    spans: IOtelSpan[]
}

// ── what goes from the back to the front ──────────────────────────────────────────────────────────────

export interface ITracesSpan extends IOtelSpan {
    service: string                    // the resource's 'service.name' ('' if absent)
    resource: Record<string, unknown>
}

export enum ETracesMessageType {
    BATCH = 'tracesbatch'
}

// One batch every ~500 ms (PRD §6): the spans that arrived in that window. No logs: they belong to the log plugin (D11).
export interface ITracesBatchMessage extends IInstanceMessage {
    msgtype: ETracesMessageType.BATCH
    spans: ITracesSpan[]
}

export interface ITracesInstanceConfig {
    services: string[]                 // RF1: empty = every service; it goes to the provider's 'services' whitelist
}

// What the back says about itself when the channel starts (the data of the START response): where applications must export to.
export interface ITracesExportInfo {
    inClusterEndpoint?: string   // http://<service>.<namespace>.svc:<port><rootpath>/provider/otlp; absent when not running as a pod
}

// ── D9: its own scope ─────────────────────────────────────────────────────────────────────────────────

export enum ETracesScope {
    VIEW = 'traces$view'
}

export const TRACES_SCOPES: IExtensionScope[] = [
    { scope: ETracesScope.VIEW, label: 'Traces · View', description: 'See the live OpenTelemetry traces' }
]

/*
    Ladder: a higher scope grants the lower ones; one the ladder does not know is -1 and grants nothing.
    'cluster' and 'admin' stay above, as in fileman: whoever holds them can open it without being granted
    anything new.
*/
export const TRACES_SCOPE_LADDER: string[] = ['', ETracesScope.VIEW, 'cluster', 'admin']
