import React, { useEffect, useMemo, useRef, useState } from 'react'
import { IContentProps, ChannelAppBar, ChannelNotStarted, TableToolbar, useStandardTable, otlpExportNote, otlpExportVariables } from '@kwirthmagnify/kwirth-common-front'
import {
    Box, Button, Checkbox, Divider, Drawer, FormControlLabel, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, MenuList, Select, Switch, Table, TableBody,
    TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography
} from '@mui/material'
import { ChevronRight, ContentCopy, DeleteSweep, Error as ErrorIcon, ExpandMore, Menu as MenuIcon, MoreVert, Pause, PlayArrow, Settings } from '@kwirthmagnify/kwirth-common-front/icons'
import { version as VERSION } from '../../package.json'
import { TracesIcon } from './icons'
import { TracesSettingsDialog } from './TracesSettingsDialog'
import { ITrace, ITracesData } from './TracesData'
import { ITracesSpan } from '../common/TracesTypes'
import { buildWaterfall, formatDuration, matchesFilter, searchTexts, spanDurationMs, spanKindLabel, spanStart, STATUS_ERROR, traceDurationMs, traceRoot } from './traceStore'

// The columns of the trace list (front only: they do not cross to the back).
enum ETraceColumn {
    START = 'start',
    ROOT = 'root',
    DURATION = 'duration',
    SPANS = 'spans',
    SERVICES = 'services',
    ERROR = 'error'
}

const nanoToIso = (nano: bigint): string => new Date(Number(nano / 1_000_000n)).toISOString()
const timeOf = (nano: bigint): string => nanoToIso(nano).substring(11, 23)

// A stable colour per service, the same in every trace: from its name, not from its position.
const serviceColor = (service: string): string => {
    let h = 0
    for (const c of service) h = (h * 31 + c.charCodeAt(0)) % 360
    return `hsl(${h}, 55%, 52%)`
}

/*
    Where a bar's duration goes, so it never sits on top of a bar: after the bar while there is room,
    before it when the bar reaches the end, and inside its end (in white) when the bar takes nearly all the width.
*/
const durationLabelPlace = (offsetPct: number, widthPct: number): Record<string, string | number> => {
    const end = offsetPct + widthPct
    if (end <= 85) return { left: `${end}%`, pl: 0.5, color: 'text.secondary' }
    if (offsetPct >= 15) return { right: `${100 - offsetPct}%`, pr: 0.5, color: 'text.secondary' }
    return { right: `${100 - end}%`, pr: 0.5, color: 'common.white' }
}

const copy = (text: string): void => { void navigator.clipboard?.writeText(text) }

// A snapshot for the paused screen: the traces keep growing underneath, the copy does not (RF6).
const snapshot = (trace: ITrace): ITrace => ({ ...trace, spans: new Map(trace.spans), services: [...trace.services] })

const formatValue = (value: unknown): string => typeof value === 'string' ? value : JSON.stringify(value)

