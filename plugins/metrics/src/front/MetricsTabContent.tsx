import React, { useEffect, useRef, useState } from 'react'
import { IMetricsData, EMetricsEventSeverity } from './MetricsData'
import { Alert, Box, Button, Checkbox, Drawer, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, MenuList, Select, Snackbar, Stack, Typography } from '@mui/material'
import { BarChart, Menu as MenuIcon, MoreVert, Settings } from '@mui/icons-material'
import { ChannelAppBar, ChannelNotStarted, IContentProps } from '@kwirthmagnify/kwirth-common-front'
import { MetricsSettingsDialog } from './MetricsSettingsDialog'
import { version as VERSION } from '../../package.json'
import type { MetricDefinition } from '@kwirthmagnify/kwirth-common-front'
import { IMetricsConfig, IMetricViewConfig, METRICSCOLOURS, MetricsConfig } from './MetricsConfig'
import { EMetricsSource, IMetricsAssets, IMetricsInstanceConfig } from '../common/MetricsTypes'
import { isOtlpName, otlpDefinitionOf } from './otlpDefinitions'
import { passesServiceFilter, servicesOf } from './sourceFilter'
import { NO_CONTROLLER, controllersHiddenBy, controllersOf, namespacesOf, passesKubeFilters, podsHiddenBy, podsOf } from './kubeFilter'
import { HiddenValuesSelect } from './HiddenValuesSelect'
import { Chart, ISample } from './Chart'
import { EInstanceConfigObject, EInstanceConfigView, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, IInstanceConfig } from '@kwirthmagnify/kwirth-common'
import { EMetricsConfigMode } from '../common/MetricsTypes'

// The Source selector, as in Log
const ALL_SOURCES = Object.values(EMetricsSource)
const SOURCE_NAMES: Record<EMetricsSource, string> = {
    [EMetricsSource.KUBERNETES]: 'Kubernetes',
    [EMetricsSource.OTLP]: 'OpenTelemetry'
}

