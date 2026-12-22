import React, { useState, ChangeEvent, useRef } from 'react'
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, FormLabel, Radio, RadioGroup, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material'
import { ISetupProps } from '@kwirthmagnify/kwirth-common-front'
import { Subject } from '@mui/icons-material'
import { ILogConfig, LogInstanceConfig, LogConfig } from './LogConfig'
import { ELogSortOrder, ILogInstanceConfig } from './LogTypes'

const LogIcon = <Subject />

/*
    The content has a fixed size, measured for its tallest state (the Log Stream tab), and the dialog follows it: no
    switch or tab can make the box jump.
*/
const SETUP_WIDTH = 560
const SETUP_HEIGHT = 430

const LogSetup: React.FC<ISetupProps> = (props: ISetupProps) => {
    let logInstanceConfig: ILogInstanceConfig = props.setupConfig?.channelInstanceConfig || new LogInstanceConfig()
    let logConfig: ILogConfig = props.setupConfig?.channelConfig || new LogConfig()

    const [kubernetes, setKubernetes] = useState(logInstanceConfig.kubernetes !== false)
    const [otlp, setOtlp] = useState(logInstanceConfig.otlp !== false)
    const [selectedTab, setSelectedTab] = useState(logConfig.startDiagnostics && logInstanceConfig.kubernetes !== false ? 'sd' : 'log')
    const [maxMessages, setMaxMessages] = useState(logConfig.maxMessages)
    const [showNames, setShowNames] = useState(logConfig.showNames)
    const [maxPerPodMessages, setMaxPerPodMessages] = useState(logConfig.maxPerPodMessages)
    const [follow, setFollow] = useState(logConfig.follow)
    const [sortOrder, setSortOrder] = useState(logConfig.sortOrder)
    const [previous, setPrevious] = useState(logInstanceConfig.previous)
    const [timestamp, setTimestamp] = useState(logInstanceConfig.timestamp)
    const [fromStart, setFromStart] = useState(logInstanceConfig.fromStart)
    const [fromNowOn, setFromNowOn] = useState(logConfig.fromNowOn)
    const startTimeRef = useRef<any>(null)
    const defaultRef = useRef<HTMLInputElement | null>(null)

    // Start Diagnostics is Kubernetes only: with Kubernetes off, the dialog goes back to the Log Stream tab
    const changeKubernetes = (value: boolean) => {
        setKubernetes(value)
        if (!value) setSelectedTab('log')
    }

    const ok = () => {
        logConfig.follow = follow
        logConfig.showNames = showNames
        logConfig.maxMessages = maxMessages
        logConfig.maxPerPodMessages = maxPerPodMessages
        logConfig.sortOrder = sortOrder
        logConfig.fromNowOn = fromNowOn
        logConfig.startDiagnostics = (selectedTab === 'sd')
        logInstanceConfig.previous = previous
        logInstanceConfig.timestamp = timestamp
        logInstanceConfig.otlp = otlp
        logInstanceConfig.kubernetes = kubernetes
        logInstanceConfig.fromStart = fromStart || (selectedTab === 'sd')
        logInstanceConfig.startTime = fromNowOn ? Date.now() : new Date(startTimeRef.current?.value).getTime()
        props.onChannelSetupClosed(props.channel, {
            channelId: props.channel.channelId,
            channelConfig: logConfig,
            channelInstanceConfig: logInstanceConfig
        }, true, defaultRef.current?.checked || false)
    }

    const cancel = () => {
        props.onChannelSetupClosed(props.channel, {
            channelId: props.channel.channelId,
            channelConfig: undefined,
            channelInstanceConfig: undefined
        }, false, false)
    }

    return (
        <Dialog open={true} maxWidth={false}>
            <DialogTitle>Configure log stream</DialogTitle>
            <DialogContent sx={{ overflow: 'hidden' }}>
                <Box sx={{ width: SETUP_WIDTH, height: SETUP_HEIGHT, overflowY: 'auto' }}>
                    <Stack spacing={2} sx={{ pt: 1 }}>
                        {/* where the lines come from; at least one of the two (OK is disabled otherwise) */}
                        <Stack direction='row' sx={{ alignItems: 'center' }}>
                            <Stack direction='row' sx={{ alignItems: 'center', width: '50%' }}>
                                <Switch checked={kubernetes} onChange={(e: ChangeEvent<HTMLInputElement>) => changeKubernetes(e.target.checked)} slotProps={{ input: { 'aria-label': 'Include Kubernetes logs' } }} data-testid='log-setup-kubernetes' />
                                <Typography>Include Kubernetes logs</Typography>
                            </Stack>
                            {/* PRD otlp-logs D2: on by default; it only matters when the OpenTelemetry provider is installed */}
                            <Stack direction='row' sx={{ alignItems: 'center', width: '50%' }}>
                                <Switch checked={otlp} onChange={(e: ChangeEvent<HTMLInputElement>) => setOtlp(e.target.checked)} slotProps={{ input: { 'aria-label': 'Include OpenTelemetry logs' } }} data-testid='log-setup-otlp' />
                                <Typography>Include OpenTelemetry logs</Typography>
                            </Stack>
                        </Stack>
                        <Stack direction='row' sx={{ alignItems: 'baseline', gap: 2 }}>
                            <TextField value={maxMessages} onChange={(e: ChangeEvent<HTMLInputElement>) => setMaxMessages(+e.target.value)} variant='standard' label='Max messages' type='number' sx={{ width: '50%' }} />
                            <FormControlLabel control={<Checkbox checked={showNames} onChange={(e) => setShowNames(e.target.checked)} />} label='Show names' sx={{ width: '50%' }} />
                        </Stack>
                        <Tabs value={selectedTab} onChange={(_: React.SyntheticEvent, v: string) => setSelectedTab(v)}>
                            <Tab key='log' label='Log Stream' value='log' sx={{ width: '50%' }} />
                            <Tab key='sd' label='Start Diagnostics' value='sd' sx={{ width: '50%' }} disabled={!kubernetes} />
                        </Tabs>
                        <div hidden={selectedTab !== 'sd'}>
                            <Stack spacing={2}>
                                <TextField value={maxPerPodMessages} onChange={(e: ChangeEvent<HTMLInputElement>) => setMaxPerPodMessages(+e.target.value)} variant='standard' label='Max per Pod messages' type='number' fullWidth disabled={!kubernetes} />
                                <Stack spacing={1}>
                                    <FormLabel disabled={!kubernetes}>Message sort order:</FormLabel>
                                    <RadioGroup defaultValue='none' value={sortOrder} onChange={(e) => setSortOrder(e.target.value as ELogSortOrder)}>
                                        <Stack spacing={-1}>
                                            <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}><Radio value='none' disabled={!kubernetes} />Show messages as they arrive</Typography>
                                            <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}><Radio value='pod' disabled={!kubernetes} />Keep together messages from the same pod</Typography>
                                            <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}><Radio value='time' disabled={!kubernetes} />Use message time for sorting</Typography>
                                        </Stack>
                                    </RadioGroup>
                                </Stack>
                            </Stack>
                        </div>
                        <div hidden={selectedTab !== 'log'}>
                            <Stack direction='column'>
                                <Stack direction='row' sx={{ alignItems: 'baseline' }}>
                                    <Switch checked={fromNowOn} onChange={(e) => { setFromNowOn(e.target.checked); if (e.target.checked) setFromStart(false) }} disabled={!kubernetes} />
                                    <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}>Get messages from now on</Typography>
                                </Stack>
                                <Stack direction='row' sx={{ alignItems: 'baseline' }}>
                                    <Switch checked={fromStart && !fromNowOn} onChange={(e) => { setFromStart(e.target.checked); if (e.target.checked) setFromNowOn(false) }} disabled={fromNowOn || !kubernetes} />
                                    <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}>Get messages from container start time</Typography>
                                </Stack>
                                <TextField
                                    type='datetime-local'
                                    inputRef={startTimeRef}
                                    disabled={fromStart || fromNowOn || !kubernetes}
                                    label='Start time'
                                    variant='standard'
                                    defaultValue={new Date(Date.now() - 30 * 60 * 1000).toISOString().slice(0, 16)}
                                    sx={{ ml: '60px' }}
                                    slotProps={{ inputLabel: { shrink: true } }}
                                />
                            </Stack>
                            <Stack direction='row' sx={{ alignItems: 'baseline' }}>
                                <Switch checked={previous} onChange={(e: ChangeEvent<HTMLInputElement>) => setPrevious(e.target.checked)} disabled={!kubernetes} />
                                <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}>Get messages of previous container</Typography>
                            </Stack>
                            {/* it also puts the time in front of the OpenTelemetry lines: active with Kubernetes off */}
                            <Stack direction='row' sx={{ alignItems: 'baseline' }}>
                                <Switch checked={timestamp} onChange={(e: ChangeEvent<HTMLInputElement>) => setTimestamp(e.target.checked)} />
                                <Typography>Add timestamp to messages</Typography>
                            </Stack>
                            <Stack direction='row' sx={{ alignItems: 'baseline' }}>
                                <Switch checked={follow} onChange={(e: ChangeEvent<HTMLInputElement>) => setFollow(e.target.checked)} disabled={!kubernetes} />
                                <Typography color={kubernetes ? 'text.primary' : 'text.disabled'}>Follow new messages</Typography>
                            </Stack>
                        </div>
                    </Stack>
                </Box>
            </DialogContent>
            <DialogActions>
                <FormControlLabel control={<Checkbox slotProps={{ input: { ref: defaultRef } }} />} label='Set as default' sx={{ width: '100%', ml: '8px' }} />
                <Button variant='outlined' onClick={ok} disabled={!kubernetes && !otlp}>OK</Button>
                <Button variant='outlined' onClick={cancel}>CANCEL</Button>
            </DialogActions>
        </Dialog>
    );
}

export { LogSetup, LogIcon }
