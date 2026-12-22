import {
    IInstanceConfig, ISignalMessage, IInstanceMessage, AccessKey, accessKeyDeserialize,
    EClusterType, BackChannelData, EInstanceMessageType,
    EInstanceMessageAction, EInstanceMessageFlow, ESignalMessageLevel,
    IBackChannelRequirements, IExtensionScope, keyAllows, IChannelInstances
} from '@kwirthmagnify/kwirth-common'
import { IBackChannelObject, IChannel, inClusterEndpoint } from '@kwirthmagnify/kwirth-common-back'
import type { IProviderHandle, IProviderSubscriber } from '@kwirthmagnify/kwirth-common-back'
import { Request, Response } from 'express'
import type { CoreV1Api } from '@kubernetes/client-node'
import { ETracesMessageType, ETracesScope, ITracesBatchMessage, ITracesExportInfo, ITracesInstanceConfig, ITracesSpan, TRACES_SCOPES, TRACES_SCOPE_LADDER } from '../common/TracesTypes'
import { flattenTraceEvent } from './flatten'

const OTEL_PROVIDER = 'otel'

// Spans are gathered and sent every this many ms (PRD §6): a burst of thousands is a few messages, not thousands.
export const BATCH_INTERVAL_MS = 500

// The slice of the core's ClusterInfo this channel reads. Structural, since a plugin cannot import it.
interface ITracesClusterInfo {
    getProvider?(providerId: string, consumer: unknown): IProviderHandle | undefined
    coreApi?: CoreV1Api
}

/*
    One running tab. Each instance subscribes on its own, with its own subscriber, because each one asks the
    provider for its own services: the provider filters by them, so what is not going to be shown is never
    moved (PRD §6).
*/
interface IInstance {
    instanceId: string
    accessKey: AccessKey
    services: string[]
    handle?: IProviderHandle
    subscriber: IProviderSubscriber
    pending: ITracesSpan[]
}

interface ISocket {
    ws: WebSocket
    lastRefresh: number
    instances: IInstance[]
}

// 'implements IChannel' is what makes the compiler hold this class to the contract.
export class TracesChannel implements IChannel {
    readonly channelId = 'traces'
    readonly requirements: IBackChannelRequirements = { storage: false, providers: [OTEL_PROVIDER] }
    clusterInfo: ITracesClusterInfo
    backChannelObject: IBackChannelObject
    private webSockets: ISocket[] = []
    private timer?: ReturnType<typeof setInterval>

    constructor(clusterInfo: ITracesClusterInfo, backChannelObject: IBackChannelObject) {
        this.clusterInfo = clusterInfo
        this.backChannelObject = backChannelObject
    }

    getChannelData = (): BackChannelData => ({
        id: 'traces',
        routable: false,
        pauseable: false,       // pausing is the front's: it freezes the screen and keeps receiving (RF6)
        modifiable: false,
        reconnectable: false,
        metrics: false,
        sources: [EClusterType.KUBERNETES],
        endpoints: [],
        websocket: false,
        // a cluster channel: the core calls addObject once, on the cluster picked in the cluster list
        cluster: true,
        resourced: false
    })

    getChannelScopeLevel = (scope: string): number => TRACES_SCOPE_LADDER.indexOf(scope)
    getScopeCatalog = (): IExtensionScope[] => TRACES_SCOPES

    startChannel = async (): Promise<void> => {}

    // Called by the core before replacing this instance (hot reload) or uninstalling the plugin.
    cleanup = (): void => {
        for (const socket of this.webSockets) {
            for (const instance of socket.instances) this.unsubscribe(instance)
        }
        this.webSockets = []
        this.stopTimer()
    }

    // Each instance has its own subscriber (see IInstance): nothing arrives through the channel itself.
    processProviderEvent = (_providerId: string, _obj: unknown): void => {}

    endpointRequest = async (_endpoint: string, _req: Request, _res: Response): Promise<void> => {}
    websocketRequest = async (_ws: WebSocket): Promise<void> => {}