const MetricsTabContent: React.FC<IContentProps> = (props:IContentProps) => {
    let metricsConfig:IMetricsConfig = props.channelObject.config
    let metricsData:IMetricsData = props.channelObject.data
    let metricsInstanceConfig:IMetricsInstanceConfig = props.channelObject.instanceConfig
    const [alertRefresh, setAlertRefresh] = useState(false)
    const [refreshTabContent, setRefreshTabContent] = useState(0)
    const metricsBoxRef = useRef<HTMLDivElement | null>(null)
    const [metricsBoxTop, setMetricsBoxTop] = useState(0)
    // the bar's filters, as in Log, local to the tab: the sources ticked, and the values UNticked of the others
    const [sourceFilter, setSourceFilter] = useState<EMetricsSource[]>(ALL_SOURCES)
    const [hiddenNamespaces, setHiddenNamespaces] = useState<string[]>([])
    const [hiddenControllers, setHiddenControllers] = useState<string[]>([])
    const [hiddenPods, setHiddenPods] = useState<string[]>([])
    const [hiddenServices, setHiddenServices] = useState<string[]>([])
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null)
    const [settingsOpen, setSettingsOpen] = useState(false)

    // cAdvisor's from the core's list; an OTLP one from the catalog, or from its name if it has left it (D8)
    const definitionOf = (metric: string): MetricDefinition | undefined =>
        props.channelObject.metricsList?.get(metric) ?? otlpDefinitionOf(metric, metricsData?.otlpCatalog)

    useEffect(() => {
        if (metricsBoxRef.current) setMetricsBoxTop(metricsBoxRef.current.getBoundingClientRect().top)
    })

    const onViewConfigChange = (name:string, mvc: IMetricViewConfig) => {
        metricsConfig.metricsDefault[name] = mvc
    }

    const onSetMetricDefault = (name:string, mvc: IMetricViewConfig) => {
        if (props.channelObject.updateChannelSettings && props.channelObject.channelSettings) {
            if (!props.channelObject.channelSettings.channelConfig) props.channelObject.channelSettings.channelConfig = new MetricsConfig()
            props.channelObject.channelSettings.channelConfig.metricsDefault[name] = mvc
            props.channelObject.updateChannelSettings(props.channelObject.channelSettings)
        }
    }

    const handleClose = (reason:string, dataMetrics:IMetricsData, event:{ severity:EMetricsEventSeverity, text:string }) => {
        dataMetrics.events = dataMetrics.events.filter(e => e.severity!==event.severity && e.text!==event.text)
        setRefreshTabContent(Math.random())
    }

    const formatMetricsError = (dataMetrics:IMetricsData) => {
        if (!dataMetrics.events || dataMetrics.events.length === 0) return <></>

        return <>
            {dataMetrics.events.map((event,index) => { 
                return (
                    <Snackbar open={true} autoHideDuration={3000} onClose={(e, r) => handleClose(r, dataMetrics, event)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
                        <Alert severity={event.severity} action={<Button onClick={() => { dataMetrics.events.splice(index,1); setAlertRefresh(!alertRefresh)} }>Dismiss</Button>} sx={{alignItems:'center'}}>{event.text}</Alert>
                    </Snackbar>
                )
            })}
        </>
    }

    const onChartRemove = (assetNames:string[], metricName:string) => {
        if (!props.channelObject.webSocket) return
        
        let metricsMessage:IInstanceConfig = {
            channel: 'metrics',
            data: {
                mode: EMetricsConfigMode.STREAM,
                aggregate: metricsInstanceConfig.aggregate,
                interval: metricsInstanceConfig.interval,
                metrics: metricsInstanceConfig.metrics.filter(m => m !== metricName)
            },
            objects: EInstanceConfigObject.PODS,
            accessKey: props.channelObject.accessString!,
            scope: '',
            view: EInstanceConfigView.NONE,
            namespace: '',
            group: '',
            pod: '',
            container: '',
            action: EInstanceMessageAction.MODIFY,
            flow: EInstanceMessageFlow.REQUEST,
            type: EInstanceMessageType.DATA,
            instance: props.channelObject.instanceId
        }
        let payload = JSON.stringify( metricsMessage )
        if (props.channelObject.webSocket) {
            props.channelObject.webSocket.send(payload)

            for (let amv of metricsData.assetMetricsValues) {
                for (let assetName of assetNames) {
                    for (let asset of amv.assets) {
                        if (asset.assetName === assetName) {
                            asset.values = asset.values.filter(v => v.metricName !== metricName)
                        }
                    }
                }
            }
            setRefreshTabContent(Math.random())
        }

    }

    const formatMetrics = () => {
        if (!props.channelObject.metricsList || metricsData.assetMetricsValues.length === 0) {
            return <>{formatMetricsError(metricsData)}</>
        }

        let data:Map<string, Map<string, ISample[]>> = new Map()
        for (let assetMetricsValues of metricsData.assetMetricsValues) {
            var ts = new Date(assetMetricsValues.timestamp)
            var timestamp = ts.getHours().toString().padStart(2,'0')+':'+ts.getMinutes().toString().padStart(2,'0')+':'+ts.getSeconds().toString().padStart(2,'0')
            for (var i=0;i<assetMetricsValues.assets.length;i++) {
                if (!passesKubeFilters(assetMetricsValues.assets[i], sourceFilter, hiddenNamespaces, hiddenControllers, hiddenPods)) continue
                if (!passesServiceFilter(assetMetricsValues.assets[i], hiddenServices)) continue
                var assetName=assetMetricsValues.assets[i].assetName
                for (var metrics of assetMetricsValues.assets[i].values) {
                    if (!data.has(assetName)) data.set(assetName, new Map())
                    if (!data.get(assetName)?.has(metrics.metricName)) data.get(assetName)?.set(metrics.metricName,[])
                    data.get(assetName)?.get(metrics.metricName)?.push({timestamp, value:metrics.metricValue})
                }
            }   
        }

        let allCharts = []
        if (metricsConfig.merge) {
            /*
                Not every asset carries every metric: the cluster metrics travel in a series of their own
                ('Cluster'), so the metrics are the union of all the assets', and each chart gets only the
                series that carry its metric.
            */
            let selectedMetrics:string[] = Array.from(new Set(Array.from(data.values()).flatMap(metrics => Array.from(metrics.keys()))))

            for (let metric of selectedMetrics) {
                let metricDefinition = definitionOf(metric)
                if (!metricDefinition) {
                    allCharts.push(<Typography key={metric}> Metrics definition not found for {metric}</Typography>)
                    continue
                }
                let assetNames = Array.from(data.keys()).filter(assetName => data.get(assetName)!.has(metric))
                let series = assetNames.map(assetName => data.get(assetName)!.get(metric)!)
                allCharts.push(
                    <Chart key={metricDefinition.metric} metricDefinition={metricDefinition} names={assetNames} series={series} colour={'#888'} chartType={metricsConfig.chart} stack={metricsConfig.stack} numSeries={series.length} tooltip={true} labels={true} onSetDefault={onSetMetricDefault} onViewConfigChange={onViewConfigChange} viewConfig={metricsConfig.metricsDefault[metricDefinition.metric] as IMetricViewConfig} onRemove={onChartRemove}
                        configurable={metricsConfig.configurable}
                        height={metricsConfig.lineHeight}
                        compact={metricsConfig.compact}
                        legend={metricsConfig.legend}
                    />
                )
            }

            let rows = []
            for (let i = 0; i < allCharts.length; i += metricsConfig.width) {
                rows.push(allCharts.slice(i, i + metricsConfig.width))
            }
            return (<>
                {formatMetricsError(metricsData)}
                {rows.map((row, index) => (
                    <Box key={index} sx={{ display: 'flex', justifyContent: 'space-around' }}>
                        {row}
                    </Box>
                ))}
            </>)
        }
        else {
            let allCharts = Array.from(data.keys()!).map( (asset, index)  =>  {
                return Array.from(data.get(asset)?.keys()!).map (metric => {
                    let metricDefinition = definitionOf(metric)
                    if (metricDefinition) {
                        let series = data.get(asset)?.get(metric)!
                        return <Chart key={metricDefinition.metric}
                            colour={METRICSCOLOURS[index]}
                            labels={true}
                            tooltip={true}
                            names={[asset]}
                            series={[series]}
                            chartType={metricsConfig.chart}
                            stack={metricsConfig.stack}
                            viewConfig={metricsConfig.metricsDefault[metricDefinition.metric] as IMetricViewConfig}
                            numSeries={series.length}
                            metricDefinition={metricDefinition}
                            onRemove={onChartRemove}
                            onSetDefault={onSetMetricDefault}
                            onViewConfigChange={onViewConfigChange}
                            height={metricsConfig.lineHeight}
                            configurable={metricsConfig.configurable}
                            compact={metricsConfig.compact}
                            legend={metricsConfig.legend}
                        />
                    }
                    else {
                        return <Typography key={metric}> Metrics definition not found for {metric}</Typography>
                    }
                })
            })

            // convert allCharts (an array of charts) into a series of rows of charts
            let rows = []
            for (var resultAsset of allCharts) {
                for (let i = 0; i < resultAsset.length; i += metricsConfig.width) {
                    rows.push(resultAsset.slice(i, i + metricsConfig.width))
                }
            }
            return (<>
                {formatMetricsError(metricsData)}
                {rows.map((row, index) => (
                    <Box key={index} sx={{ display: 'flex', justifyContent: 'space-around', mx: 1 }}>
                        {row}
                    </Box>
                ))}
            </>)
        }
    }

    /*
        Not started: the shared not-started screen (icon and name, what starting gives, and a Start button that opens
        the setup first, like the tab menu's Start). It used to draw an empty box, and the tab stayed blank. The box ref
        is the charts': only one of the two is mounted at a time, and its measured top gives the height to centre in.
    */
    if (!metricsData?.started) {
        return (
            <>
            <ChannelAppBar channelObject={props.channelObject} icon={<BarChart />} name='Metrics' />
            <Stack ref={metricsBoxRef} sx={{ alignItems: 'center', justifyContent: 'center', flex: 1, width: '100%', minHeight: `calc(100vh - ${metricsBoxTop}px - 8px)`, px: 4 }}>
                <ChannelNotStarted icon={<BarChart color='primary' />} name='Metrics'
                    hint='Metrics not started. Start the channel to chart the metrics of the objects you selected.' channelObject={props.channelObject} />
            </Stack>
            </>
        )
    }

    // ── Menu: the ⋮ in a tab; in full screen the hamburger on the common bar and a drawer, the versions at its foot ──
    const fullscreen = props.channelObject.isFullscreen === true
    const closeMenu = () => setMenuAnchor(null)
    const menuItems = (
        <MenuItem onClick={() => { closeMenu(); setSettingsOpen(true) }} data-testid='metrics-menu-settings'>
            <ListItemIcon><Settings fontSize='small' /></ListItemIcon>
            <ListItemText>Settings</ListItemText>
        </MenuItem>
    )
    const menuButton = (
        <IconButton size='small' sx={fullscreen ? undefined : { ml: 1 }} onClick={e => setMenuAnchor(menuAnchor ? null : e.currentTarget)} data-testid='metrics-menu'>
            {fullscreen ? <MenuIcon fontSize='small' /> : <MoreVert fontSize='small' />}
        </IconButton>
    )

    /*
        The bar, as in Log (kubeFilter.ts):
        - Source, Kubernetes / OpenTelemetry: enabled when the tab draws both.
        - Namespace → Controller → Pod, in cascade, over the cAdvisor series: as far as the view goes, and disabled with
          Kubernetes unticked or with aggregate (one series adding up several objects).
        - Service over the OTLP sources, in a tab that draws OTLP metrics. No namespace or pod there: OTLP is not
          Kubernetes (D3).
    */
    const wanted = metricsInstanceConfig?.metrics ?? []
    const otlpWanted = wanted.some(isOtlpName)
    const kubernetesWanted = wanted.some(name => !isOtlpName(name))
    const allAssets: IMetricsAssets[] = metricsData.assetMetricsValues.flatMap(amv => amv.assets)
    const view = props.channelObject.view
    const kubernetesShown = kubernetesWanted && sourceFilter.includes(EMetricsSource.KUBERNETES)
    const otlpShown = otlpWanted && sourceFilter.includes(EMetricsSource.OTLP)
    const namespaces = namespacesOf(allAssets)
    const controllers = controllersOf(allAssets, view)
    const pods = podsOf(allAssets, view)
    const services = servicesOf(allAssets)
    const noKube = 'No Kubernetes series to filter'
    const sourceFilters = <>
        <Select<EMetricsSource[]> variant='standard' size='small' multiple displayEmpty disabled={!otlpWanted || !kubernetesWanted}
            value={ALL_SOURCES.filter(s => sourceFilter.includes(s))}
            onChange={(e) => setSourceFilter(e.target.value as EMetricsSource[])}
            renderValue={(sel) => sel.length === ALL_SOURCES.length ? 'All sources' : sel.length === 0 ? 'No source' : sel.map(s => SOURCE_NAMES[s]).join(', ')}
            SelectDisplayProps={{ 'aria-label': 'Source' }} sx={{ width: 130, mr: 1.5 }}>
            {ALL_SOURCES.map(s => (
                <MenuItem key={s} value={s} dense>
                    <Checkbox size='small' checked={sourceFilter.includes(s)} />
                    <ListItemText primary={SOURCE_NAMES[s]} />
                </MenuItem>
            ))}
        </Select>
        <HiddenValuesSelect label='Namespace' plural='namespaces' values={namespaces} hidden={hiddenNamespaces} setHidden={setHiddenNamespaces}
            disabled={!kubernetesShown || namespaces.length === 0} width={120} empty={noKube} />
        <HiddenValuesSelect label='Controller' plural='controllers' values={controllers} hidden={hiddenControllers} setHidden={setHiddenControllers}
            disabled={!kubernetesShown || controllers.length === 0} width={120} labelOf={c => c === NO_CONTROLLER ? '(no controller)' : c} empty={noKube}
            disabledValues={controllersHiddenBy(allAssets, hiddenNamespaces)} />
        <HiddenValuesSelect label='Pod' plural='pods' values={pods} hidden={hiddenPods} setHidden={setHiddenPods}
            disabled={!kubernetesShown || pods.length === 0} width={120} empty={noKube}
            disabledValues={podsHiddenBy(allAssets, hiddenNamespaces, hiddenControllers)} />
        {otlpWanted &&
            <HiddenValuesSelect label='Service' plural='services' values={services} hidden={hiddenServices} setHidden={setHiddenServices}
                disabled={!otlpShown || services.length === 0} width={130} empty='No OpenTelemetry metrics yet' />}
    </>

    return (
        <>
            {/* In full screen the core hides its tab bar: the common bar says what this is and where, with the hamburger (nothing otherwise). */}
            <ChannelAppBar channelObject={props.channelObject} icon={<BarChart />} name='Metrics' menu={menuButton} />
            {fullscreen
                ? (
                    <Drawer anchor='left' open={Boolean(menuAnchor)} onClose={closeMenu} sx={{ '& .MuiDrawer-paper': { mt: '64px', height: 'calc(100% - 64px)', width: 260 } }} data-testid='metrics-drawer'>
                        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                            <MenuList sx={{ flex: 1 }}>{menuItems}</MenuList>
                            <Typography variant='caption' sx={{ px: 1, pb: 0.5, color: 'text.disabled', fontSize: 10, fontWeight: 100 }} data-testid='metrics-drawer-versions'>
                                {`Metrics v${VERSION}`}{props.channelObject.kwirthVersion ? ` · Kwirth v${props.channelObject.kwirthVersion}` : ''}
                            </Typography>
                        </Box>
                    </Drawer>
                )
                : <Menu anchorEl={menuAnchor} open={Boolean(menuAnchor)} onClose={closeMenu}>{menuItems}</Menu>}
            {settingsOpen && <MetricsSettingsDialog exportInfo={metricsData.exportInfo} clusterUrl={props.channelObject.clusterUrl} onClose={() => setSettingsOpen(false)} />}
            {/* the bar: the filters and, in a tab, the ⋮ right of everything; a line under it, from side to side, separates it
                from the charts */}
            <Stack direction='row' sx={{ alignItems: 'center', justifyContent: 'flex-end', px: 2, pt: 1, pb: 1, flexShrink: 0, borderBottom: 1, borderColor: 'divider' }}>
                {sourceFilters}
                {fullscreen ? null : menuButton}
            </Stack>
            <Box ref={metricsBoxRef} sx={{ display:'flex', flexDirection:'column', overflowY:'auto', overflowX:'hidden', width:'100%', flexGrow:1, height: `calc(100vh - ${metricsBoxTop}px)`}} data-refresh={refreshTabContent}>
                {formatMetrics()}
            </Box>
        </>
    )

}
export { MetricsTabContent }