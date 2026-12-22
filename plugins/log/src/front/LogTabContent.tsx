import React, { useEffect, useRef, useState } from 'react'
import { ILogLine, ILogData, LogData } from './LogData'
import { Box, Card, CardContent, CardHeader, Checkbox, Drawer, IconButton, InputAdornment, ListItemIcon, ListItemText, Menu, MenuItem, MenuList, Select, Stack, TextField, Typography, useTheme } from '@mui/material'
import { ChannelAppBar, ChannelNotStarted, IContentProps, cleanANSI } from '@kwirthmagnify/kwirth-common-front'
import { Error, Menu as MenuIcon, MoreVert, Settings, Subject, Warning } from '@mui/icons-material'
import { ILogConfig, LogConfig } from './LogConfig'
import { ELogSeverity, ELogSource } from '../common/LogTypes'
import { countsAsError, countsAsWarning, normalizeSeverity, passesOtlpFilters } from './otlpFilter'
import { LogSettingsDialog } from './LogSettingsDialog'
import { version as VERSION } from '../../package.json'

const ALL_SEVERITIES = Object.values(ELogSeverity)
const ALL_SOURCES = Object.values(ELogSource)
const SOURCE_NAMES: Record<ELogSource, string> = {
    [ELogSource.KUBERNETES]: 'Kubernetes',
    [ELogSource.OTLP]: 'OpenTelemetry'
}