    addObject = async (webSocket: WebSocket, instanceConfig: IInstanceConfig, _podNamespace: string, _podName: string, _containerName: string): Promise<boolean> => {
        /*
            🔴 The door, checked BEFORE anything is registered: this is a cluster channel, so the core does not
            check the scope and hands the key over for the channel to read (D9).
        */
        const accessKey = accessKeyDeserialize(instanceConfig.accessKey)
        if (!keyAllows(accessKey, ETracesScope.VIEW, this.getChannelScopeLevel)) {
            this.backChannelObject.logWarning?.(`Denied instance ${instanceConfig.instance}: '${ETracesScope.VIEW}' required`)
            this.sendSignal(webSocket, EInstanceMessageAction.START, ESignalMessageLevel.ERROR, instanceConfig.instance,
                `You don't have permission to see traces. It requires the '${ETracesScope.VIEW}' scope — ask an administrator.`)
            return false
        }

        // RF1: without the provider there is nothing to show, and the tab says so instead of staying blank
        const handle = this.clusterInfo.getProvider?.(OTEL_PROVIDER, this)
        if (!handle) {
            this.sendSignal(webSocket, EInstanceMessageAction.START, ESignalMessageLevel.ERROR, instanceConfig.instance,
                `The OpenTelemetry provider ('${OTEL_PROVIDER}') is not installed in this Kwirth: install it from the marketplace to receive traces.`)
            return false
        }

        let socket = this.webSockets.find(s => s.ws === webSocket)
        if (!socket) {
            socket = { ws: webSocket, lastRefresh: Date.now(), instances: [] }
            this.webSockets.push(socket)
        }
        if (socket.instances.some(i => i.instanceId === instanceConfig.instance)) return true

        const config = instanceConfig.data as Partial<ITracesInstanceConfig> | undefined
        const services = Array.isArray(config?.services) ? config.services.filter(s => typeof s === 'string' && s.trim() !== '').map(s => s.trim()) : []
        const instance: IInstance = {
            instanceId: instanceConfig.instance,
            accessKey,
            services,
            handle,
            pending: [],
            subscriber: { processProviderEvent: (_id: string, obj: unknown) => this.receive(instance, obj) }
        }
        socket.instances.push(instance)

        // one space per instance, only traces, with the services as the provider's whitelist (empty = all)
        const subscription = { spaces: [{ name: instance.instanceId, signals: ['traces'], ...(services.length > 0 ? { services } : {}) }] }
        Promise.resolve(handle.subscribe(instance.subscriber, subscription)).catch(err => {
            this.backChannelObject.logError?.(`Cannot subscribe to the otel provider: ${err instanceof Error ? err.message : String(err)}`)
        })
        this.startTimer()
        const exportInfo: ITracesExportInfo = { inClusterEndpoint: await this.getInClusterEndpoint() }
        this.sendSignal(webSocket, EInstanceMessageAction.START, ESignalMessageLevel.INFO, instanceConfig.instance, 'Traces started', exportInfo)
        return true
    }

    /*
        This Kwirth's address inside its cluster, worked out once: the pod and its Service do not change while the back
        lives. A failure (the API refused, say) is logged and not kept, so the next start tries again. The call is inside
        the try: on a core older than 0.6.155 the common-back it gets at runtime has no inClusterEndpoint, and a throw
        out here would be an unhandled rejection (sendExportInfo is not awaited), which takes the core down.
    */
    private inClusterEndpoint?: Promise<string | undefined>
    private getInClusterEndpoint = async (): Promise<string | undefined> => {
        try {
            this.inClusterEndpoint ??= inClusterEndpoint(this.clusterInfo.coreApi)
            return await this.inClusterEndpoint
        }
        catch (err) {
            this.inClusterEndpoint = undefined
            this.backChannelObject.logWarning?.(`Cannot work out this Kwirth's in-cluster address: ${err instanceof Error ? err.message : String(err)}`)
            return undefined
        }
    }

    // What the provider delivers: { last: { event: { space, type, data } } }. Kept until the next batch.
    private receive = (instance: IInstance, obj: unknown): void => {
        const data = (obj as { last?: { event?: { data?: unknown } } } | undefined)?.last?.event?.data
        const spans = flattenTraceEvent(data)
        if (spans.length > 0) instance.pending.push(...spans)
    }

    // Public so the tests can drive a batch without waiting for the timer.
    flush = (): void => {
        for (const socket of this.webSockets) {
            for (const instance of socket.instances) {
                if (instance.pending.length === 0) continue
                const msg: ITracesBatchMessage = {
                    action: EInstanceMessageAction.NONE,
                    flow: EInstanceMessageFlow.UNSOLICITED,
                    type: EInstanceMessageType.DATA,
                    channel: 'traces',
                    instance: instance.instanceId,
                    msgtype: ETracesMessageType.BATCH,
                    spans: instance.pending
                }
                instance.pending = []
                try { socket.ws.send(JSON.stringify(msg)) }
                catch (err) { this.backChannelObject.logError?.(`Cannot send traces to instance ${instance.instanceId}: ${err instanceof Error ? err.message : String(err)}`) }
            }
        }
    }

