import { IChannelInstances, IInstanceConfig, ISignalMessage, IInstanceConfigResponse, IInstanceMessage, BackChannelData, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageChannel, ESignalMessageLevel, EInstanceMessageType, EClusterType, IBackChannelRequirements } from '@kwirthmagnify/kwirth-common'
import { IBackChannelObject, IChannel, inClusterEndpoint } from '@kwirthmagnify/kwirth-common-back'
import type { IProviderHandle, IProviderSubscriber } from '@kwirthmagnify/kwirth-common-back'
import type { CoreV1Api, Log } from '@kubernetes/client-node'
import * as stream from 'stream'
import { PassThrough } from 'stream'
import { Request, Response } from 'express'
import { ILogExportInfo, ILogInstanceConfig, ILogMessage } from '../common/LogTypes'
import { otlpLines } from './otlp'
import { controllerOf } from './controller'

const OTEL_PROVIDER = 'otel'

// OTLP lines are gathered and sent every this many ms (PRD D9): a burst does not block the loop record by record.
export const OTLP_FLUSH_MS = 500
// Lines waiting for a socket that is not draining; past it the oldest go, as a tab's own limits would drop them anyway.
export const OTLP_MAX_PENDING = 5000

// The slice of the core's ClusterInfo this channel reads. Structural, since a plugin cannot import it.
interface ILogClusterInfo {
    logApi: Log
    coreApi?: CoreV1Api
    getProvider?(providerId: string, consumer: unknown): IProviderHandle | undefined
}

// An instance's subscription to the otel provider (PRD D8): only when the provider is there and the tab wants it.
interface IOtlpSubscription {
    handle: IProviderHandle
    subscriber: IProviderSubscriber
    pending: ILogMessage[]
}

interface IAsset {
    podNamespace: string
    podName: string
    containerName: string
    passThroughStream?: PassThrough
    readableStream?: NodeJS.ReadableStream
    msg: ILogMessage
    backpressureInterval?: NodeJS.Timeout
}

interface IInstance {
    instanceId: string
    timestamps: boolean
    previous: boolean
    paused: boolean
    isSending: boolean
    assets: IAsset[]
    otlp?: IOtlpSubscription
}

class LogChannel implements IChannel {
    readonly channelId = 'log'
    // otel is USED, not required (PRD D8): the core starts it when it is there, and log works the same without it
    readonly requirements: IBackChannelRequirements = { storage: false, providers: [], optionalProviders: [OTEL_PROVIDER] }
    clusterInfo: ILogClusterInfo
    backChannelObject: IBackChannelObject
    webSockets: { ws: WebSocket, lastRefresh: number, instances: IInstance[] }[] = []
    private otlpTimer?: ReturnType<typeof setInterval>

    constructor(clusterInfo: ILogClusterInfo, backChannelObject: IBackChannelObject) {
        this.clusterInfo = clusterInfo
        this.backChannelObject = backChannelObject
    }

    // ── OTLP logs (PRD otlp-logs) ────────────────────────────────────────────────────────────────────────────

    /*
        Subscribes a new instance to the otel provider's 'logs' signal, one space per instance and no service filter:
        every record reaches the tab (D15). Without the provider, or with the tab's switch off, nothing at all: no
        error, no notice (RF1).
    */
    private subscribeOtlp = (instance: IInstance, config: ILogInstanceConfig): void => {
        if (config.otlp === false) return
        const handle = this.clusterInfo.getProvider?.(OTEL_PROVIDER, this)
        if (!handle) return
        const subscription: IOtlpSubscription = {
            handle,
            pending: [],
            subscriber: { processProviderEvent: (_id: string, obj: unknown) => this.receiveOtlp(instance, obj) }
        }
        instance.otlp = subscription
        Promise.resolve(handle.subscribe(subscription.subscriber, { spaces: [{ name: instance.instanceId, signals: ['logs'] }] })).catch(err => {
            this.backChannelObject.logError?.(`Cannot subscribe to the otel provider: ${err instanceof Error ? err.message : String(err)}`)
        })
        this.otlpTimer ??= setInterval(this.flushOtlp, OTLP_FLUSH_MS)
    }

