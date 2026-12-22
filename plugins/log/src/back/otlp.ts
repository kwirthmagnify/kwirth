import { ELogSeverity, ELogSource, ILogMessage } from '../common/LogTypes'

/*
    The logs an application exports through the otel provider, turned into lines of a tab.

    What the provider delivers for the 'logs' signal is an event { signal: 'log', resource, scope, records }: the
    resource already a flat map ('k8s.pod.name' → 'x'), each record's body already unwrapped from OTLP's AnyValue,
    its timestamp in ISO. It is read field by field from `unknown`: it comes from whatever an exporter decided to
    send, and a malformed event gives nothing rather than an exception.

    OTLP is not Kubernetes (PRD otlp-logs D15, replacing D3): every record goes to the tab, whatever its resource,
    with or without Kubernetes attributes, and is matched against none of the tab's containers. The resources picked
    in the selector are the Kubernetes logs'. When the resource carries k8s.namespace.name, k8s.pod.name or
    k8s.container.name, they go into the line, only to show its names.
*/

const RESOURCE_NAMESPACE = 'k8s.namespace.name'
const RESOURCE_POD = 'k8s.pod.name'
const RESOURCE_CONTAINER = 'k8s.container.name'

// OTLP severity numbers, by ranges of four (SeverityNumber in the logs data model).
const SEVERITY_NAMES = Object.values(ELogSeverity)

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const stringOf = (v: unknown): string | undefined => typeof v === 'string' && v !== '' ? v : undefined

// The severity of a record: its text when it has one, or the name of its number; undefined when it has neither.
export const severityOf = (severityText: unknown, severityNumber: unknown): string | undefined => {
    const text = stringOf(severityText)
    if (text) return text.toUpperCase()
    if (typeof severityNumber !== 'number' || severityNumber < 1 || severityNumber > 24) return undefined
    return SEVERITY_NAMES[Math.floor((severityNumber - 1) / 4)]
}

// The body as one line: a string as it is, anything else as compact JSON; line breaks become ⏎ so it is not split.
export const bodyText = (body: unknown): string => {
    if (body === undefined || body === null) return ''
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    // trimmed FIRST: a body ending in a line break (usual) must not end in a dangling ⏎
    return text.trim().replace(/\r?\n/g, ' ⏎ ')
}

/*
    The lines of one provider event for a tab. `template` is the tab's message (instance, channel, action, flow…); the
    names come from the resource, empty when it has no Kubernetes attributes. With `timestamps`, the text starts with
    the record's time, as a line of Kubernetes does when asked for them: the front sorts by time reading that token.
*/
export const otlpLines = (event: unknown, template: ILogMessage, timestamps: boolean): ILogMessage[] => {
    if (!isRecord(event) || event.signal !== 'log' || !Array.isArray(event.records)) return []
    const resource = isRecord(event.resource) ? event.resource : {}
    const target: ILogMessage = {
        ...template,
        namespace: stringOf(resource[RESOURCE_NAMESPACE]) ?? '',
        pod: stringOf(resource[RESOURCE_POD]) ?? '',
        container: stringOf(resource[RESOURCE_CONTAINER]) ?? ''
    }
    const lines: ILogMessage[] = []
    for (const record of event.records) {
        if (!isRecord(record)) continue
        const body = bodyText(record.body)
        if (body === '') continue
        const time = stringOf(record.timestamp) ?? stringOf(record.observedTimestamp)
        const line: ILogMessage = {
            ...target,
            text: timestamps ? `${time ?? new Date().toISOString()} ${body}` : body,
            source: ELogSource.OTLP
        }
        const severity = severityOf(record.severityText, record.severityNumber)
        if (severity) line.severity = severity
        const traceId = stringOf(record.traceId)
        if (traceId) line.traceId = traceId
        const spanId = stringOf(record.spanId)
        if (spanId) line.spanId = spanId
        // the resource's too (service.name, k8s.*…): what a user filters by is mostly there; the record's win
        const attributes = { ...resource, ...(isRecord(record.attributes) ? record.attributes : {}) }
        if (Object.keys(attributes).length > 0) line.attributes = attributes
        lines.push(line)
    }
    return lines
}
