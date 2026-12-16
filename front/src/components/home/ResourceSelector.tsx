import React, { useState } from 'react'
import { Box, Button, Checkbox, FormControl, InputLabel, ListSubheader, MenuItem, Select, SelectChangeEvent, Stack, SxProps, TextField, Tooltip, Typography } from '@mui/material'
import { clusterColor } from '../../tools/clusterColor'
import { Cluster } from '../../model/Cluster'
import { MsgBoxOkError } from '../../tools/MsgBox'

import { addGetAuthorization } from '../../tools/AuthorizationManagement'
import { BackChannelData, EChannelMode, EClusterType, EInstanceConfigView, EInstanceMessageChannel } from '@kwirthmagnify/kwirth-common'
import { ITabObject } from '../../model/ITabObject'
import { getIconFromKind, getChannelIconSafe, IResourceSelected } from '@kwirthmagnify/kwirth-common-front'
import { TChannelConstructor } from '../../channels/IChannel'
import { resolveRemoteChannelHost } from '../../tools/ChannelResolution'
import { clusterBaseUrl, clusterRouters } from '../../tools/ClusterRouting'
import { loginStatusOf, needsLogin } from '../../tools/ClusterLogin'
import { ClusterLoginDialog, EClusterLoginReason } from './ClusterLoginDialog'

