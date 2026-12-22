import { ELogSeverity, ELogSource } from '../common/LogTypes'
import { ILogLine } from './LogData'

/*
    The OpenTelemetry filters of a log tab: by source, by severity, by trace id and by attribute. Pure, so it is
    tested on its own; the tab only keeps the state.

    The severity of an OTLP record is free text (whatever the exporter wrote: 'WARNING', 'Information', 'err'…), so
    it is normalized to the six levels of the data model. A severity that cannot be normalized, or a line with none,
    only shows with every level ticked: it is not one of the ones asked for.

    The severity, trace and attribute filters only make sense on OTLP lines: when one of them is active, a stdout
    line (which has none of those fields) is not shown.
*/

const SEVERITY_ALIASES: Record<string, ELogSeverity> = {
    TRACE: ELogSeverity.TRACE,
    DEBUG: ELogSeverity.DEBUG,
    INFO: ELogSeverity.INFO,
    INFORMATION: ELogSeverity.INFO,
    NOTICE: ELogSeverity.INFO,
    WARN: ELogSeverity.WARN,
    WARNING: ELogSeverity.WARN,
    ERROR: ELogSeverity.ERROR,
    ERR: ELogSeverity.ERROR,
    FATAL: ELogSeverity.FATAL,
    CRITICAL: ELogSeverity.FATAL,
    CRIT: ELogSeverity.FATAL,
    ALERT: ELogSeverity.FATAL,
    EMERGENCY: ELogSeverity.FATAL,
    PANIC: ELogSeverity.FATAL
}

// One of the six levels, or undefined. The short names of the data model come with a number (WARN2, ERROR4): dropped.
export const normalizeSeverity = (severity: string | undefined): ELogSeverity | undefined => {
    if (!severity) return undefined
    return SEVERITY_ALIASES[severity.trim().toUpperCase().replace(/\d+$/, '')]
}

/*
    The tab's three counters, Info, Warning and Error: every line in exactly one. A stdout line counts by its text, as
    it always did; an OTLP line by its severity, which is what says it (its text does not carry it). Error wins over
    Warning (a stdout line saying both), and Info is the rest: TRACE, DEBUG, INFO, no severity, plain stdout.
*/
export const countsAsError = (line: ILogLine): boolean => {
    if (line.source !== ELogSource.OTLP) return line.text.includes('ERROR')
    const level = normalizeSeverity(line.severity)
    return level === ELogSeverity.ERROR || level === ELogSeverity.FATAL
}

export const countsAsWarning = (line: ILogLine): boolean =>
    !countsAsError(line) && (line.source === ELogSource.OTLP ? normalizeSeverity(line.severity) === ELogSeverity.WARN : line.text.includes('WARNING'))

export const countsAsInfo = (line: ILogLine): boolean => !countsAsError(line) && !countsAsWarning(line)

// The OpenTelemetry standard attribute naming the application that emitted a record (always set by the SDKs).
export const SERVICE_ATTRIBUTE = 'service.name'

// The service of an OTLP line, '' when it carries none.
export const serviceOf = (line: ILogLine): string => {
    const service = line.attributes?.[SERVICE_ATTRIBUTE]
    return typeof service === 'string' ? service : ''
}

// The services of the OTLP lines received, sorted: what the Service filter offers.
export const servicesOf = (lines: ILogLine[]): string[] =>
    [...new Set(lines.filter(l => l.source === ELogSource.OTLP).map(serviceOf))].sort()

/*
    Whether a line passes the OpenTelemetry filters. `sources`: the ticked ones (a line with no source is a Kubernetes
    one); `severities` with all six is no severity filter; `hiddenServices`, the services unticked (the unticked and
    not the ticked, so that a service that starts arriving later is seen without ticking it); an empty `traceId`, no
    filter on it. A filter on a field of OTLP leaves only OTLP lines.
*/
export const passesOtlpFilters = (line: ILogLine, sources: ELogSource[], severities: ELogSeverity[], hiddenServices: string[], traceId: string): boolean => {
    const isOtlp = line.source === ELogSource.OTLP
    if (!sources.includes(isOtlp ? ELogSource.OTLP : ELogSource.KUBERNETES)) return false
    // OTLP unticked: the filters on its fields are disabled in the bar, and a disabled filter filters nothing
    if (!sources.includes(ELogSource.OTLP)) return true
    const bySeverity = severities.length < Object.values(ELogSeverity).length
    const byTrace = traceId.trim() !== ''
    const byService = hiddenServices.length > 0
    if (!bySeverity && !byTrace && !byService) return true
    if (!isOtlp) return false
    if (byService && hiddenServices.includes(serviceOf(line))) return false
    if (bySeverity) {
        const level = normalizeSeverity(line.severity)
        if (!level || !severities.includes(level)) return false
    }
    if (byTrace && !(line.traceId ?? '').toLowerCase().includes(traceId.trim().toLowerCase())) return false
    return true
}