    /*
        Where the applications must export their logs, told to a new instance in a START response of its own (the
        core already sent its 'accepted' one): the tab's Settings shows it. Only the back knows it through a router.
    */
    private sendExportInfo = async (webSocket: WebSocket, instanceConfig: IInstanceConfig): Promise<void> => {
        const exportInfo: ILogExportInfo = { inClusterEndpoint: await this.getInClusterEndpoint() }
        const msg: ISignalMessage = {
            action: EInstanceMessageAction.START, flow: EInstanceMessageFlow.RESPONSE, level: ESignalMessageLevel.INFO, channel: instanceConfig.channel,
            instance: instanceConfig.instance, type: EInstanceMessageType.SIGNAL, text: 'Log started', data: exportInfo
        }
        try { webSocket.send(JSON.stringify(msg)) }
        catch { /* the socket is gone: nobody to tell */ }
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

    /*
        The controller of a pod (controller.ts), read once per pod: a pod never changes owner. Without the API, or when
        it refuses, no controller: the line goes without it (a refusal is not kept, the next stream of the pod retries).
    */
    private controllers = new Map<string, Promise<string | undefined>>()
    private controllerFor = async (namespace: string, pod: string): Promise<string | undefined> => {
        const key = `${namespace}/${pod}`
        let controller = this.controllers.get(key)
        if (!controller) {
            controller = this.clusterInfo.coreApi
                ? this.clusterInfo.coreApi.readNamespacedPod({ name: pod, namespace }).then(controllerOf, () => { this.controllers.delete(key); return undefined })
                : Promise.resolve(undefined)
            this.controllers.set(key, controller)
        }
        return controller
    }

    // What the provider delivers: { last: { event: { data } } }. In pause it is dropped, as stdout is (sendBatch).
    private receiveOtlp = (instance: IInstance, obj: unknown): void => {
        if (!instance.otlp || instance.paused) return
        const data = (obj as { last?: { event?: { data?: unknown } } } | undefined)?.last?.event?.data
        // OTLP is not Kubernetes (D15): every record goes to the tab, matched against none of its containers
        const template: ILogMessage = {
            action: EInstanceMessageAction.NONE, flow: EInstanceMessageFlow.UNSOLICITED, instance: instance.instanceId,
            type: EInstanceMessageType.DATA, channel: EInstanceMessageChannel.LOG, namespace: '', pod: '', container: '', text: '', msgtype: 'logmessage'
        }
        const lines = otlpLines(data, template, instance.timestamps)
        if (lines.length === 0) return
        const pending = instance.otlp.pending
        pending.push(...lines)
        if (pending.length > OTLP_MAX_PENDING) pending.splice(0, pending.length - OTLP_MAX_PENDING)
    }

    // Every OTLP_FLUSH_MS: what each instance gathered goes out on its socket's CURRENT ws (updateConnection swaps it).
    private flushOtlp = (): void => {
        for (const socket of this.webSockets) {
            for (const instance of socket.instances) {
                const pending = instance.otlp?.pending
                if (!pending || pending.length === 0) continue
                if (socket.ws.bufferedAmount > 0) continue      // not draining: it waits for the next tick
                const lines = pending.splice(0, pending.length)
                try { for (const line of lines) socket.ws.send(JSON.stringify(line)) }
                catch { /* the socket is gone: removeConnection will clean up */ }
            }
        }
    }

    /*
        Called by the core before replacing this instance (hot reload) or uninstalling the plugin. A subscription left
        here would live on as a ghost that keeps receiving every log of the cluster. Only the OTLP side: the Kubernetes
        streams keep the behaviour they always had.
    */
    cleanup = (): void => {
        for (const socket of this.webSockets) {
            for (const instance of socket.instances) this.unsubscribeOtlp(instance)
        }
        if (this.otlpTimer) {
            clearInterval(this.otlpTimer)
            this.otlpTimer = undefined
        }
    }

    private unsubscribeOtlp = (instance: IInstance): void => {
        if (!instance.otlp) return
        const { handle, subscriber } = instance.otlp
        instance.otlp = undefined
        Promise.resolve(handle.unsubscribe(subscriber)).catch(() => { /* the provider is gone: nothing to undo */ })
        const anyLeft = this.webSockets.some(s => s.instances.some(i => i.otlp))
        if (!anyLeft && this.otlpTimer) {
            clearInterval(this.otlpTimer)
            this.otlpTimer = undefined
        }
    }

    /*
        What this channel has running right now, for Status's Plugins tab. Instances are counted
        across EVERY connection: one browser carries one instance per open tab, and a user may have
        several browsers. Connections carrying no instance mean the channel is open but unused.
    */
    getInstances = (): IChannelInstances => ({
        instances: this.webSockets.reduce((total, socket) => total + socket.instances.length, 0),
        connections: this.webSockets.length
    })

    getChannelData(): BackChannelData {
        return {
            id: 'log', routable: false, pauseable: true, modifiable: false, reconnectable: true,
            metrics: false, sources: [EClusterType.KUBERNETES],
            endpoints: [], websocket: false, cluster: false, resourced: true
        }
    }

    getChannelScopeLevel(scope: string): number { return ['', 'filter', 'view', 'cluster', 'admin'].indexOf(scope) }
    startChannel = async () => { }
    processProviderEvent(_providerId: string, _obj: any): void { }
    async processCommand(_webSocket: WebSocket, _instanceMessage: IInstanceMessage): Promise<boolean> { return false }
    async endpointRequest(_endpoint: string, _req: Request, _res: Response): Promise<void> { }
    async websocketRequest(_newWebSocket: WebSocket): Promise<void> { }

    containsAsset = (webSocket: WebSocket, podNamespace: string, podName: string, containerName: string): boolean => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        return socket?.instances.some(i => i.assets.some(a => a.podNamespace === podNamespace && a.podName === podName && a.containerName === containerName)) ?? false
    }

