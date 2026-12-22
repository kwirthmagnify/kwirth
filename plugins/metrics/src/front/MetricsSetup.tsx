import React, { useEffect, useRef, useState } from 'react'
import { Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, FormControl, FormControlLabel, InputLabel, List, ListItem, ListItemButton, ListItemText, ListSubheader, MenuItem, Select, Stack, TextField, Tooltip, Typography} from '@mui/material'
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
    CONTENT_WIDTH holds four FIELD_WIDTH fields plus the 3 gaps (8px each) between them.
*/
const FIELD_WIDTH = 170
const CONTENT_WIDTH = FIELD_WIDTH * 4 + 3 * 8
const OPTIONS_WIDTH = 200
const LIST_HEIGHT = 240
const CHIPS_HEIGHT = 64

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
    const [metricsMode, setMetricsMode] = useState(metricsInstanceConfig.mode)
    const [metricsInterval, setMetricsInterval] = useState(metricsInstanceConfig.interval)
    const [metricsDepth, setMetricsDepth] = useState(metricsConfig.depth)
    const [metricsWidth, setMetricsWidth] = useState(metricsConfig.width)
    const [assetAggregate, setAssetAggregate] = React.useState(aggregate)
    const [assetMerge, setAssetMerge] = React.useState(merge)
    const [assetStack, setAssetStack] = React.useState(stack)
    const [chart, setChart] = useState(metricsConfig.chart)
    const [metricsFilter, setMetricsFilter] = useState('')
    const setDefaultRef = useRef<HTMLInputElement|null>(null)

    // The OTLP metrics the back has seen (D4): what was read last time is shown at once, and read again
    const [otlpCatalog, setOtlpCatalog] = useState<IOtlpMetricInfo[] | undefined>((props.channelObject.data as IMetricsData | undefined)?.otlpCatalog)
    useEffect(() => {
        let alive = true
        loadOtlpCatalog(props.channelObject).then(catalog => { if (alive) setOtlpCatalog(catalog) })
        return () => { alive = false }
    }, [props.channelObject])

    /*
        Two groups (D14): Kubernetes (cAdvisor) and OpenTelemetry. Each metric says where it comes from, so there is no
        switch: a group with nothing chosen is simply not drawn. A chosen OTLP metric that has left the catalog is still
        listed, so it can be unticked.
    */
    const cadvisorNames = allMetricsList ? Array.from(allMetricsList.keys()).filter(name => name.startsWith('container_') || name.startsWith('kwirth_')) : []
    const otlpList = otlpDefinitions(otlpCatalog ?? [])
    for (const name of metricsNames) if (isOtlpName(name) && !otlpList.has(name)) otlpList.set(name, otlpDefinitionOf(name, otlpCatalog)!)
    const otlpNames = Array.from(otlpList.keys()).sort()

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
        metricsInstanceConfig.mode = metricsMode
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
                    <Stack spacing={2} direction={'column'} sx={{ mt:'16px', width: CONTENT_WIDTH }}>
                        <Stack direction={'row'} spacing={1} >
                            <FormControl sx={{width: FIELD_WIDTH}}>
                                <InputLabel>Mode</InputLabel>
                                <Select value={metricsMode} onChange={(e) => setMetricsMode(e.target.value as EMetricsConfigMode)} variant='standard' disabled>
                                    <MenuItem value={EMetricsConfigMode.SNAPSHOT}>Snapshot</MenuItem>
                                    <MenuItem value={EMetricsConfigMode.STREAM}>Stream</MenuItem>
                                </Select>
                            </FormControl>
                            <FormControl variant="standard" sx={{width: FIELD_WIDTH}}>
                                <InputLabel>Depth</InputLabel>
                                <Select value={metricsDepth} onChange={(e) => setMetricsDepth(+e.target.value)} variant='standard'>
                                    <MenuItem value={10}>10</MenuItem>
                                    <MenuItem value={20}>20</MenuItem>
                                    <MenuItem value={50}>50</MenuItem>
                                    <MenuItem value={100}>100</MenuItem>
                                </Select>
                            </FormControl>
                            <FormControl variant="standard" sx={{width: FIELD_WIDTH}}>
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
                            <TextField value={metricsInterval} onChange={(e) => setMetricsInterval(+e.target.value)} sx={{width: FIELD_WIDTH}} variant='standard' label='Interval' type='number'></TextField>
                        </Stack>

                        <TextField value={metricsFilter} onChange={(event) => setMetricsFilter(event.target.value)} sx={{width:'100%'}} variant='standard' label='Filter' autoFocus></TextField>

                        <Stack direction={'row'} spacing={1} sx={{width:'100%', height: LIST_HEIGHT}}>
                            <Stack direction={'column'} sx={{flex: 1, minWidth: 0, height: '100%'}}>
                                <List sx={{ width: '100%', height: '100%', overflowY: 'auto' }} subheader={<li />}>
                                    <li>
                                        <ul style={{ padding: 0 }}>
                                            <ListSubheader>Kubernetes (cAdvisor)</ListSubheader>
                                            { cadvisorNames.filter(name => name.includes(metricsFilter)).map(name => metricItem(name, name, allMetricsList?.get(name))) }
                                        </ul>
                                    </li>
                                    <li>
                                        <ul style={{ padding: 0 }}>
                                            <ListSubheader>OpenTelemetry</ListSubheader>
                                            { otlpNames.length === 0 && <ListItem dense><ListItemText secondary={otlpEmpty} /></ListItem> }
                                            { otlpNames.filter(name => name.includes(metricsFilter)).map(name => metricItem(name, otlpLabelOf(name), otlpList.get(name))) }
                                        </ul>
                                    </li>
                                </List>
                            </Stack>

                            <Stack direction={'column'} sx={{width: OPTIONS_WIDTH, flexShrink: 0}} spacing={1}>
                                <FormControlLabel control={<Checkbox checked={assetAggregate} onChange={(e) => setAssetAggregate(e.target.checked)}/>} disabled={!multiAssets || assetMerge} label='Aggregate' />
                                <FormControlLabel control={<Checkbox checked={assetMerge} onChange={(e) => setAssetMerge(e.target.checked)}/>} disabled={!multiAssets || assetAggregate} label='Merge' />
                                <FormControlLabel control={<Checkbox checked={assetStack} onChange={(e) => setAssetStack(e.target.checked)}/>} disabled={!assetMerge || (assetMerge && !('area bar'.includes(chart)))} label='Stack' />
                                <FormControl variant="standard">
                                    <InputLabel sx={{ml:1}}>Chart</InputLabel>
                                    <Select value={chart} onChange={(e) => setChart(e.target.value)} sx={{ml:1}} variant='standard'>
                                        <MenuItem value={'value'}>Value</MenuItem>
                                        <MenuItem value={'line'}>Line</MenuItem>
                                        <MenuItem value={'area'}>Area</MenuItem>
                                        <MenuItem value={'bar'}>Bar</MenuItem>
                                        <MenuItem value={'pie'}>Pie</MenuItem>
                                        <MenuItem value={'treemap'}>Treemap</MenuItem>
                                    </Select>
                                </FormControl>

                            </Stack>
                        </Stack>

                        {/* useFlexGap: with wrap, Stack's margin-based spacing indents every wrapped line. */}
                        <Stack direction="row" spacing={1} useFlexGap sx={{width:'100%', flexWrap: 'wrap', alignContent: 'flex-start', height: CHIPS_HEIGHT, overflowY:'auto'}} >
                            { metricsNames.map((value,index) => <Chip key={index} label={value} onDelete={() => metricsDelete(value)} size="small"/> ) }
                        </Stack>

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