    private startTimer = (): void => {
        if (!this.timer) this.timer = setInterval(this.flush, BATCH_INTERVAL_MS)
    }

    private stopTimer = (): void => {
        if (this.timer) clearInterval(this.timer)
        this.timer = undefined
    }

    private instanceCount = (): number => this.webSockets.reduce((n, s) => n + s.instances.length, 0)

    private unsubscribe = (instance: IInstance): void => {
        if (!instance.handle) return
        try {
            Promise.resolve(instance.handle.unsubscribe(instance.subscriber)).catch(() => { /* provider already gone */ })
        }
        catch { /* provider already gone */ }
        instance.handle = undefined
        instance.pending = []
    }

    deleteObject = async (_ws: WebSocket, _cfg: IInstanceConfig, _ns: string, _pod: string, _ctr: string): Promise<boolean> => true

    pauseContinueInstance = (_ws: WebSocket, _cfg: IInstanceConfig, _action: EInstanceMessageAction): void => {}

    modifyInstance = (_ws: WebSocket, _cfg: IInstanceConfig): void => {}

    stopInstance = (webSocket: WebSocket, instanceConfig: IInstanceConfig): void => {
        this.removeInstance(webSocket, instanceConfig.instance)
        this.sendSignal(webSocket, EInstanceMessageAction.STOP, ESignalMessageLevel.INFO, instanceConfig.instance, 'Traces stopped')
    }

    removeInstance = (webSocket: WebSocket, instanceId: string): void => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (!socket) return
        for (const instance of socket.instances.filter(i => i.instanceId === instanceId)) this.unsubscribe(instance)
        socket.instances = socket.instances.filter(i => i.instanceId !== instanceId)
        if (this.instanceCount() === 0) this.stopTimer()
    }

    processCommand = async (webSocket: WebSocket, instanceMessage: IInstanceMessage): Promise<boolean> => {
        if (!this.getInstance(webSocket, instanceMessage.instance)) {
            this.sendSignal(webSocket, EInstanceMessageAction.NONE, ESignalMessageLevel.ERROR, instanceMessage.instance, 'Instance not found')
            return false
        }
        return true
    }

    containsAsset = (_ws: WebSocket, _ns: string, _pod: string, _ctr: string): boolean => false

    containsInstance = (instanceId: string): boolean =>
        this.webSockets.some(s => s.instances.some(i => i.instanceId === instanceId))

    getInstances = (): IChannelInstances => {
        const carrying = this.webSockets.filter(s => s.instances.length > 0)
        return { instances: carrying.reduce((n, s) => n + s.instances.length, 0), connections: carrying.length }
    }

    containsConnection = (webSocket: WebSocket): boolean =>
        Boolean(this.webSockets.find(s => s.ws === webSocket))

    removeConnection = (webSocket: WebSocket): void => {
        for (const socket of this.webSockets.filter(s => s.ws === webSocket)) {
            for (const instance of socket.instances) this.unsubscribe(instance)
        }
        this.webSockets = this.webSockets.filter(s => s.ws !== webSocket)
        if (this.instanceCount() === 0) this.stopTimer()
    }

    refreshConnection = (webSocket: WebSocket): boolean => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (socket) { socket.lastRefresh = Date.now(); return true }
        return false
    }

    updateConnection = (newWebSocket: WebSocket, instanceId: string): boolean => {
        for (const entry of this.webSockets) {
            if (entry.instances.some(i => i.instanceId === instanceId)) {
                entry.ws = newWebSocket
                return true
            }
        }
        return false
    }

    private sendSignal = (ws: WebSocket, action: EInstanceMessageAction, level: ESignalMessageLevel, instanceId: string, text: string, data?: ITracesExportInfo): void => {
        const msg: ISignalMessage = { action, flow: EInstanceMessageFlow.RESPONSE, channel: 'traces', instance: instanceId, type: EInstanceMessageType.SIGNAL, text, level, ...(data ? { data } : {}) }
        try { ws.send(JSON.stringify(msg)) }
        catch { /* the socket is gone: nobody to tell */ }
    }

    private getInstance = (webSocket: WebSocket, instanceId: string): IInstance | undefined => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        return socket?.instances.find(i => i.instanceId === instanceId)
    }
}

