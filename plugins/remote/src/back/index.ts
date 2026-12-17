import { BackChannelData, EInstanceMessageAction, IBackChannelRequirements, IChannelInstances, IInstanceConfig, IInstanceMessage } from '@kwirthmagnify/kwirth-common'
import { IBackChannelObject, IChannel } from '@kwirthmagnify/kwirth-common-back'
import { Request, Response } from 'express'

/*
    The back end of a channel that needs none: everything happens in the browser, between the user's Kwirth and the
    remote one. It exists because a channel is offered when a back end announces it, and it never has an instance:
    no tab of this channel opens a connection here.
*/
export class RemoteChannel implements IChannel {
    readonly channelId = 'remote'
    readonly requirements: IBackChannelRequirements = { storage: false, providers: [] }

    constructor(public clusterInfo: unknown, public backChannelObject: IBackChannelObject) {}

    // neither 'cluster' nor 'resourced': autonomous, what it shows is chosen by the cluster alone
    getChannelData = (): BackChannelData => ({
        id: 'remote',
        routable: false,
        pauseable: false,
        modifiable: false,
        reconnectable: false,
        metrics: false,
        sources: [],
        endpoints: [],
        websocket: false,
        cluster: false,
        resourced: false
    })

    getChannelScopeLevel = (scope: string): number => ['', 'none', 'cluster'].indexOf(scope)

    startChannel = async (): Promise<void> => {}
    processProviderEvent = (_providerId: string, _obj: unknown): void => {}
    endpointRequest = async (_endpoint: string, _req: Request, _res: Response): Promise<void> => {}
    websocketRequest = async (_webSocket: WebSocket): Promise<void> => {}
    processCommand = async (_webSocket: WebSocket, _instanceMessage: IInstanceMessage): Promise<boolean> => false

    addObject = async (_webSocket: WebSocket, _instanceConfig: IInstanceConfig, _podNamespace: string, _podName: string, _containerName: string): Promise<boolean> => false
    deleteObject = async (_webSocket: WebSocket, _instanceConfig: IInstanceConfig, _podNamespace: string, _podName: string, _containerName: string): Promise<boolean> => true
    pauseContinueInstance = (_webSocket: WebSocket, _instanceConfig: IInstanceConfig, _action: EInstanceMessageAction): void => {}
    modifyInstance = (_webSocket: WebSocket, _instanceConfig: IInstanceConfig): void => {}
    stopInstance = (_webSocket: WebSocket, _instanceConfig: IInstanceConfig): void => {}
    removeInstance = (_webSocket: WebSocket, _instanceId: string): void => {}

    containsAsset = (_webSocket: WebSocket, _podNamespace: string, _podName: string, _containerName: string): boolean => false
    containsInstance = (_instanceId: string): boolean => false
    getInstances = (): IChannelInstances => ({ instances: 0, connections: 0 })
    containsConnection = (_webSocket: WebSocket): boolean => false
    removeConnection = (_webSocket: WebSocket): void => {}
    refreshConnection = (_webSocket: WebSocket): boolean => false
    updateConnection = (_webSocket: WebSocket, _instanceId: string): boolean => false
}