    containsInstance(instanceId: string): boolean {
        return this.webSockets.some(s => s.instances.find(i => i.instanceId === instanceId))
    }

    sendInstanceConfigMessage = (ws: WebSocket, action: EInstanceMessageAction, flow: EInstanceMessageFlow, channel: EInstanceMessageChannel, instanceConfig: IInstanceConfig, text: string): void => {
        const resp: IInstanceConfigResponse = { action, flow, channel, instance: instanceConfig.instance, type: EInstanceMessageType.SIGNAL, text }
        ws.send(JSON.stringify(resp))
    }

    sendChannelSignal(webSocket: WebSocket, level: ESignalMessageLevel, text: string, instanceConfig: IInstanceConfig): void {
        const signalMessage: ISignalMessage = {
            action: EInstanceMessageAction.NONE, flow: EInstanceMessageFlow.RESPONSE, level,
            channel: instanceConfig.channel, instance: instanceConfig.instance, type: EInstanceMessageType.SIGNAL, text
        }
        webSocket.send(JSON.stringify(signalMessage))
    }

    sendBatch = async (webSocket: WebSocket, instance: IInstance, asset: IAsset, text: string): Promise<void> => {
        if (instance.paused) return
        try {
            if (webSocket.bufferedAmount === 0) {
                asset.msg.text = text
                webSocket.send(JSON.stringify(asset.msg))
            } else {
                asset.passThroughStream!.pause()
                if (asset.backpressureInterval) clearInterval(asset.backpressureInterval)
                asset.backpressureInterval = setInterval((w: WebSocket, a: IAsset) => {
                    const state = (w as any).readyState
                    if (state !== undefined && state !== 1) { clearInterval(a.backpressureInterval); a.backpressureInterval = undefined; return }
                    if (w.bufferedAmount === 0) {
                        clearInterval(a.backpressureInterval)
                        a.backpressureInterval = undefined
                        a.passThroughStream!.resume()
                        a.msg.text = text
                        w.send(JSON.stringify(a.msg))
                    }
                }, 100, webSocket, asset)
            }
        } catch (err) {
            console.log('[log] sendBatch error for', asset.podNamespace, asset.podName, asset.containerName, err)
        }
    }

