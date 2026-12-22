import { IOtelTraceEvent, ITracesSpan } from '../common/TracesTypes'

/*
    An event of the otel provider is a resource and a scope with their spans: the back flattens it into
    spans that each carry their service and their resource, so the front does not need to know OTLP's
    nesting. A malformed event (not a trace, no spans) gives nothing rather than an exception: it comes
    from whatever an exporter decided to send.
*/
export const flattenTraceEvent = (event: unknown): ITracesSpan[] => {
    const e = event as Partial<IOtelTraceEvent> | undefined
    if (!e || e.signal !== 'trace' || !Array.isArray(e.spans)) return []
    const resource = e.resource ?? {}
    const serviceName = resource['service.name']
    const service = typeof serviceName === 'string' ? serviceName : ''
    return e.spans
        .filter(s => s && typeof s.traceId === 'string' && s.traceId !== '' && typeof s.spanId === 'string' && s.spanId !== '')
        .map(s => ({ ...s, service, resource }))
}
