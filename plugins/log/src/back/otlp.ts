import { ELogSeverity, ELogSource, ILogMessage } from '../common/LogTypes'

/*
    The logs an application exports through the otel provider, turned into lines of the containers a tab is following.

    What the provider delivers for the 'logs' signal is an event { signal: 'log', resource, scope, records }: the
    resource already a flat map ('k8s.pod.name' → 'x'), each record's body already unwrapped from OTLP's AnyValue,
    its timestamp in ISO. It is read field by field from `unknown`: it comes from whatever an exporter decided to
    send, and a malformed event gives nothing rather than an exception.

    A record belongs to a container by its resource's Kubernetes attributes (PRD D3): k8s.namespace.name and
    k8s.pod.name, required; k8s.container.name when it comes, and when it does not, the first container of that pod
    the tab follows. The containers are given as the tab's own message templates (one per asset), so a line comes
    out with everything a line of that container carries (instance, channel, action, flow…).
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

// The template of the container a resource belongs to, among the tab's; undefined when none.
export const targetOf = (resource: Record<string, unknown>, templates: ILogMessage[]): ILogMessage | undefined => {
    const namespace = stringOf(resource[RESOURCE_NAMESPACE])
    const pod = stringOf(resource[RESOURCE_POD])
    if (!namespace || !pod) return undefined
    const ofPod = templates.filter(t => t.namespace === namespace && t.pod === pod)
    const container = stringOf(resource[RESOURCE_CONTAINER])
    return container ? ofPod.find(t => t.container === container) : ofPod[0]
}

/*
    The lines of one provider event for a tab. With `timestamps`, the text starts with the record's time, as a line of
    Kubernetes does when asked for them: the front sorts by time and shows the time column reading that first token.
*/
export const otlpLines = (event: unknown, templates: ILogMessage[], timestamps: boolean): ILogMessage[] => {
    if (!isRecord(event) || event.signal !== 'log' || !Array.isArray(event.records) || templates.length === 0) return []
    const resource = isRecord(event.resource) ? event.resource : {}
    const target = targetOf(resource, templates)
    if (!target) return []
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
