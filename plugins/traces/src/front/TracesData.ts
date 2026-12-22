import { ITracesExportInfo, ITracesSpan } from '../common/TracesTypes'

// A trace as the front holds it: its spans grouped by traceId as they arrive, batch after batch (validated 2026-12-22).
export interface ITrace {
    traceId: string
    spans: Map<string, ITracesSpan>    // by spanId; a span repeated by a retry replaces the previous one
    services: string[]                 // in order of appearance
    rootSpanId?: string                // undefined while the root has not arrived (RF2 "(no root)")
    startUnixNano: bigint              // earliest start of its spans
    endUnixNano: bigint                // latest end
    hasError: boolean                  // some span with status.code 2
    lastUpdate: number                 // Date.now() of its last span: the order of the cap (D10)
}

// RF5, the filters beside the text box (which is the table's own). They filter what is already on screen.
export interface ITracesFilter {
    services: string[]
    errorsOnly: boolean
    minDurationMs: number
}

export const DEFAULT_TRACE_CAP = 1000

export interface ITracesData {
    started: boolean
    traces: Map<string, ITrace>        // in order of last update: the first one is the one the cap drops
    paused: boolean                    // RF6: the screen is frozen, the traces keep arriving
    frozen: ITrace[]                   // what the screen shows while paused
    frozenIds: Set<string>             // the traces there were when it paused: the rest are 'new' in the counter
    cap: number
    exportInfo?: ITracesExportInfo     // what the back said about itself on START: where applications must export to
}

export class TracesData implements ITracesData {
    started = false
    traces = new Map<string, ITrace>()
    paused = false
    frozen: ITrace[] = []
    frozenIds = new Set<string>()
    cap = DEFAULT_TRACE_CAP
    exportInfo?: ITracesExportInfo
}