const LogTabContent: React.FC<IContentProps> = (props: IContentProps) => {
    let logData: ILogData = props.channelObject.data || new LogData()
    let logConfig: ILogConfig = props.channelObject.config || new LogConfig()
    const theme = useTheme()

    const logBoxRef = useRef<HTMLDivElement | null>(null)
    const [logBoxTop, setLogBoxTop] = useState(0)
    const [isAtBottom, setIsAtBottom] = useState(true)
    const [filter, setFilter] = useState<string>('')
    const [filterCasing, setFilterCasing] = useState(false)
    const [filterRegex, setFilterRegex] = useState(false)
    // the OpenTelemetry filters: usable only when the tab was started including the OTLP logs
    const [sourceFilter, setSourceFilter] = useState<ELogSource[]>(ALL_SOURCES)
    const [severityFilter, setSeverityFilter] = useState<ELogSeverity[]>(ALL_SEVERITIES)
    const [traceFilter, setTraceFilter] = useState('')
    const [attributeFilter, setAttributeFilter] = useState('')
    const otlpEnabled = props.channelObject.instanceConfig?.otlp !== false
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
    const [settingsOpen, setSettingsOpen] = useState(false)

    const adornmentSelected = { margin: 0, borderWidth: 1, borderStyle: 'solid', borderColor: theme.palette.divider, paddingLeft: 3, paddingRight: 3, color: theme.palette.background.default, backgroundColor: theme.palette.text.primary, cursor: 'pointer' }
    const adornmentNotSelected = { margin: 0, borderWidth: 1, borderStyle: 'solid', borderColor: theme.palette.divider, backgroundColor: theme.palette.background.default, color: theme.palette.text.primary, paddingLeft: 3, paddingRight: 3, cursor: 'pointer' }

    useEffect(() => {
        if (logBoxRef.current) setLogBoxTop(logBoxRef.current.getBoundingClientRect().top)
    })

    useEffect(() => {
        if (isAtBottom && logBoxRef.current) {
            logBoxRef.current.scrollTo({ top: logBoxRef.current.scrollHeight, behavior: 'auto' })
        }
    }, [isAtBottom, logData.messages.length])

    if (!logData) return <pre></pre>

    const formatLogLine = (logLine: ILogLine) => {
        if (!logLine.pod) return <span>{cleanANSI(logLine.text)}</span>

        if (filter !== '') {
            if (filterCasing) {
                if (filterRegex) {
                    try {
                        const regex = new RegExp(filter)
                        if (!regex.test(logLine.text) && !regex.test(logLine.pod) && !regex.test(logLine.container)) return <></>
                    } catch { return <></> }
                } else {
                    if (!logLine.text.includes(filter) && !logLine.pod?.includes(filter) && !logLine.container?.includes(filter)) return <></>
                }
            } else {
                if (filterRegex) {
                    try {
                        const regex = new RegExp(filter.toLocaleLowerCase())
                        if (!regex.test(logLine.text.toLocaleLowerCase()) && !regex.test(logLine.pod?.toLocaleLowerCase()) && !regex.test(logLine.container?.toLocaleLowerCase())) return <></>
                    } catch { return <></> }
                } else {
                    if (!logLine.text.toLocaleLowerCase().includes(filter.toLowerCase()) && !logLine.pod?.toLocaleLowerCase().includes(filter.toLocaleLowerCase()) && !logLine.container?.toLocaleLowerCase().includes(filter.toLocaleLowerCase())) return <></>
                }
            }
        }
        if (otlpEnabled && !passesOtlpFilters(logLine, sourceFilter, severityFilter, traceFilter, attributeFilter)) return <></>

        if (logConfig.showNames) {
            return <>
                <span style={{ color: 'green' }}>{logLine.pod + ' '}</span>
                <span style={{ color: 'blue' }}>{logLine.container + ' '}</span>
                {lineBody(logLine)}
            </>
        }
        return lineBody(logLine)
    }

    // The text of a line. An OTLP line with timestamps keeps the time first, as a stdout line, and the marks after it.
    const lineBody = (logLine: ILogLine) => {
        const text = cleanANSI(logLine.text)
        if (logLine.source !== ELogSource.OTLP) return <span>{text}</span>
        const space = text.indexOf(' ')
        if (props.channelObject.instanceConfig?.timestamp !== true || space < 0) return <>{otlpMarks(logLine)}<span>{text}</span></>
        return <><span>{text.substring(0, space + 1)}</span>{otlpMarks(logLine)}<span>{text.substring(space + 1)}</span></>
    }

    // The color of an OTLP severity: errors red, warnings amber, debug and trace muted, the rest as any text.
    const severityColor = (severity: string | undefined): string | undefined => {
        switch (normalizeSeverity(severity)) {
            case ELogSeverity.ERROR:
            case ELogSeverity.FATAL:
                return theme.palette.error.main
            case ELogSeverity.WARN:
                return theme.palette.warning.main
            case ELogSeverity.DEBUG:
            case ELogSeverity.TRACE:
                return theme.palette.text.secondary
            default:
                return undefined
        }
    }

    // PRD D5: an OTLP line says so, and says its severity; a stdout line has nothing in front, as always.
    const otlpMarks = (logLine: ILogLine) => {
        if (logLine.source !== ELogSource.OTLP) return null
        return <>
            <span data-testid='log-otlp-mark' style={{ fontSize: '0.75em', padding: '0 4px', marginRight: 4, borderRadius: 3, border: `1px solid ${theme.palette.info.main}`, color: theme.palette.info.main }}>OTLP</span>
            {logLine.severity && <span data-testid='log-otlp-severity' style={{ color: severityColor(logLine.severity), fontWeight: 600 }}>{`[${logLine.severity}] `}</span>}
        </>
    }

    const handleScroll = () => {
        if (logBoxRef.current) {
            const { scrollTop, scrollHeight, clientHeight } = logBoxRef.current
            setIsAtBottom(scrollHeight - scrollTop - clientHeight < 25)
        }
    }

    /*
        Not started: the shared not-started screen (icon and name, what starting gives, and a Start button that opens
        the setup first, like the tab menu's Start). It used to draw nothing, and the tab stayed blank. The box ref is
        the log's: only one of the two is mounted at a time, and its measured top gives the height to centre in.
    */
    if (!logData.started) {
        return (
            <>
            <ChannelAppBar channelObject={props.channelObject} icon={<Subject />} name='Log' />
            <Stack ref={logBoxRef} sx={{ alignItems: 'center', justifyContent: 'center', flex: 1, width: '100%', minHeight: `calc(100vh - ${logBoxTop}px - 8px)`, px: 4 }}>
                <ChannelNotStarted icon={<Subject color='primary' />} name='Log'
                    hint='Log not started. Start the channel to stream the logs of the objects you selected.' channelObject={props.channelObject} />
            </Stack>
            </>
        )
    }

    // ── Menu: the ⋮ in a tab; in full screen the hamburger on the common bar and a drawer, the versions at its foot ──
    const fullscreen = props.channelObject.isFullscreen === true
    const closeMenu = () => setMenuAnchor(null)
    const menuItems = (
        <MenuItem onClick={() => { closeMenu(); setSettingsOpen(true) }} data-testid='log-menu-settings'>
            <ListItemIcon><Settings fontSize='small' /></ListItemIcon>
            <ListItemText>Settings</ListItemText>
        </MenuItem>
    )
    const menuButton = (
        <IconButton size='small' sx={fullscreen ? undefined : { ml: 1 }} onClick={e => setMenuAnchor(menuAnchor ? null : e.currentTarget)} data-testid='log-menu'>
            {fullscreen ? <MenuIcon fontSize='small' /> : <MoreVert fontSize='small' />}
        </IconButton>
    )

    return (
        <>
            {/* In full screen the core hides its tab bar: the common bar says what this is and where, with the hamburger (nothing otherwise). */}
            <ChannelAppBar channelObject={props.channelObject} icon={<Subject />} name='Log' menu={menuButton} />
            {fullscreen
                ? (
                    <Drawer anchor='left' open={Boolean(menuAnchor)} onClose={closeMenu} sx={{ '& .MuiDrawer-paper': { mt: '64px', height: 'calc(100% - 64px)', width: 260 } }} data-testid='log-drawer'>
                        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                            <MenuList sx={{ flex: 1 }}>{menuItems}</MenuList>
                            <Typography variant='caption' sx={{ px: 1, pb: 0.5, color: 'text.disabled', fontSize: 10, fontWeight: 100 }} data-testid='log-drawer-versions'>
                                {`Log v${VERSION}`}{props.channelObject.kwirthVersion ? ` · Kwirth v${props.channelObject.kwirthVersion}` : ''}
                            </Typography>
                        </Box>
                    </Drawer>
                )
                : <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>{menuItems}</Menu>}
            {settingsOpen && <LogSettingsDialog exportInfo={logData.exportInfo} clusterUrl={props.channelObject.clusterUrl} onClose={() => setSettingsOpen(false)} />}
            {logData.started &&
                <Card sx={{ display: 'flex', flexDirection: 'column', flex: 1, width: '98%', alignSelf: 'center', mt: 1, minHeight: 0 }}>
                    <CardHeader title={
                        <Stack direction='row' sx={{
                            alignItems: 'center'
                        }}>
                            <Typography sx={{
                                mr: 4
                            }}><b>Lines:</b> {logData.messages.length}</Typography>
                            <Typography sx={{
                                mr: 4
                            }}><Warning fontSize='small' sx={{ mb: 0.25, color: 'warning.main' }} /><b>&nbsp;Warning:</b> {logData.messages.filter(countsAsWarning).length}</Typography>
                            <Typography sx={{
                                mr: 4
                            }}><Error fontSize='small' sx={{ mb: 0.25, color: 'error.main' }} /><b>&nbsp;Error:</b> {logData.messages.filter(countsAsError).length}</Typography>
                            <Typography sx={{ flexGrow: 1 }} />
                            <Select<ELogSource[]> variant='standard' size='small' multiple displayEmpty disabled={!otlpEnabled}
                                value={ALL_SOURCES.filter(s => sourceFilter.includes(s))}
                                onChange={(e) => setSourceFilter(e.target.value as ELogSource[])}
                                renderValue={(sel) => sel.length === ALL_SOURCES.length ? 'All sources' : sel.length === 0 ? 'No source' : sel.map(s => SOURCE_NAMES[s]).join(', ')}
                                SelectDisplayProps={{ 'aria-label': 'Source' }} sx={{ width: 160, mr: 2 }}>
                                {ALL_SOURCES.map(s => (
                                    <MenuItem key={s} value={s} dense>
                                        <Checkbox size='small' checked={sourceFilter.includes(s)} />
                                        <ListItemText primary={SOURCE_NAMES[s]} />
                                    </MenuItem>
                                ))}
                            </Select>
                            <Select<ELogSeverity[]> variant='standard' size='small' multiple displayEmpty disabled={!otlpEnabled}
                                value={ALL_SEVERITIES.filter(s => severityFilter.includes(s))}
                                onChange={(e) => setSeverityFilter(e.target.value as ELogSeverity[])}
                                renderValue={(sel) => sel.length === ALL_SEVERITIES.length ? 'All severities' : sel.length === 0 ? 'No severity' : sel.join(', ')}
                                SelectDisplayProps={{ 'aria-label': 'Severity' }} sx={{ width: 150, mr: 2 }}>
                                {ALL_SEVERITIES.map(s => (
                                    <MenuItem key={s} value={s} dense>
                                        <Checkbox size='small' checked={severityFilter.includes(s)} />
                                        <ListItemText primary={s} slotProps={{ primary: { sx: { color: severityColor(s), fontWeight: 600 } } }} />
                                    </MenuItem>
                                ))}
                            </Select>
                            <TextField value={traceFilter} onChange={(e) => setTraceFilter(e.target.value)} disabled={!otlpEnabled} size='small' variant='standard'
                                placeholder='Trace ID...' slotProps={{ htmlInput: { 'aria-label': 'Trace ID' } }} sx={{ width: 150, mr: 2 }} />
                            <TextField value={attributeFilter} onChange={(e) => setAttributeFilter(e.target.value)} disabled={!otlpEnabled} size='small' variant='standard'
                                placeholder='attribute=value' slotProps={{ htmlInput: { 'aria-label': 'Attribute' } }} sx={{ width: 180, mr: 2 }} />
                            <TextField value={filter} onChange={(e: any) => setFilter(e.target?.value)} disabled={!logData.started} size='small' variant='standard' placeholder='Filter...'
                                slotProps={{
                                    input: {
                                        endAdornment: <>
                                            <InputAdornment position='start' onClick={() => logData.started && setFilterRegex(!filterRegex)} sx={{ m: 0 }}>
                                                <Typography sx={filterRegex ? adornmentSelected : adornmentNotSelected}>.*</Typography>
                                            </InputAdornment>
                                            <InputAdornment position='start' onClick={() => logData.started && setFilterCasing(!filterCasing)} sx={{ m: 0, ml: 1 }}>
                                                <Typography sx={filterCasing ? adornmentSelected : adornmentNotSelected}>Aa</Typography>
                                            </InputAdornment>
                                        </>
                                    }
                                }}
                            />
                            {/* in a tab, the ⋮ right of everything; in full screen the hamburger is on the common bar */}
                            {fullscreen ? null : menuButton}
                        </Stack>} />
                    <CardContent sx={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, p: 0, '&:last-child': { pb: 0 } }}>
                        <Box ref={logBoxRef} sx={{ display: 'flex', flexDirection: 'column', width: '100%', overflowY: 'auto', flexGrow: 1, height: `calc(100vh - ${logBoxTop}px - 16px)` }} onScroll={handleScroll}>
                            <pre style={{ fontSize: '0.75rem' }}>
                                {logData.messages.map((message, index) => <div key={index}>{formatLogLine(message)}</div>)}
                            </pre>
                        </Box>
                    </CardContent>
                </Card>}
        </>
    );
}

export { LogTabContent }
