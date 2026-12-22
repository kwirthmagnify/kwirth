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
    The tab's Warning and Error counters. A stdout line counts by its text, as it always did; an OTLP line by its
    severity, which is what says it (its text does not carry it).
*/
export const countsAsWarning = (line: ILogLine): boolean =>
    line.source === ELogSource.OTLP ? normalizeSeverity(line.severity) === ELogSeverity.WARN : line.text.includes('WARNING')

export const countsAsError = (line: ILogLine): boolean => {
    if (line.source !== ELogSource.OTLP) return line.text.includes('ERROR')
    const level = normalizeSeverity(line.severity)
    return level === ELogSeverity.ERROR || level === ELogSeverity.FATAL
}

// 'key=value': the line has that attribute and its value contains the value (case ignored). 'key' alone: it has it.
const matchesAttribute = (attributes: Record<string, unknown> | undefined, filter: string): boolean => {
    if (!attributes) return false
    const eq = filter.indexOf('=')
    const key = (eq < 0 ? filter : filter.substring(0, eq)).trim()
    if (!(key in attributes)) return false
    if (eq < 0) return true
    const value = attributes[key]
    const text = typeof value === 'string' ? value : JSON.stringify(value)
    return (text ?? '').toLowerCase().includes(filter.substring(eq + 1).trim().toLowerCase())
}

/*
    Whether a line passes the OpenTelemetry filters. `sources`: the ticked ones (a line with no source is a Kubernetes
    one); `severities` with all six is no severity filter; an empty `traceId` or `attribute`, no filter on them.
*/
export const passesOtlpFilters = (line: ILogLine, sources: ELogSource[], severities: ELogSeverity[], traceId: string, attribute: string): boolean => {
    const isOtlp = line.source === ELogSource.OTLP
    if (!sources.includes(isOtlp ? ELogSource.OTLP : ELogSource.KUBERNETES)) return false
    const bySeverity = severities.length < Object.values(ELogSeverity).length
    const byTrace = traceId.trim() !== ''
    const byAttribute = attribute.trim() !== ''
    if (!bySeverity && !byTrace && !byAttribute) return true
    if (!isOtlp) return false
    if (bySeverity) {
        const level = normalizeSeverity(line.severity)
        if (!level || !severities.includes(level)) return false
    }
    if (byTrace && !(line.traceId ?? '').toLowerCase().includes(traceId.trim().toLowerCase())) return false
    if (byAttribute && !matchesAttribute(line.attributes, attribute.trim())) return false
    return true
}
