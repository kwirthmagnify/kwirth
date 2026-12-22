import React, { useEffect, useRef, useState } from 'react'
import { Button, Card, Checkbox, Chip, Dialog, DialogActions, DialogContent, FormControl, FormControlLabel, InputLabel, List, ListItem, ListItemButton, ListItemText, MenuItem, Select, Stack, Tab, Tabs, TextField, Tooltip, Typography} from '@mui/material'
import { EInstanceConfigView } from '@kwirthmagnify/kwirth-common'
import { ISetupProps, DialogTitleHelp, docsUrl } from '@kwirthmagnify/kwirth-common-front'
import type { MetricDefinition } from '@kwirthmagnify/kwirth-common-front'
import { BarChart } from '@mui/icons-material'
import { MetricsInstanceConfig, MetricsConfig } from './MetricsConfig'
import { EMetricsConfigMode, IOtlpMetricInfo } from '../common/MetricsTypes'
import { IMetricsData } from './MetricsData'
import { loadOtlpCatalog } from './otlpCatalog'
import { isOtlpName, otlpDefinitionOf, otlpDefinitions, otlpLabelOf } from './otlpDefinitions'

const MetricsIcon = <BarChart/>

/*
    The fixed size of the content: the dialog is as big as this, on any screen.
    The list column takes what OPTIONS_WIDTH leaves; the options column (drawing options, chart, depth, width,
    interval) sets the height of the row, and the list fills it.
*/
const CONTENT_WIDTH = 908
const OPTIONS_WIDTH = 224
const CARD_PADDING = 12
const FILTER_HEIGHT = 44
const TABS_HEIGHT = 48
const LIST_HEIGHT = 300
const CHIPS_HEIGHT = 96

// Where the metrics of the list come from (D14): one tab each, with how many there are
enum EMetricsSetupTab {
    KUBERNETES = 'kubernetes',
    OPENTELEMETRY = 'opentelemetry'
}