// Remote channel indicator in the dropdown: an 'R' in a circle. Green = operational (its in-cluster
// Kwirth is connected and can be delegated to); grey = not operational (no host connected, the ADD will
// merely warn).
const RemoteBadge: React.FC<{ operative: boolean }> = ({ operative }) => (
    <Tooltip title={operative
        ? 'Remote channel — hosted by this cluster\'s in-cluster Kwirth (connected)'
        : 'Remote channel — its in-cluster Kwirth is not connected; connect it to use this channel'}>
        <Box component='span' sx={{ ml: 0.75, width: 16, height: 16, borderRadius: '50%',
            bgcolor: operative ? 'success.main' : 'grey.500', color: '#fff',
            fontSize: 10, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>R</Box>
    </Tooltip>
)

/*
    An autonomous channel: it needs nothing from the cluster, so the only view it can be started in is
    'none'. It is recognized by having BOTH invocation flags false — without 'cluster' it cannot be
    called once with '*all', and without 'resourced' it cannot be called per resource, so that
    combination had no way of starting at all until the 'none' view existed.
*/
const isAutonomous = (channel: BackChannelData | undefined): boolean =>
    channel !== undefined && !channel.cluster && !channel.resourced

/*
    Which channels make sense with the chosen view:

      cluster                              -> those supporting cluster-wide invocation, PLUS the
                                              autonomous ones: if a channel needs nothing from the
                                              cluster, the view being cluster-wide does not bother it
      none                                 -> only the autonomous ones
      namespace/controller/pod/container   -> only those supporting PER-RESOURCE invocation

    Filtering used to happen only on 'cluster' and on 'none', so with any resource view ALL the channels
    were offered, including one that does not know how to start per resource. And 'addable()' did not
    stop it either: it only looks at whether there are resources selected, not whether the channel
    admits them.
*/
/*
    Can this channel live on THIS cluster? A different question from the one above: `cluster`/`resourced`
    say HOW a channel is invoked (cluster-wide, per resource, not at all), while `sources` says WHAT it
    needs behind it. They are orthogonal, and Excubitor is the case that proves it -- invoked cluster-wide
    and needing no Kubernetes at all, because its data comes from the cloud connectors.

    Until now nobody crossed the two, so a Kwirth outside Kubernetes offered channels that could only paint
    an empty screen, and offered Excubitor by luck rather than by decision.

    Permissive when the channel declares nothing: the field went years without a reader, and breaking
    third-party extensions over an internal tidy-up does not pay.
*/
const channelFitsCluster = (channel: BackChannelData, clusterType?: string): boolean =>
    !channel.sources || channel.sources.length === 0 || !clusterType || channel.sources.includes(clusterType)

/** What the channel is missing here, for the item that cannot be picked. Names what it NEEDS, not that it
 *  is "incompatible": the second says nothing the user can act on. */
const channelNeeds = (channel: BackChannelData): string =>
    `needs ${channel.sources.filter(s => s !== EClusterType.NONE).join(' or ')}`

const channelFitsView = (channel: BackChannelData, view: EInstanceConfigView | ''): boolean => {
    switch (view) {
        case '':
            return true
        case EInstanceConfigView.CLUSTER:
            return channel.cluster || isAutonomous(channel)
        case EInstanceConfigView.NONE:
            return isAutonomous(channel)
        default:
            return channel.resourced
    }
}

interface IResourceSelectorProps {
    onAdd: (resource:IResourceSelected, tab?:ITabObject) => void
    onChangeCluster: (clusterName:string) => void
    resourceSelected: IResourceSelected|undefined
    clusters: Cluster[]
    backChannels: BackChannelData[]
    tabs: ITabObject[]
    sx: SxProps
    frontChannels?: Map<string, TChannelConstructor>
    enabledChannels?: string[]
    /** Why a channel cannot be opened on this cluster, when the reason is not its resources; undefined = it can. */
    channelBlockedReason?: (channelId: string, cluster: Cluster) => string | undefined
    onOpenClusters?: () => void     // the cluster list was opened: its entries are checked again
    /** A LOGIN cluster was just signed in to (its entry holds the new key): keep it and read the cluster. */
    onClusterSignedIn?: (cluster: Cluster) => Promise<void>
}

/*
    How this Kwirth reaches a cluster of the list, written beside it: 'direct', or 'via <router>' — and if that
    router is not installed or not started here, it says so. A grey entry adds that it does not answer now.
    Inline and not in a tooltip, for the same reason as the channels' reasons: a disabled MenuItem gets no
    pointer events. aria-hidden, so the option's accessible name stays the cluster's name.
*/
const clusterReach = (cluster: Cluster): string => {
    // a LOGIN entry says its session too ('as operador', 'login required'); one that needs signing in is not
    // "not answering": nobody has asked it anything yet
    const session = loginStatusOf(cluster)
    const answer = session ? ` · ${session}` : cluster.enabled ? '' : ' · not answering'
    if (!cluster.route) return `direct${answer}`
    const router = cluster.route.resolver
    const installed = clusterRouters().some(r => r.id === router)
    return installed ? `via ${router}${answer}` : `via ${router} · router not installed or not started`
}

interface IController {
    // these names match with the ones returned in the "/config/groups" fetch.
    type:string,  // 'deployment','replicaset','replicationcontroller','daemonset','statefulset','job'
    name:string
}

const ResourceSelector: React.FC<IResourceSelectorProps> = (props:IResourceSelectorProps) => {
    const [cluster, setCluster] = useState<Cluster>(new Cluster())
    const [view, setView] = useState<EInstanceConfigView | ''>('')
    const [allNamespaces, setAllNamespaces] = useState<string[]>([])
    const [namespaces, setNamespaces] = useState<string[]>([])
    const [allControllers, setAllControllers] = useState<string[]>([])
    const [controllers, setControllers] = useState<string[]>([])
    const [allPods, setAllPods] = useState<string[]>([])
    const [pods, setPods] = useState<string[]>([])
    const [allContainers, setAllContainers] = useState<string[]>([])
    const [containers, setContainers] = useState<string[]>([])
    const [channel, setChannel] = useState(props.backChannels.length>0? props.backChannels[0].id : '')
    const [msgBox, setMsgBox] = useState(<></>)
    const [podsByController, setPodsByController] = useState<Map<string, string[]>>(new Map())
    const [podNamespaces, setPodNamespaces] = useState<Map<string, string>>(new Map())
    const [nsFilter, setNsFilter] = useState('')
    const [ctrlFilter, setCtrlFilter] = useState('')
    const [podFilter, setPodFilter] = useState('')
    const [containerFilter, setContainerFilter] = useState('')
    // A LOGIN cluster chosen without a valid session: the sign-in dialog is open for it
    const [pendingLogin, setPendingLogin] = useState<{ cluster: Cluster, reason: EClusterLoginReason } | undefined>()

    // Views that select no resources: with them the namespace/controller/pod/container dropdowns draw
    // nothing to choose from.
    const noResourceView = view === EInstanceConfigView.CLUSTER || view === EInstanceConfigView.NONE
    // A Kwirth outside Kubernetes has no namespaces, controllers, pods or containers. Offering those views
    // only leads to four dropdowns that will never have anything in them.
    const clusterHasResources = cluster?.kwirthData?.clusterType !== EClusterType.NONE
    // The SELECTED cluster decides, not the installation: add a Kubernetes cluster to the list, select it,
    // and every channel is offered again -- it is that cluster that has something to serve.
    const selectedClusterType = cluster?.kwirthData?.clusterType

    /*
        Why a cluster answered with an error, for the user: the status and, when the body says it, its reason
        ({ error }). A routed cluster's router answers like this when it cannot carry the request (the target is
        not reachable now, the session lacks a scope…), and the reason is what tells the user what to do.
    */
    const errorOf = async (response: Response): Promise<string> => {
        let reason = ''
        try {
            const body: unknown = await response.json()
            if (body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string') reason = `: ${(body as { error: string }).error}`
        }
        catch { /* not JSON: the status is all there is */ }
        return `Error accessing cluster: ${response.status}${reason}`
    }

    const loadAllNamespaces = async (cluster:Cluster) => {
        /*
            Same reasoning as the 'none' view below, but for the whole installation: on a Kwirth outside
            Kubernetes there are no namespaces to list, so this request can only fail — and failing here
            pops an error MsgBox at somebody who did nothing wrong. The guard is in the function because
            three different paths reach it (the view change, the restore and the first render).
        */
        if (cluster?.kwirthData?.clusterType === EClusterType.NONE) { setAllNamespaces([]); return }
        if (cluster?.url) {
            try {
                let response = await fetch(`${clusterBaseUrl(cluster)}/config/namespace`, addGetAuthorization(cluster.accessString))
                if (response.status!==200) {
                    setMsgBox(MsgBoxOkError('Resource Selector', await errorOf(response), setMsgBox))
                }
                else {
                    let data = await response.json()
                    setAllNamespaces(data)
                }
            }
            catch {
                setMsgBox(MsgBoxOkError('Resource Selector', `Cannot reach cluster: ${cluster.url}`, setMsgBox))
            }
        }
    }

    const loadAllControllers = async (cluster:Cluster,namespace:string) => {
        const [groupsResponse, podsResponse] = await Promise.all([
            fetch(`${clusterBaseUrl(cluster!)}/config/${namespace}/groups`, addGetAuthorization(cluster!.accessString)),
            fetch(`${clusterBaseUrl(cluster!)}/config/${namespace}/groups/pods`, addGetAuthorization(cluster!.accessString))
        ])
        // an error answer is not a list: it is said, and nothing is loaded (it used to crash the page on .filter)
        const failed = !groupsResponse.ok ? groupsResponse : !podsResponse.ok ? podsResponse : undefined
        if (failed) {
            setMsgBox(MsgBoxOkError('Resource Selector', await errorOf(failed), setMsgBox))
            return
        }
        const data = await groupsResponse.json() as IController[]
        const podMap = await podsResponse.json() as Record<string, string[]>
        if (!Array.isArray(data) || !podMap || typeof podMap !== 'object') return
        // ReplicaSets with no pods are absent from podMap, so they get dropped from the list
        const filtered = data.filter(d => d.type !== 'ReplicaSet' || podMap[d.type+'+'+d.name])
        setAllControllers((prev) => {
            const next = [...prev, ...filtered.map(d => d.type+'+'+d.name)]
            return next.filter((v, i) => next.indexOf(v) === i)
        })
        setPodsByController(prev => {
            const next = new Map(prev)
            for (const [key, pods] of Object.entries(podMap)) {
                next.set(key, [...new Set([...(next.get(key) ?? []), ...pods])])
            }
            return next
        })
        setPodNamespaces(prev => {
            const next = new Map(prev)
            for (const pods of Object.values(podMap)) {
                for (const pod of pods) next.set(pod, namespace)
            }
            return next
        })
        setControllers([])
    }

    const loadAllPods = async (namespaces:string[], controllers:string[]) => {
        const pods = controllers.flatMap(group => podsByController.get(group) ?? [])
        setAllPods((prev) => [...new Set([...prev, ...pods])])
    }

    const loadAllContainers = async (cluster: Cluster, namespace:string, pod:string) => {
        let response = await fetch(`${clusterBaseUrl(cluster)}/config/${namespace}/${pod}/containers`, addGetAuthorization(cluster.accessString))
        if (!response.ok) {
            setMsgBox(MsgBoxOkError('Resource Selector', await errorOf(response), setMsgBox))
            return
        }
        let data = await response.json()
        if (!Array.isArray(data)) return
        setAllContainers((prev) => [...new Set([...prev, ...(data as string[]).map(c => pod+'+'+c)])])
    }

    /*
        A LOGIN entry with no session, or whose session expired, is not selected straight away: the sign-in dialog
        opens first (plans/completed/cluster-login), and only once signed in is the cluster selected. Cancelling leaves the
        selection as it was.
    */
    const onChangeCluster = (event: SelectChangeEvent) => {
        const value = event.target.value
        const target = props.clusters?.find(c => c.name === value)
        // one that needs signing in is handled by its option's click (openLoginIfNeeded): not selected yet
        if (target && needsLogin(target)) return
        selectCluster(value)
    }

    /*
        The sign-in opens from the option's CLICK, not from the Select's change: MUI does not report a change when
        the option chosen is the one already selected, and that is exactly the case of the cluster in use whose
        session has just expired — choosing it again did nothing.
    */
    const openLoginIfNeeded = (target: Cluster) => {
        if (!needsLogin(target)) return
        setPendingLogin({ cluster: target, reason: target.accessString ? EClusterLoginReason.EXPIRED : EClusterLoginReason.NO_SESSION })
    }

    const onSignedIn = async (signedIn: Cluster) => {
        setPendingLogin(undefined)
        // the owner keeps the key (it saves the cluster list) and reads the cluster with it
        await props.onClusterSignedIn?.(signedIn)
        selectCluster(signedIn.name)
    }

    const selectCluster = (value: string) => {
        let cluster = props.clusters?.find(c => c.name===value)!
        setCluster(cluster)
        // a channel that chooses no resources keeps its view: choosing it again is not a change, so nothing would give it back
        setView(isAutonomous(props.backChannels.find(c => c.id === channel)) ? EInstanceConfigView.NONE : '')
        setAllNamespaces([])
        setNamespaces([])
        setAllControllers([])
        setPodsByController(new Map())
        setPodNamespaces(new Map())
        setControllers([])
        setPods([])
        setAllContainers([])
        setContainers([])
        if (props.onChangeCluster !== undefined) props.onChangeCluster(value)
    }

    const onChangeView = (event: SelectChangeEvent) => {
        const view = event.target.value as EInstanceConfigView
        setView(view)

        /*
            The 'none' view belongs to channels that do not need the cluster, so nothing is queried
            here: the other branches call loadAllNamespaces(), and besides being a useless request that
            would pop an error MsgBox at anybody without permission to list namespaces.
        */
        if (view === EInstanceConfigView.NONE) {
            setNamespaces([])
            setAllControllers([])
            setPodsByController(new Map())
            setPodNamespaces(new Map())
            setControllers([])
            setPods([])
            setAllContainers([])
            setContainers([])
            // A non-self-contained channel cannot start with this view: it is deselected rather than
            // leaving the user with an ADD the back end would reject without explaining much.
            if (!isAutonomous(props.backChannels.find(c => c.id === channel))) setChannel('')
            return
        }

        setNamespaces([])
        setAllControllers([])
        setPodsByController(new Map())
        setPodNamespaces(new Map())
        setControllers([])
        setPods([])
        setAllContainers([])
        setContainers([])
        loadAllNamespaces(props.clusters?.find(c => c.name===cluster.name)!)
        setChannel('')
    }

    const onChangeNamespaces = (event: SelectChangeEvent<typeof namespaces>) => {
        let nss  = event.target.value as string[]
        setNamespaces(nss)
        setAllControllers([...( view===EInstanceConfigView.POD || view===EInstanceConfigView.CONTAINER? ['Pod+No controller']:[])])
        setPodsByController(new Map())
        setPodNamespaces(new Map())
        setControllers([])
        setPods([])
        setAllContainers([])
        setContainers([])
        if (view!==EInstanceConfigView.NAMESPACE) nss.map (ns => loadAllControllers(cluster, ns))
    }

    const onChangeController = (event: SelectChangeEvent<typeof controllers>) => {
        let controllers  = event.target.value as string[]
        setControllers(controllers)
        setAllPods([])
        setPods([])
        setAllContainers([])
        setContainers([])
        if (view!==EInstanceConfigView.GROUP) loadAllPods(namespaces,controllers)
    }

    const onChangePod= (event: SelectChangeEvent<typeof pods>) => {
        let pods  = event.target.value as string[]
        setPods(pods)
        setAllContainers([])
        setContainers([])
        if (view === EInstanceConfigView.CONTAINER) pods.forEach(pod => loadAllContainers(cluster, podNamespaces.get(pod) ?? namespaces[0], pod))
    }

    const onChangeContainer = (event: SelectChangeEvent<typeof containers>) => {
        let cs  = event.target.value as string[]
        setContainers(cs)
    }

    const onChangeChannel = (event: SelectChangeEvent) => {
        const channelId = event.target.value as EInstanceMessageChannel
        setChannel(channelId)

        // A self-contained channel does not start with a resource view, so it is given 'none' and not
        // asked to guess. If it was already on 'cluster' that is respected: it fits there too.
        const elegido = props.backChannels.find(c => c.id === channelId)
        if (isAutonomous(elegido) && view !== EInstanceConfigView.CLUSTER) setView(EInstanceConfigView.NONE)
    }

    const onAdd = () => {
        // ADD is disabled without a view (addable); this keeps the selection's view an EInstanceConfigView.
        if (view === '') return
        let tabName = ''
        if (view===EInstanceConfigView.NONE)
            tabName = channel.toUpperCase()
        else if (view===EInstanceConfigView.CLUSTER)
            tabName = 'CLUSTER'
        if (view===EInstanceConfigView.NAMESPACE)
            tabName=namespaces.join('+')
        else if (view===EInstanceConfigView.GROUP)
            tabName=namespaces.join('+')+'-'+controllers.join('+')
        else if (view===EInstanceConfigView.POD)
            tabName=namespaces.join('+')+'-'+pods.join('+')
        else if (view===EInstanceConfigView.CONTAINER)
            tabName=namespaces.join('+')+'-'+pods.join('+')+'-'+containers.join(',')

        let index = -1
        while (props.tabs.find (t => t.name === tabName + index.toString())) index -= 1
        tabName = tabName+index.toString()
        
        let selection:IResourceSelected = {
            channelId: channel,
            clusterName: cluster?.name,
            view,
            namespaces,
            controllers: controllers,
            pods,
            containers,
            name: tabName
        }
        props.onAdd(selection)
    }

    const addable = () => {
        if (cluster === undefined) return false
        if (channel === EInstanceMessageChannel.NONE || channel ==='') return false
        if (!props.backChannels.some(c => c.id === channel)) return false       // kept from another cluster, and this one does not have it
        if (props.channelBlockedReason?.(channel, cluster) !== undefined) return false
        if (view===EInstanceConfigView.NONE) return true
        if (view===EInstanceConfigView.CLUSTER) return true
        if (view==='') return false
        if (namespaces.length === 0) return false
        if (view===EInstanceConfigView.NAMESPACE) return true
        if (controllers.length === 0) return false
        if (view===EInstanceConfigView.GROUP) return true
        if (pods.length === 0) return false
        if (view===EInstanceConfigView.POD) return true
        if (containers.length === 0) return false
        return true
    }

    const getIcon = (cluster:Cluster, size:number)  => {
        if (!cluster.kwirthData || !cluster.kwirthData.clusterType) return getIconFromKind('IconK8sUnknown', size)

        switch (cluster.kwirthData.clusterType) {
            case EClusterType.KUBERNETES:
                if (cluster.kwirthData.inCluster) return getIconFromKind('IconK8s', size)
                if (cluster.name === 'inElectron') return getIconFromKind('IconK8sElectron', size)
                return getIconFromKind('', size)
            case EClusterType.NONE:
                // A Kwirth that observes no infrastructure: no pods, no containers. The neutral icon is
                // deliberate, because the other two would say there is something behind it that is not there.
                return getIconFromKind('', size)
        }
    }

    const updateResource = async () => {
        if (!props.resourceSelected) return
        let c = props.clusters.find(c => c.name === props.resourceSelected!.clusterName)
        if (!c) return

        props.onChangeCluster(c.name)
        setCluster(c)
        setChannel(props.resourceSelected!.channelId)
        let v = props.resourceSelected!.view as EInstanceConfigView
        setView(v)

        // Restoring a self-contained channel's tab must not query the cluster: there are no resources to
        // repopulate, and the request would fail for anyone without permission to list namespaces.
        if (v === EInstanceConfigView.NONE) return
        // Nor when the installation has no cluster at all: the tab being restored cannot have resources.
        if (c?.kwirthData?.clusterType === EClusterType.NONE) return

        let alln=await (await fetch(`${clusterBaseUrl(c)}/config/namespace`, addGetAuthorization(c.accessString))).json()
        setAllNamespaces(alln)
        setNamespaces(props.resourceSelected!.namespaces)

        if (v===EInstanceConfigView.GROUP || v===EInstanceConfigView.POD || v===EInstanceConfigView.CONTAINER) {
            let allg: string[] = []
            const podMap = new Map<string, string[]>()
            const podNsMap = new Map<string, string>()
            for (let namespace of props.resourceSelected!.namespaces) {
                const [gs, pm] = await Promise.all([
                    (await fetch(`${clusterBaseUrl(c)}/config/${namespace}/groups`, addGetAuthorization(c.accessString))).json(),
                    (await fetch(`${clusterBaseUrl(c)}/config/${namespace}/groups/pods`, addGetAuthorization(c.accessString))).json() as Promise<Record<string, string[]>>
                ])
                for (const [key, pods] of Object.entries(pm)) {
                    podMap.set(key, [...new Set([...(podMap.get(key) ?? []), ...pods])])
                    for (const pod of pods) podNsMap.set(pod, namespace)
                }
                for (const g of gs as { type: string; name: string }[]) {
                    const key = g.type+'+'+g.name
                    if (g.type === 'ReplicaSet' && !pm[key]) continue
                    if (!allg.includes(key)) allg.push(key)
                }
            }
            setAllControllers(allg)
            setPodsByController(podMap)
            setPodNamespaces(podNsMap)
            setControllers(props.resourceSelected!.controllers)
            if (v===EInstanceConfigView.POD || v===EInstanceConfigView.CONTAINER) {
                const allp = [...new Set(props.resourceSelected!.controllers.flatMap(ctrl => podMap.get(ctrl) ?? []))]
                setAllPods(allp)
                setPods(props.resourceSelected!.pods)

                if (v===EInstanceConfigView.CONTAINER) {
                    let allc:string[]=[]
                    for (let pod of props.resourceSelected!.pods) {
                        let ns = podNsMap.get(pod) ?? props.resourceSelected!.namespaces[0]
                        let cs = await (await fetch(`${clusterBaseUrl(c)}/config/${ns}/${pod}/containers`, addGetAuthorization(c.accessString))).json()
                        console.log(cs)
                        allc.push(...cs.map ((c: string) => pod+'+'+c))
                    }
                    console.log('allc', allc)
                    setAllContainers([...new Set(allc)])
                    setContainers(props.resourceSelected!.containers)
                }
            }
        }
    }
    
    if (props.resourceSelected && props.resourceSelected.channelId!=='') {
        updateResource()
        props.resourceSelected!.channelId=''
    }

    return (
        <>
            <Stack
                direction='row'
                spacing={1}
                sx={{
                    alignItems: 'baseline',
                    ...props.sx
                }}>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }}>
                    <InputLabel>Cluster</InputLabel>
                    <Select value={cluster?.name} onChange={onChangeCluster} onOpen={() => props.onOpenClusters?.()}
                        renderValue={(name) => {
                            // the field shows the cluster, not how it is reached: that is for the open list
                            const selected = props.clusters?.find(c => c.name === name)
                            if (!selected) return name
                            // The row of selectors aligns on the baseline, and a flex box takes its baseline from its
                            // first item: with the icon first that was the bottom of the svg, so this control sank below
                            // its neighbours. The icon and the dot are centred on their own and stay out of the baseline,
                            // which is then the name's, like the text of the other selectors.
                            return (
                                <Stack direction='row' spacing={1} sx={{ alignItems: 'baseline' }}>
                                    <span style={{ lineHeight: 0, alignSelf: 'center' }}>{getIcon(selected, 20)}</span>
                                    <span>{selected.name}</span>
                                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: clusterColor(selected.name).dot, flexShrink: 0, alignSelf: 'center' }} />
                                </Stack>
                            )
                        }}>
                    { props.clusters?.map( (cluster) => {
                        return (
                            // one that needs signing in can be chosen: choosing it is what opens the sign-in
                            <MenuItem key={cluster.name} value={cluster.name} disabled={!cluster.enabled && !needsLogin(cluster)} onClick={() => openLoginIfNeeded(cluster)}>
                                <Stack direction='row' spacing={1} sx={{
                                    alignItems: 'center'
                                }}>
                                    <span style={{ lineHeight: 0 }}>{getIcon(cluster, 20)}</span>
                                    <span>{cluster.name}</span>
                                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: clusterColor(cluster.name).dot, flexShrink: 0 }} />
                                    <Typography variant='caption' aria-hidden='true' sx={{ color: 'text.secondary' }}>{clusterReach(cluster)}</Typography>
                                </Stack>
                            </MenuItem>
                        );
                    })}
                    </Select>
                </FormControl>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }} disabled={cluster.name===''}>
                    <InputLabel>View</InputLabel>
                    <Select value={view} onChange={onChangeView} >
                        <MenuItem key={EInstanceConfigView.NONE} value={EInstanceConfigView.NONE}>none</MenuItem>
                        <MenuItem key={EInstanceConfigView.CLUSTER} value={EInstanceConfigView.CLUSTER}>cluster</MenuItem>
                        {clusterHasResources && <MenuItem key={EInstanceConfigView.NAMESPACE} value={EInstanceConfigView.NAMESPACE}>namespace</MenuItem>}
                        {clusterHasResources && <MenuItem key={EInstanceConfigView.GROUP} value={EInstanceConfigView.GROUP}>controller</MenuItem>}
                        {clusterHasResources && <MenuItem key={EInstanceConfigView.POD} value={EInstanceConfigView.POD}>pod</MenuItem>}
                        {clusterHasResources && <MenuItem key={EInstanceConfigView.CONTAINER} value={EInstanceConfigView.CONTAINER}>container</MenuItem>}
                    </Select>
                </FormControl>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }} disabled={view==='' || noResourceView}>
                    <InputLabel>Namespace</InputLabel>
                    { /* autoFocus:false en el menu NO es cosmetico: MenuList clona el item ACTIVO con
                         autoFocus y lo recalcula en cada render, asi que al teclear cambiaba la lista
                         filtrada, otro MenuItem montaba con foco y se lo robaba al campo de filtro a cada
                         letra. Apagarlo en el menu tambien apaga autoFocusItem (Menu lo deriva de el), y el
                         foco inicial lo pone el propio TextField. */ }
                    <Select onChange={onChangeNamespaces} multiple value={namespaces} renderValue={(selected) => selected.join(', ')} onClose={() => setNsFilter('')} MenuProps={{ autoFocus: false }}>
                        <ListSubheader sx={{ p: 0 }}>
                            <TextField autoFocus size='small' fullWidth placeholder='Filter...' value={nsFilter} onChange={e => setNsFilter(e.target.value)} onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }} sx={{ px: 1, pt: 0.5 }} />
                        </ListSubheader>
                    { allNamespaces && allNamespaces.filter(ns => ns.toLowerCase().includes(nsFilter.toLowerCase())).map( (namespace:string) => {
                        return (
                            <MenuItem key={namespace} value={namespace}>
                                <Checkbox checked={namespaces.includes(namespace)} />
                                <Typography>{namespace}</Typography>
                            </MenuItem>
                        )
                    })}
                    </Select>
                </FormControl>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }} disabled={namespaces.length===0 || view===EInstanceConfigView.NAMESPACE || noResourceView}>
                    <InputLabel>Controller</InputLabel>
                    <Select onChange={onChangeController} value={controllers} multiple renderValue={(selected) => selected.map(v => v.split('+')[1]).join(', ')} onClose={() => setCtrlFilter('')} MenuProps={{ autoFocus: false }}>
                        <ListSubheader sx={{ p: 0 }}>
                            <TextField autoFocus size='small' fullWidth placeholder='Filter...' value={ctrlFilter} onChange={e => setCtrlFilter(e.target.value)} onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }} sx={{ px: 1, pt: 0.5 }} />
                        </ListSubheader>
                    { allControllers && allControllers.filter(v => v.split('+')[1].toLowerCase().includes(ctrlFilter.toLowerCase())).map( (value) =>
                        <MenuItem key={value} value={value} sx={{alignContent:'baseline'}}>
                            <Stack direction={'row'} sx={{
                                alignItems: 'center'
                            }}>
                                <Checkbox checked={controllers.includes (value)} />
                                <Stack direction={'row'} sx={{
                                    alignItems: 'baseline'
                                }}>
                                    {value.startsWith('ReplicaSet')? getIconFromKind('ReplicaSet', 24): value.startsWith('DaemonSet')? getIconFromKind('DaemonSet', 24): value.startsWith('Deployment')? getIconFromKind('Deployment', 24):value.startsWith('StatefulSet')? getIconFromKind('StatefulSet', 24):value.startsWith('ReplicationController')?getIconFromKind('ReplicationController', 24):value.startsWith('ReplicationController')?getIconFromKind('Job', 24):getIconFromKind('', 24)}
                                    <Typography>&nbsp;{value.split('+')[1]}</Typography>
                                </Stack>
                            </Stack>
                        </MenuItem>
                    )}
                    </Select>
                </FormControl>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }} disabled={controllers.length === 0 || view===EInstanceConfigView.NAMESPACE || view===EInstanceConfigView.GROUP}>
                    <InputLabel >Pod</InputLabel>
                    <Select value={pods} onChange={onChangePod} multiple renderValue={(selected) => selected.join(', ')} onClose={() => setPodFilter('')} MenuProps={{ autoFocus: false }}>
                        <ListSubheader sx={{ p: 0 }}>
                            <TextField autoFocus size='small' fullWidth placeholder='Filter...' value={podFilter} onChange={e => setPodFilter(e.target.value)} onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }} sx={{ px: 1, pt: 0.5 }} />
                        </ListSubheader>
                    { allPods && allPods.filter(v => v.toLowerCase().includes(podFilter.toLowerCase())).map( (value:string) =>
                        <MenuItem key={value} value={value} sx={{alignContent:'center'}}>
                            <Checkbox checked={pods.includes (value)} />{value}
                        </MenuItem>
                    )}
                    </Select>
                </FormControl>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }} disabled={pods.length === 0 || view===EInstanceConfigView.NAMESPACE || view===EInstanceConfigView.GROUP || view===EInstanceConfigView.POD}>
                    <InputLabel >Container</InputLabel>
                    <Select value={containers} onChange={onChangeContainer} multiple renderValue={(selected) => selected.join(', ')} onClose={() => setContainerFilter('')} MenuProps={{ autoFocus: false }}>
                        <ListSubheader sx={{ p: 0 }}>
                            <TextField autoFocus size='small' fullWidth placeholder='Filter...' value={containerFilter} onChange={e => setContainerFilter(e.target.value)} onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }} sx={{ px: 1, pt: 0.5 }} />
                        </ListSubheader>
                    { allContainers && allContainers.filter(v => v.split('+')[1].toLowerCase().includes(containerFilter.toLowerCase())).map( (value:string) =>
                        <MenuItem key={value} value={value} sx={{alignContent:'center'}}>
                            <Checkbox checked={containers.includes(value)} />
                            <Stack direction={'column'}>
                                {value.split('+')[1]}
                                <Typography color={'darkgray'} sx={{
                                    fontSize: 12
                                }}>{value.split('+')[0]}</Typography>
                            </Stack>
                        </MenuItem>
                    )}
                    </Select>
                </FormControl>

                <FormControl variant='standard' sx={{ m: 1, minWidth: 100, width:'14%' }} disabled={cluster.name === ''}>
                    <InputLabel>Channel</InputLabel>
                    <Select
                        value={props.backChannels.length>0?channel:''}
                        onChange={onChangeChannel}
                        renderValue={(v) => {
                            if (!v) return undefined
                            const cls = props.frontChannels?.get(v as string)
                            const icon = cls ? React.cloneElement(getChannelIconSafe(cls), { sx: { fontSize: 14, verticalAlign: 'middle', mr: 0.5 } }) : null
                            const cd = props.backChannels.find(x => x.id === v)
                            return <>{icon}<span>{v as string}</span>{cd?.mode === EChannelMode.REMOTE && <RemoteBadge operative={!!resolveRemoteChannelHost(cd.id, cluster.clusterInfo?.id ?? '', props.clusters)} />}</>
                        }}
                    >
                        { props.backChannels.filter(c => !props.enabledChannels?.length || props.enabledChannels.includes(c.id)).map(c => {
                            const cls = props.frontChannels?.get(c.id)
                            const icon = cls ? React.cloneElement(getChannelIconSafe(cls), { sx: { fontSize: 18, mr: 0.5 } }) : null
                            /*
                                It is DISABLED, never hidden. A channel the user installed and cannot find is a
                                mystery; one that is greyed out with its reason beside it is an answer.
                                The reason is written inline rather than in a tooltip because MUI disables
                                pointer events on a disabled MenuItem, so a tooltip would never fire -- and a
                                reason you have to hover for is half a reason anyway.
                            */
                            const unfitCluster = !channelFitsCluster(c, selectedClusterType)
                            const blocked = props.channelBlockedReason?.(c.id, cluster)
                            return (
                                <MenuItem key={c.id} value={c.id} disabled={!channelFitsView(c, view) || unfitCluster || blocked !== undefined}>
                                    <Stack direction='row' sx={{
                                        alignItems: 'center'
                                    }}>
                                        {icon}
                                        <span>{c.id}</span>
                                        {(unfitCluster || blocked !== undefined) && <Typography
                                            variant='caption'
                                            sx={{
                                                color: 'text.disabled',
                                                ml: 1
                                            }}>{blocked ?? channelNeeds(c)}</Typography>}
                                        {c.mode === EChannelMode.REMOTE && <RemoteBadge operative={!!resolveRemoteChannelHost(c.id, cluster.clusterInfo?.id ?? '', props.clusters)} />}
                                    </Stack>
                                </MenuItem>
                            );
                        })}
                    </Select>
                </FormControl>

                <Button onClick={onAdd} sx={{ width:'4%'}} disabled={!addable()}>ADD</Button>
            </Stack>
            { msgBox }
            { pendingLogin && <ClusterLoginDialog cluster={pendingLogin.cluster} reason={pendingLogin.reason} onSignedIn={onSignedIn} onCancel={() => setPendingLogin(undefined)} /> }
        </>
    );
}

export { ResourceSelector }