    async startKubernetesStream(webSocket: WebSocket, instanceConfig: IInstanceConfig, podNamespace: string, podName: string, containerName: string): Promise<void> {
        try {
            let socket = this.webSockets.find(s => s.ws === webSocket)
            if (!socket) {
                const len = this.webSockets.push({ ws: webSocket, lastRefresh: Date.now(), instances: [] })
                socket = this.webSockets[len - 1]
            }

            let instance = socket.instances.find(i => i.instanceId === instanceConfig.instance)
            if (!instance) {
                const len = socket.instances.push({
                    instanceId: instanceConfig.instance,
                    timestamps: (instanceConfig.data as ILogInstanceConfig).timestamp,
                    previous: false, paused: false, assets: [], isSending: false
                })
                instance = socket.instances[len - 1]
                this.subscribeOtlp(instance, instanceConfig.data as ILogInstanceConfig)
                void this.sendExportInfo(webSocket, instanceConfig)
            }

            /*
                With Kubernetes off (only OpenTelemetry logs) the asset is still registered, since it is what an OTLP
                record is matched against (otlpLines), but no Kubernetes stream is opened for it.
            */
            const logConfig = instanceConfig.data as ILogInstanceConfig
            const kubernetes = logConfig.kubernetes !== false
            const asset: IAsset = {
                podNamespace, podName, containerName,
                passThroughStream: kubernetes ? new stream.PassThrough() : undefined,
                msg: {
                    action: EInstanceMessageAction.NONE, flow: EInstanceMessageFlow.UNSOLICITED,
                    namespace: podNamespace, instance: instance.instanceId, type: EInstanceMessageType.DATA,
                    pod: podName, container: containerName, channel: EInstanceMessageChannel.LOG,
                    text: '', msgtype: 'logmessage'
                }
            }
            instance.assets.push(asset)
            if (!kubernetes) return
            // the pod's controller travels in every line of its stream, for the tab's Controller filter
            const controller = await this.controllerFor(podNamespace, podName)
            if (controller) asset.msg.controller = controller

            if (!asset.passThroughStream) {
                this.sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, 'Passthrough could not be established', instanceConfig)
                return
            }

            asset.passThroughStream.setEncoding('utf8')
            asset.passThroughStream.on('data', async (chunk: any) => this.sendBatch(webSocket, instance!, asset, chunk))

            const sinceSeconds = logConfig.startTime ? Math.max(Math.floor((Date.now() - logConfig.startTime) / 1000), 1) : 1800
            const streamConfig = {
                follow: true, pretty: false, timestamps: logConfig.timestamp, previous: Boolean(logConfig.previous),
                ...(logConfig.fromStart ? {} : { sinceSeconds })
            }
            const maxRetries = 24
            for (let attempt = 0; attempt <= maxRetries; attempt++) {
                try {
                    await this.clusterInfo.logApi.log(podNamespace, podName, containerName, asset.passThroughStream, streamConfig)
                    break
                } catch (err: any) {
                    const isPodNotReady = err?.code === 400
                    if (isPodNotReady && attempt < maxRetries) {
                        await new Promise(resolve => setTimeout(resolve, 5000))
                        const inst = this.getInstance(webSocket, instanceConfig.instance)
                        if (!inst?.assets.some(a => a.podNamespace === podNamespace && a.podName === podName && a.containerName === containerName)) break
                    } else {
                        console.log('[log] Generic error starting pod log', err)
                        this.sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, (err as any).stack, instanceConfig)
                        break
                    }
                }
            }
        } catch (err) {
            console.log('[log] Generic error starting pod log', err)
            this.sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, (err as any).stack, instanceConfig)
        }
    }

    addObject = async (webSocket: WebSocket, instanceConfig: IInstanceConfig, podNamespace: string, podName: string, containerName: string): Promise<boolean> => {
        this.startKubernetesStream(webSocket, instanceConfig, podNamespace, podName, containerName)
        return true
    }

    deleteObject = async (webSocket: WebSocket, instanceConfig: IInstanceConfig, podNamespace: string, podName: string, containerName: string): Promise<boolean> => {
        const instance = this.getInstance(webSocket, instanceConfig.instance)
        if (instance) {
            const matchesPod = (a: IAsset) => a.podNamespace === podNamespace && a.podName === podName
            const toRemove = instance.assets.filter(a => matchesPod(a) && (containerName === '' || a.containerName === containerName))
            for (const asset of toRemove) {
                if (asset.backpressureInterval) clearInterval(asset.backpressureInterval)
                asset.passThroughStream?.destroy()
                ;(asset.readableStream as stream.Readable | undefined)?.destroy()
            }
            instance.assets = instance.assets.filter(a => !(matchesPod(a) && (containerName === '' || a.containerName === containerName)))
            return true
        }
        this.sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Instance not found`, instanceConfig)
        return false
    }

    stopInstance(webSocket: WebSocket, instanceConfig: IInstanceConfig): void {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (!socket) return
        if (socket.instances.find(i => i.instanceId === instanceConfig.instance)) {
            this.removeInstance(webSocket, instanceConfig.instance)
            this.sendInstanceConfigMessage(webSocket, EInstanceMessageAction.STOP, EInstanceMessageFlow.RESPONSE, EInstanceMessageChannel.LOG, instanceConfig, 'Log instance stopped')
        } else {
            this.sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Instance not found`, instanceConfig)
        }
    }

    pauseContinueInstance(webSocket: WebSocket, instanceConfig: IInstanceConfig, action: EInstanceMessageAction): void {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (!socket) return
        const instance = socket.instances.find(i => i.instanceId === instanceConfig.instance)
        if (instance) {
            if (action === EInstanceMessageAction.PAUSE) {
                instance.paused = true
                this.sendInstanceConfigMessage(webSocket, EInstanceMessageAction.PAUSE, EInstanceMessageFlow.RESPONSE, EInstanceMessageChannel.LOG, instanceConfig, 'Log paused')
            }
            if (action === EInstanceMessageAction.CONTINUE) {
                instance.paused = false
                this.sendInstanceConfigMessage(webSocket, EInstanceMessageAction.CONTINUE, EInstanceMessageFlow.RESPONSE, EInstanceMessageChannel.LOG, instanceConfig, 'Log continued')
            }
        } else {
            this.sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Instance ${instanceConfig.instance} not found`, instanceConfig)
        }
    }

    modifyInstance(_webSocket: WebSocket, _instanceConfig: IInstanceConfig): void { }

    removeInstance(webSocket: WebSocket, instanceId: string): void {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (socket) {
            const pos = socket.instances.findIndex(t => t.instanceId === instanceId)
            if (pos >= 0) {
                for (const asset of socket.instances[pos].assets) {
                    if (asset.backpressureInterval) clearInterval(asset.backpressureInterval)
                    asset.passThroughStream?.destroy()
                    ;(asset.readableStream as stream.Readable | undefined)?.destroy()
                }
                const [removed] = socket.instances.splice(pos, 1)
                this.unsubscribeOtlp(removed)       // RF6: stop, close and disconnection all come through here
            }
        }
    }

    containsConnection(webSocket: WebSocket): boolean { return Boolean(this.webSockets.find(s => s.ws === webSocket)) }

    removeConnection(webSocket: WebSocket): void {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (socket) {
            for (const id of socket.instances.map(i => i.instanceId)) this.removeInstance(webSocket, id)
            const pos = this.webSockets.findIndex(s => s.ws === webSocket)
            this.webSockets.splice(pos, 1)
        }
    }

    refreshConnection(webSocket: WebSocket): boolean {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (socket) { socket.lastRefresh = Date.now(); return true }
        return false
    }

    updateConnection(newWebSocket: WebSocket, instanceId: string): boolean {
        for (const entry of this.webSockets) {
            if (entry.instances.find(i => i.instanceId === instanceId)) {
                entry.ws = newWebSocket
                for (const instance of entry.instances) {
                    for (const asset of instance.assets) {
                        if (asset.passThroughStream) {
                            asset.passThroughStream.removeAllListeners('data')
                            asset.passThroughStream.on('data', (chunk: any) => this.sendBatch(newWebSocket, instance, asset, chunk))
                        }
                    }
                }
                return true
            }
        }
        return false
    }

    getInstance(webSocket: WebSocket, instanceId: string): IInstance | undefined {
        const socket = this.webSockets.find(e => e.ws === webSocket)
        return socket?.instances.find(i => i.instanceId === instanceId)
    }
}

export { LogChannel }