const MetricsSetup: React.FC<ISetupProps> = (props:ISetupProps) => {
    let metricsInstanceConfig:MetricsInstanceConfig = props.setupConfig?.channelInstanceConfig || new MetricsInstanceConfig()
    let metricsConfig:MetricsConfig = props.setupConfig?.channelConfig || new MetricsConfig()
    let allMetricsList = props.channelObject.metricsList
    
    let multiAssets=false
    if (props.channelObject) {
        switch (props.channelObject.view) {
            case EInstanceConfigView.NAMESPACE:
                multiAssets = props.channelObject.namespace.split(',').length > 1
                break
            case EInstanceConfigView.GROUP:
                multiAssets = props.channelObject.group.split(',').length > 1
                break
            case EInstanceConfigView.POD:
                multiAssets = props.channelObject.pod.split(',').length > 1
                break
            case EInstanceConfigView.CONTAINER:
                multiAssets = props.channelObject.container.split(',').length > 1
                break
        }
    }

    let merge = multiAssets? (metricsConfig.merge) : false
    let aggregate = multiAssets? (!merge && (metricsInstanceConfig.aggregate)) : false
    let stack = multiAssets? (merge && (metricsConfig.stack)) : false

    const [metricsNames, setMetricsNames] = React.useState<string[]>(metricsInstanceConfig.metrics)
    const [metricsInterval, setMetricsInterval] = useState(metricsInstanceConfig.interval)
    const [metricsDepth, setMetricsDepth] = useState(metricsConfig.depth)
    const [metricsWidth, setMetricsWidth] = useState(metricsConfig.width)
    const [assetAggregate, setAssetAggregate] = React.useState(aggregate)
    const [assetMerge, setAssetMerge] = React.useState(merge)
    const [assetStack, setAssetStack] = React.useState(stack)
    const [chart, setChart] = useState(metricsConfig.chart)
    const [metricsFilter, setMetricsFilter] = useState('')
    const [tab, setTab] = useState<EMetricsSetupTab>(EMetricsSetupTab.KUBERNETES)
    const setDefaultRef = useRef<HTMLInputElement|null>(null)

    // The OTLP metrics the back has seen (D4): what was read last time is shown at once, and read again
    const [otlpCatalog, setOtlpCatalog] = useState<IOtlpMetricInfo[] | undefined>((props.channelObject.data as IMetricsData | undefined)?.otlpCatalog)
    useEffect(() => {
        let alive = true
        loadOtlpCatalog(props.channelObject).then(catalog => { if (alive) setOtlpCatalog(catalog) })
        return () => { alive = false }
    }, [props.channelObject])

    /*
        Two tabs (D14): Kubernetes (cAdvisor) and OpenTelemetry, each with how many metrics pass the filter, so it shows
        at a glance whether there is any OpenTelemetry metric. Each metric says where it comes from, so there is no
        switch: a group with nothing chosen is simply not drawn. A chosen OTLP metric that has left the catalog is still
        listed, so it can be unticked.
    */
    const cadvisorNames = allMetricsList ? Array.from(allMetricsList.keys()).filter(name => name.startsWith('container_') || name.startsWith('kwirth_')) : []
    const otlpList = otlpDefinitions(otlpCatalog ?? [])
    for (const name of metricsNames) if (isOtlpName(name) && !otlpList.has(name)) otlpList.set(name, otlpDefinitionOf(name, otlpCatalog)!)
    const otlpNames = Array.from(otlpList.keys()).sort()
    const cadvisorShown = cadvisorNames.filter(name => name.includes(metricsFilter))
    const otlpShown = otlpNames.filter(name => name.includes(metricsFilter))

    const metricItem = (name: string, label: string, definition: MetricDefinition | undefined) => (
        <ListItem key={name} disablePadding>
            <ListItemButton onClick={() => metricAddOrRemove(name)} dense>
                <Tooltip title={<><Typography sx={{ fontSize: 12 }}><b>{definition?.type}</b></Typography><Typography sx={{ fontSize: 12 }}>{definition?.help}</Typography></>} placement="bottom-start" enterDelay={750}>
                    <ListItemText primary={label} sx={{color:metricsNames.includes(name)?'text.primary':'text.secondary'}} />
                </Tooltip>
            </ListItemButton>
        </ListItem>
    )
    const otlpEmpty = otlpCatalog === undefined ? 'Reading the metrics received...' : 'No OpenTelemetry metrics received'

    const ok = () =>{
        // always stream: snapshot was never offered (the selector was disabled), so the dialog no longer shows it
        metricsInstanceConfig.mode = EMetricsConfigMode.STREAM
        metricsInstanceConfig.interval = metricsInterval
        metricsInstanceConfig.aggregate = assetAggregate
        metricsInstanceConfig.metrics = metricsNames
        metricsConfig.depth = metricsDepth
        metricsConfig.width = metricsWidth
        metricsConfig.lineHeight = 300
        metricsConfig.configurable = true
        metricsConfig.compact = false
        metricsConfig.legend = true
        metricsConfig.merge = assetMerge
        metricsConfig.stack = assetStack
        metricsConfig.chart = chart
        props.onChannelSetupClosed(props.channel,
        {
            channelId: props.channel.channelId,
            channelConfig: metricsConfig,
            channelInstanceConfig: metricsInstanceConfig
        }, true, setDefaultRef.current?.checked || false)
    }

    const cancel = () => {
        props.onChannelSetupClosed(props.channel, 
        {
            channelId: props.channel.channelId,
            channelConfig: undefined,
            channelInstanceConfig:undefined
        }, false, false)
    }

    const metricAddOrRemove = (value:string) => {
        const currentIndex = metricsNames.indexOf(value)
        const newChecked = [...metricsNames]
        if (currentIndex < 0) 
            newChecked.push(value)
        else
            newChecked.splice(currentIndex, 1)
        setMetricsNames(newChecked);
    }

    const metricsDelete = (value:string) => {
        const currentIndex = metricsNames.indexOf(value)
        const newChecked = [...metricsNames]
        if (currentIndex >= 0) newChecked.splice(currentIndex, 1)
        setMetricsNames(newChecked);
    }

    return (
        <>
            {/* The content has a FIXED size and the dialog adapts to it. It used to be sized against the window
                (vw/vh and percentages), so the content shrank or grew with the screen and the dialog scrolled
                whenever it did not fit. What is variable (the metric list, the chosen chips) scrolls INSIDE its
                own fixed box. */}
            <Dialog open={true} maxWidth={false}>
                <DialogTitleHelp section='guide/user/07-everyday-tasks?id=build-a-metrics-view' docsUrl={docsUrl(props.channelObject.clusterUrl, 'core', 'kwirth')}>Configure metrics for {props.channelObject?.view}</DialogTitleHelp>
                <DialogContent >
                    <Stack spacing={2} direction={'column'} sx={{ mt:'4px', width: CONTENT_WIDTH }}>
                        {/* the filter, the tabs and the list in one column; the drawing options beside them, from the filter's height */}
                        <Stack direction={'row'} spacing={2} sx={{width:'100%', height: FILTER_HEIGHT + TABS_HEIGHT + LIST_HEIGHT + 2 * CARD_PADDING}}>
                            <Card variant='outlined' sx={{flex: 1, minWidth: 0, height: '100%', p: `${CARD_PADDING}px`, pt: '2px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column'}}>
                                <TextField value={metricsFilter} onChange={(event) => setMetricsFilter(event.target.value)} sx={{width:'100%', height: FILTER_HEIGHT}} variant='standard' label='Filter' autoFocus></TextField>
                                <Tabs value={tab} onChange={(_e, value: EMetricsSetupTab) => setTab(value)} variant='fullWidth' sx={{ minHeight: TABS_HEIGHT, borderBottom: 1, borderColor: 'divider' }}>
                                    <Tab value={EMetricsSetupTab.KUBERNETES} label={`Kubernetes (cAdvisor) · ${cadvisorShown.length}`} data-testid='metrics-setup-tab-kubernetes' />
                                    <Tab value={EMetricsSetupTab.OPENTELEMETRY} label={`OpenTelemetry · ${otlpCatalog === undefined ? '…' : otlpShown.length}`} data-testid='metrics-setup-tab-opentelemetry' />
                                </Tabs>
                                <List sx={{ width: '100%', flex: 1, minHeight: 0, overflowY: 'auto' }} dense>
                                    { tab === EMetricsSetupTab.KUBERNETES && cadvisorShown.map(name => metricItem(name, name, allMetricsList?.get(name))) }
                                    { tab === EMetricsSetupTab.OPENTELEMETRY && otlpNames.length === 0 && <ListItem dense><ListItemText secondary={otlpEmpty} /></ListItem> }
                                    { tab === EMetricsSetupTab.OPENTELEMETRY && otlpShown.map(name => metricItem(name, otlpLabelOf(name), otlpList.get(name))) }
                                </List>
                            </Card>

                            <Card variant='outlined' sx={{width: OPTIONS_WIDTH, flexShrink: 0, height: '100%', p: `${CARD_PADDING}px`, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 1}}>
                                {/* everything starts at the card's inner edge: no -11px margin on the labels, no left padding on the boxes */}
                                <FormControlLabel sx={{ml: 0}} control={<Checkbox sx={{pl: 0}} checked={assetAggregate} onChange={(e) => setAssetAggregate(e.target.checked)}/>} disabled={!multiAssets || assetMerge} label='Aggregate' />
                                <FormControlLabel sx={{ml: 0}} control={<Checkbox sx={{pl: 0}} checked={assetMerge} onChange={(e) => setAssetMerge(e.target.checked)}/>} disabled={!multiAssets || assetAggregate} label='Merge' />
                                <FormControlLabel sx={{ml: 0}} control={<Checkbox sx={{pl: 0}} checked={assetStack} onChange={(e) => setAssetStack(e.target.checked)}/>} disabled={!assetMerge || (assetMerge && !('area bar'.includes(chart)))} label='Stack' />
                                <FormControl variant="standard">
                                    <InputLabel>Chart</InputLabel>
                                    <Select value={chart} onChange={(e) => setChart(e.target.value)} variant='standard'>
                                        <MenuItem value={'value'}>Value</MenuItem>
                                        <MenuItem value={'line'}>Line</MenuItem>
                                        <MenuItem value={'area'}>Area</MenuItem>
                                        <MenuItem value={'bar'}>Bar</MenuItem>
                                        <MenuItem value={'pie'}>Pie</MenuItem>
                                        <MenuItem value={'treemap'}>Treemap</MenuItem>
                                    </Select>
                                </FormControl>
                                <FormControl variant="standard">
                                    <InputLabel>Depth</InputLabel>
                                    <Select value={metricsDepth} onChange={(e) => setMetricsDepth(+e.target.value)} variant='standard'>
                                        <MenuItem value={10}>10</MenuItem>
                                        <MenuItem value={20}>20</MenuItem>
                                        <MenuItem value={50}>50</MenuItem>
                                        <MenuItem value={100}>100</MenuItem>
                                    </Select>
                                </FormControl>
                                <FormControl variant="standard">
                                    <InputLabel>Width</InputLabel>
                                    <Select value={metricsWidth} onChange={(e)=> setMetricsWidth(+e.target.value)} variant='standard'>
                                        <MenuItem value={1}>1</MenuItem>
                                        <MenuItem value={2}>2</MenuItem>
                                        <MenuItem value={3}>3</MenuItem>
                                        <MenuItem value={4}>4</MenuItem>
                                        <MenuItem value={5}>5</MenuItem>
                                        <MenuItem value={6}>6</MenuItem>
                                    </Select>
                                </FormControl>
                                <TextField value={metricsInterval} onChange={(e) => setMetricsInterval(+e.target.value)} variant='standard' label='Interval' type='number'></TextField>
                            </Card>
                        </Stack>

                        {/* useFlexGap: with wrap, Stack's margin-based spacing indents every wrapped line. */}
                        <Card variant='outlined' sx={{p: `${CARD_PADDING}px`}}>
                            <Stack direction="row" spacing={1} useFlexGap sx={{width:'100%', flexWrap: 'wrap', alignContent: 'flex-start', height: CHIPS_HEIGHT, overflowY:'auto'}} >
                                { metricsNames.map((value,index) => <Chip key={index} label={value} onDelete={() => metricsDelete(value)} size="small"/> ) }
                            </Stack>
                        </Card>

                    </Stack>

                </DialogContent>
                <DialogActions>
                    <FormControlLabel control={<Checkbox slotProps={{ input: { ref: setDefaultRef } }}/>} label='Set as default' sx={{width:'100%', ml:'8px'}}/>
                    <Button onClick={ok} disabled={metricsNames.length===0}>OK</Button>
                    <Button onClick={cancel}>CANCEL</Button>
                </DialogActions>
            </Dialog>
        </>
    );
}

export { MetricsSetup, MetricsIcon }