const KeyValues: React.FC<{ title: string, values: Record<string, unknown>, testId: string }> = ({ title, values, testId }) => {
    const entries = Object.entries(values ?? {})
    if (entries.length === 0) return null
    return (
        <Box sx={{ mt: 1.5 }} data-testid={testId}>
            <Typography variant='subtitle2'>{title}</Typography>
            <Table size='small' sx={{ tableLayout: 'fixed', width: '100%' }}>
                <TableBody>
                    {entries.map(([k, v]) => (
                        <TableRow key={k}>
                            <TableCell sx={{ width: '40%', py: 0.25, fontFamily: 'monospace', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={k}>{k}</TableCell>
                            <TableCell sx={{ py: 0.25, fontFamily: 'monospace', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={formatValue(v)}>
                                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                                    <Box component='span' sx={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{formatValue(v)}</Box>
                                    <IconButton size='small' sx={{ p: 0.25 }} onClick={() => copy(formatValue(v))}><ContentCopy sx={{ fontSize: 12 }} /></IconButton>
                                </Box>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </Box>
    )
}

const SpanDetail: React.FC<{ span: ITracesSpan, trace: ITrace }> = ({ span, trace }) => (
    <Box sx={{ p: 1.5, overflow: 'auto', height: '100%' }} data-testid='traces-span-detail'>
        <Typography variant='subtitle1' sx={{ fontWeight: 600, wordBreak: 'break-all' }}>{span.name}</Typography>
        <Table size='small' sx={{ tableLayout: 'fixed', width: '100%', mt: 0.5 }}>
            <TableBody>
                {[
                    ['Service', span.service || '(none)'],
                    ['Kind', spanKindLabel(span.kind)],
                    ['Start', nanoToIso(spanStart(span))],
                    ['Offset', formatDuration(Number(spanStart(span) - trace.startUnixNano) / 1e6)],
                    ['Duration', formatDuration(spanDurationMs(span))],
                    ['Status', span.status?.code === STATUS_ERROR ? `error${span.status.message ? `: ${span.status.message}` : ''}` : span.status?.code === 1 ? 'ok' : 'unset'],
                    ['Span id', span.spanId],
                    ['Parent', span.parentSpanId ?? '(root)'],
                    ['Trace id', span.traceId]
                ].map(([k, v]) => (
                    <TableRow key={k}>
                        <TableCell sx={{ width: '30%', py: 0.25, fontSize: 12, color: 'text.secondary' }}>{k}</TableCell>
                        <TableCell sx={{ py: 0.25, fontSize: 12, fontFamily: 'monospace', wordBreak: 'break-all', color: k === 'Status' && span.status?.code === STATUS_ERROR ? 'error.main' : undefined }}>{v}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
        <KeyValues title='Attributes' values={span.attributes} testId='traces-span-attributes' />
        {span.events?.length > 0 && (
            <Box sx={{ mt: 1.5 }} data-testid='traces-span-events'>
                <Typography variant='subtitle2'>Events</Typography>
                {span.events.map((e, i) => (
                    <Box key={i} sx={{ mt: 0.5 }}>
                        <Typography variant='body2' sx={{ fontSize: 12 }}>
                            <b>{e.name}</b> · +{formatDuration(Number(BigInt(e.timeUnixNano || '0') - spanStart(span)) / 1e6)}
                        </Typography>
                        {Object.keys(e.attributes ?? {}).length > 0 && <Typography variant='caption' sx={{ fontFamily: 'monospace', color: 'text.secondary', wordBreak: 'break-all' }}>{JSON.stringify(e.attributes)}</Typography>}
                    </Box>
                ))}
            </Box>
        )}
        {span.links?.length > 0 && (
            <Box sx={{ mt: 1.5 }}>
                <Typography variant='subtitle2'>Links</Typography>
                {span.links.map((l, i) => <Typography key={i} variant='caption' component='div' sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{l.traceId} / {l.spanId}</Typography>)}
            </Box>
        )}
        <KeyValues title='Resource' values={span.resource} testId='traces-span-resource' />
    </Box>
)

const Waterfall: React.FC<{ trace: ITrace, selectedSpanId?: string, onSelect: (spanId: string) => void }> = ({ trace, selectedSpanId, onSelect }) => {
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
    const rows = buildWaterfall(trace, collapsed)
    const toggle = (spanId: string) => {
        const next = new Set(collapsed)
        if (next.has(spanId)) next.delete(spanId)
        else next.add(spanId)
        setCollapsed(next)
    }
    return (
        <Box sx={{ height: '100%', overflow: 'auto' }} data-testid='traces-waterfall'>
            <Box sx={{ display: 'flex', px: 1, py: 0.5, borderBottom: 1, borderColor: 'divider', position: 'sticky', top: 0, bgcolor: 'background.paper', zIndex: 1 }}>
                <Typography variant='caption' sx={{ width: '40%', color: 'text.secondary' }}>{trace.spans.size} spans · {trace.services.length} services</Typography>
                <Box sx={{ flex: 1, display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant='caption' sx={{ color: 'text.secondary' }}>0</Typography>
                    <Typography variant='caption' sx={{ color: 'text.secondary' }}>{formatDuration(traceDurationMs(trace))}</Typography>
                </Box>
            </Box>
            {rows.map(row => {
                const error = row.span.status?.code === STATUS_ERROR
                const selected = row.span.spanId === selectedSpanId
                return (
                    <Box key={row.span.spanId} onClick={() => onSelect(row.span.spanId)} data-testid='traces-waterfall-row'
                        sx={{ display: 'flex', alignItems: 'center', px: 1, height: 26, cursor: 'pointer', bgcolor: selected ? 'action.selected' : undefined, '&:hover': { bgcolor: selected ? 'action.selected' : 'action.hover' } }}>
                        <Box sx={{ width: '40%', display: 'flex', alignItems: 'center', minWidth: 0, pl: row.depth * 1.5 }}>
                            {row.hasChildren
                                ? <IconButton size='small' sx={{ p: 0 }} onClick={e => { e.stopPropagation(); toggle(row.span.spanId) }}>
                                    {collapsed.has(row.span.spanId) ? <ChevronRight fontSize='small' /> : <ExpandMore fontSize='small' />}
                                </IconButton>
                                : <Box sx={{ width: 20, flexShrink: 0 }} />}
                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: serviceColor(row.span.service), flexShrink: 0, mx: 0.5 }} />
                            <Tooltip title={`${row.span.service} · ${row.span.name}${row.orphan ? ' (its parent has not arrived)' : ''}`}>
                                <Typography variant='body2' noWrap sx={{ fontSize: 12, color: error ? 'error.main' : undefined, fontStyle: row.orphan ? 'italic' : undefined }}>
                                    {row.span.name}
                                </Typography>
                            </Tooltip>
                        </Box>
                        <Box sx={{ flex: 1, position: 'relative', height: 14 }}>
                            <Box sx={{ position: 'absolute', left: `${row.offsetPct}%`, width: `${row.widthPct}%`, top: 0, bottom: 0, borderRadius: 0.5,
                                bgcolor: error ? 'error.main' : serviceColor(row.span.service) }} />
                            <Typography variant='caption' sx={{ position: 'absolute', top: -2, fontSize: 11, whiteSpace: 'nowrap', ...durationLabelPlace(row.offsetPct, row.widthPct) }}>
                                {formatDuration(spanDurationMs(row.span))}
                            </Typography>
                        </Box>
                    </Box>
                )
            })}
        </Box>
    )
}

export const TracesTabContent: React.FC<IContentProps> = (props: IContentProps) => {
    const data = props.channelObject?.data as ITracesData

    // The tab fills the window from wherever it starts; the top is measured against the PAGE (+ scrollY).
    const containerRef = useRef<HTMLDivElement | null>(null)
    const [containerTop, setContainerTop] = useState(0)
    useEffect(() => {
        const update = () => { if (containerRef.current) setContainerTop(containerRef.current.getBoundingClientRect().top + window.scrollY) }
        update()
        const ro = new ResizeObserver(update)
        ro.observe(document.body)
        return () => ro.disconnect()
    }, [])

    const [services, setServices] = useState<string[]>([])
    const [errorsOnly, setErrorsOnly] = useState(false)
    const [minDuration, setMinDuration] = useState('')
    const [selectedTraceId, setSelectedTraceId] = useState<string | undefined>()
    const [selectedSpanId, setSelectedSpanId] = useState<string | undefined>()
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [, setVersion] = useState(0)

    const live = data ? [...data.traces.values()] : []
    const all = data?.paused ? data.frozen : live
    const filter = { services, errorsOnly, minDurationMs: Number(minDuration) || 0 }
    const rows = all.filter(t => matchesFilter(t, filter))
    const knownServices = useMemo(() => [...new Set(live.flatMap(t => t.services))].sort(), [live.length, data?.traces])
    const waiting = data?.paused ? live.filter(t => !data.frozenIds.has(t.traceId)).length : 0

    const table = useStandardTable<ITrace, ETraceColumn>(
        rows,
        searchTexts,
        ETraceColumn.START,
        { [ETraceColumn.START]: 120, [ETraceColumn.DURATION]: 100, [ETraceColumn.SPANS]: 85, [ETraceColumn.SERVICES]: 240, [ETraceColumn.ERROR]: 60 },
        'traces',
        (t, c) => {
            switch (c) {
                case ETraceColumn.START: return Number(t.startUnixNano / 1000n)
                case ETraceColumn.ROOT: return traceRoot(t)?.name ?? ''
                case ETraceColumn.DURATION: return traceDurationMs(t)
                case ETraceColumn.SPANS: return t.spans.size
                case ETraceColumn.SERVICES: return t.services.join(', ')
                case ETraceColumn.ERROR: return t.hasError
            }
        },
        'desc'
    )

    if (!data?.started) {
        return (
            <>
            <ChannelAppBar channelObject={props.channelObject} icon={<TracesIcon />} name='Traces' />
            <Box ref={containerRef} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', height: `calc(100vh - ${containerTop}px - 8px)`, px: 4 }}>
                <ChannelNotStarted icon={<TracesIcon color='primary' />} name='Traces' hint='Start the channel to see the OpenTelemetry traces this Kwirth receives, as they arrive.' channelObject={props.channelObject} />
            </Box>
            </>
        )
    }

    const pause = () => {
        data.frozen = live.map(snapshot)
        data.frozenIds = new Set(live.map(t => t.traceId))
        data.paused = true
        setVersion(v => v + 1)
    }
    const resume = () => {
        data.paused = false
        data.frozen = []
        data.frozenIds = new Set()
        setVersion(v => v + 1)
    }
    const clear = () => {
        data.traces = new Map()
        data.frozen = []
        data.frozenIds = new Set()
        setSelectedTraceId(undefined)
        setSelectedSpanId(undefined)
        setVersion(v => v + 1)
    }

    const selectedTrace = selectedTraceId ? all.find(t => t.traceId === selectedTraceId) : undefined
    const selectedSpan = selectedTrace && selectedSpanId ? selectedTrace.spans.get(selectedSpanId) : undefined
    const hidden = all.length - table.shown.length

    // ── Menu: the ⋮ in a tab; in full screen the hamburger on the common bar and a drawer, the versions at its foot ──
    const fullscreen = props.channelObject.isFullscreen === true
    const closeMenu = () => setMenuAnchor(null)
    const menuItems = (
        <MenuItem onClick={() => { closeMenu(); setSettingsOpen(true) }} data-testid='traces-menu-settings'>
            <ListItemIcon><Settings fontSize='small' /></ListItemIcon>
            <ListItemText>Settings</ListItemText>
        </MenuItem>
    )
    const menuButton = (
        <IconButton size='small' sx={fullscreen ? undefined : { mr: 1 }} onClick={e => setMenuAnchor(menuAnchor ? null : e.currentTarget)} data-testid='traces-menu'>
            {fullscreen ? <MenuIcon fontSize='small' /> : <MoreVert fontSize='small' />}
        </IconButton>
    )

    return (
        <>
        {/* In full screen the core hides its tab bar: the common bar says what this is and where, with the hamburger (nothing otherwise). */}
        <ChannelAppBar channelObject={props.channelObject} icon={<TracesIcon />} name='Traces' menu={menuButton} />
        <Box ref={containerRef} sx={{ display: 'flex', flexDirection: 'column', height: `calc(100vh - ${containerTop}px - 8px)` }} data-testid='traces-tab'>
            <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <TableToolbar title='Traces' shown={table.shown.length} total={all.length} filter={table.filter} onFilter={table.setFilter}
                placeholder='Span, service or attribute' testId='traces-toolbar' sx={{ flex: 1, minWidth: 0 }}
                detail={[hidden > 0 ? `${hidden} hidden by the filters` : '', `last ${data.cap} kept`].filter(s => s !== '').join(' · ')}>
                <Select size='small' multiple displayEmpty value={services} onChange={e => setServices(typeof e.target.value === 'string' ? e.target.value.split(',') : e.target.value)}
                    renderValue={v => v.length === 0 ? 'All services' : v.length === 1 ? v[0] : `${v.length} services`}
                    sx={{ width: 180, fontSize: 12, '& .MuiSelect-select': { py: 0.5, overflow: 'hidden', textOverflow: 'ellipsis' } }} data-testid='traces-filter-services'>
                    {knownServices.map(s => (
                        <MenuItem key={s} value={s} dense>
                            <Checkbox size='small' checked={services.includes(s)} />
                            <ListItemText primary={s || '(none)'} />
                        </MenuItem>
                    ))}
                </Select>
                <FormControlLabel sx={{ ml: 0 }} control={<Switch size='small' checked={errorsOnly} onChange={e => setErrorsOnly(e.target.checked)} />}
                    label={<Typography variant='caption'>Errors only</Typography>} data-testid='traces-filter-errors' />
                <TextField size='small' type='number' placeholder='Min ms' value={minDuration} onChange={e => setMinDuration(e.target.value)}
                    sx={{ width: 90, '& .MuiInputBase-input': { fontSize: 12, py: 0.5 } }} slotProps={{ htmlInput: { min: 0, 'data-testid': 'traces-filter-min' } }} />
                <Tooltip title={data.paused ? 'Resume: show what arrived meanwhile' : 'Pause: freeze the screen, traces keep arriving'}>
                    <Button size='small' variant={data.paused ? 'contained' : 'outlined'} startIcon={data.paused ? <PlayArrow /> : <Pause />} onClick={data.paused ? resume : pause}
                        sx={{ width: 130, flexShrink: 0 }} data-testid='traces-pause'>
                        {data.paused ? `Resume${waiting > 0 ? ` (${waiting})` : ''}` : 'Pause'}
                    </Button>
                </Tooltip>
                <Tooltip title='Clear the screen (it keeps receiving)'>
                    <IconButton size='small' onClick={clear} data-testid='traces-clear'><DeleteSweep fontSize='small' /></IconButton>
                </Tooltip>
            </TableToolbar>
                {/* in a tab, the ⋮ right of everything (the toolbar's filter included); in full screen the hamburger is on the bar */}
                {fullscreen ? null : menuButton}
            </Box>
            {fullscreen
                ? (
                    <Drawer anchor='left' open={Boolean(menuAnchor)} onClose={closeMenu} sx={{ '& .MuiDrawer-paper': { mt: '64px', height: 'calc(100% - 64px)', width: 260 } }} data-testid='traces-drawer'>
                        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                            <MenuList sx={{ flex: 1 }}>{menuItems}</MenuList>
                            <Typography variant='caption' sx={{ px: 1, pb: 0.5, color: 'text.disabled', fontSize: 10, fontWeight: 100 }} data-testid='traces-drawer-versions'>
                                {`Traces v${VERSION}`}{props.channelObject.kwirthVersion ? ` · Kwirth v${props.channelObject.kwirthVersion}` : ''}
                            </Typography>
                        </Box>
                    </Drawer>
                )
                : <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>{menuItems}</Menu>}
            {settingsOpen && <TracesSettingsDialog exportInfo={data.exportInfo} clusterUrl={props.channelObject.clusterUrl} onClose={() => setSettingsOpen(false)} />}
            <Divider />

            {all.length === 0 ? (
                // RF8: the likeliest trouble of whoever starts is that nothing is exporting here yet
                <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', px: 4, gap: 1 }} data-testid='traces-empty'>
                    <TracesIcon color='disabled' sx={{ fontSize: 48 }} />
                    <Typography variant='subtitle1'>No traces yet</Typography>
                    <Typography variant='body2' sx={{ color: 'text.secondary', maxWidth: 640 }}>
                        Point the OpenTelemetry exporter of your applications at this Kwirth. Every SDK can do it with <code>http/protobuf</code>; Node.js also with <code>http/json</code>. gRPC (port 4317) is not accepted.
                    </Typography>
                    <Box component='pre' sx={{ fontSize: 12, textAlign: 'left', bgcolor: 'action.hover', p: 1.5, borderRadius: 1, m: 0 }} data-testid='traces-empty-url'>
                        {otlpExportVariables(data.exportInfo?.inClusterEndpoint, props.channelObject.clusterUrl)}
                    </Box>
                    <Typography variant='caption' sx={{ color: 'text.secondary', maxWidth: 640 }} data-testid='traces-empty-note'>
                        {otlpExportNote(data.exportInfo?.inClusterEndpoint)}
                    </Typography>
                </Box>
            ) : (
                <>
                    <TableContainer sx={{ flex: '0 0 38%', minHeight: 0 }}>
                        <Table size='small' stickyHeader sx={{ width: '100%', tableLayout: 'fixed' }} data-testid='traces-table'>
                            <TableHead>
                                <TableRow>
                                    {table.header(ETraceColumn.START, 'Start')}
                                    {table.header(ETraceColumn.ROOT, 'Root span')}
                                    {table.header(ETraceColumn.DURATION, 'Duration', 'right')}
                                    {table.header(ETraceColumn.SPANS, 'Spans', 'right')}
                                    {table.header(ETraceColumn.SERVICES, 'Services')}
                                    {table.header(ETraceColumn.ERROR, 'Error')}
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {table.shown.map(t => {
                                    const root = traceRoot(t)
                                    return (
                                        <TableRow key={t.traceId} hover selected={t.traceId === selectedTraceId} sx={{ cursor: 'pointer' }} data-testid='traces-row'
                                            onClick={() => { setSelectedTraceId(t.traceId); setSelectedSpanId(t.rootSpanId) }}>
                                            <TableCell sx={{ fontSize: 12, fontFamily: 'monospace' }}>{timeOf(t.startUnixNano)}</TableCell>
                                            <TableCell sx={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={root ? `${root.service} · ${root.name}` : 'The root span has not arrived'}>
                                                {root ? root.name : <i>(no root)</i>}
                                            </TableCell>
                                            <TableCell align='right' sx={{ fontSize: 12 }}>{formatDuration(traceDurationMs(t))}</TableCell>
                                            <TableCell align='right' sx={{ fontSize: 12 }}>{t.spans.size}</TableCell>
                                            <TableCell sx={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={t.services.join(', ')}>
                                                {t.services.map(s => (
                                                    <Box key={s} component='span' sx={{ display: 'inline-flex', alignItems: 'center', mr: 1 }}>
                                                        <Box component='span' sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: serviceColor(s), mr: 0.5 }} />{s || '(none)'}
                                                    </Box>
                                                ))}
                                            </TableCell>
                                            <TableCell sx={{ fontSize: 12 }}>{t.hasError ? <ErrorIcon color='error' sx={{ fontSize: 16 }} data-testid='traces-row-error' /> : null}</TableCell>
                                        </TableRow>
                                    )
                                })}
                            </TableBody>
                        </Table>
                    </TableContainer>
                    <Divider />
                    <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
                        {selectedTrace ? (
                            <>
                                <Box sx={{ flex: 1, minWidth: 0 }}>
                                    <Waterfall key={selectedTrace.traceId} trace={selectedTrace} selectedSpanId={selectedSpanId} onSelect={setSelectedSpanId} />
                                </Box>
                                <Divider orientation='vertical' flexItem />
                                <Box sx={{ width: 400, flexShrink: 0, minHeight: 0 }}>
                                    {selectedSpan
                                        ? <SpanDetail span={selectedSpan} trace={selectedTrace} />
                                        : <Typography variant='body2' sx={{ p: 2, color: 'text.secondary' }}>Pick a span to see its detail.</Typography>}
                                </Box>
                            </>
                        ) : (
                            <Typography variant='body2' sx={{ p: 2, color: 'text.secondary' }}>
                                {selectedTraceId ? 'That trace is no longer on screen (the oldest are dropped past the limit).' : 'Pick a trace to see its waterfall.'}
                            </Typography>
                        )}
                    </Box>
                </>
            )}
        </Box>
        </>
    )
}
