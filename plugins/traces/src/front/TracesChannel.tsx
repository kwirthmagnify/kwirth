import React, { FC } from 'react'
import { IChannel, IChannelRequirements, IChannelObject, IContentProps, ISetupProps, EChannelRefreshAction, IChannelMessageAction } from '@kwirthmagnify/kwirth-common-front'
import { EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, ENotifyLevel, ESignalMessageLevel, IExtensionScope, IInstanceMessage, ISignalMessage } from '@kwirthmagnify/kwirth-common'
import { TracesSetup } from './TracesSetup'
import { TracesIcon } from './icons'
import { TracesTabContent } from './TracesTabContent'
import { TracesConfig, TracesInstanceConfig } from './TracesConfig'
import { ITracesData, TracesData } from './TracesData'
import { ETracesMessageType, ETracesScope, ITracesBatchMessage, ITracesExportInfo, TRACES_SCOPES } from '../common/TracesTypes'
import { ingest } from './traceStore'

export class TracesChannel implements IChannel {
    private setupVisible = false
    SetupDialog: FC<ISetupProps> = TracesSetup
    TabContent: FC<IContentProps> = TracesTabContent
    channelId = 'traces'

    requirements: IChannelRequirements = {
        accessString: true,
        // RF8: the empty screen tells where to export, and that is this Kwirth's URL
        clusterUrl: true,
        clusterInfo: false,
        exit: false,
        frontChannels: false,
        backChannels: false,
        metrics: false,
        notifier: true,
        notifications: false,
        setup: true,
        settings: false,
        palette: false,
        userSettings: false,
        webSocket: false,
    }

    // the scope the instance is opened with: the lowest that lets it open (D9)
    getScope = (): string => ETracesScope.VIEW
    getScopeCatalog = (): IExtensionScope[] => TRACES_SCOPES
    getChannelIcon = (): JSX.Element => <TracesIcon />
    getSetupVisibility = (): boolean => this.setupVisible
    setSetupVisibility = (v: boolean): void => { this.setupVisible = v }

    processChannelMessage = (channelObject: IChannelObject, wsEvent: MessageEvent): IChannelMessageAction => {
        const msg = JSON.parse(wsEvent.data) as IInstanceMessage
        const data = channelObject.data as ITracesData
        if (msg.type === EInstanceMessageType.SIGNAL) {
            const signal = msg as ISignalMessage
            // a refusal (no permission, no otel provider): say it, and the tab goes back to not started
            if (signal.level === ESignalMessageLevel.ERROR) {
                channelObject.notify?.(channelObject.channelId, ENotifyLevel.ERROR, signal.text || 'Traces reported an error')
                if (signal.action === EInstanceMessageAction.START) data.started = false
                return { action: EChannelRefreshAction.REFRESH }
            }
            if (signal.flow === EInstanceMessageFlow.RESPONSE && signal.action === EInstanceMessageAction.START && signal.instance) {
                channelObject.instanceId = signal.instance
                // where to export: worked out by the back, the only one that knows it through a router (Ianus, Bridge)
                data.exportInfo = signal.data as ITracesExportInfo | undefined
                return { action: EChannelRefreshAction.REFRESH }
            }
            return { action: EChannelRefreshAction.NONE }
        }
        const batch = msg as ITracesBatchMessage
        if (batch.msgtype !== ETracesMessageType.BATCH || !Array.isArray(batch.spans)) return { action: EChannelRefreshAction.NONE }
        // paused or not, the traces go in: pausing freezes the screen, not the reception (RF6)
        ingest(data.traces, batch.spans, data.cap, Date.now())
        return { action: EChannelRefreshAction.REFRESH }
    }

    initChannel = async (channelObject: IChannelObject): Promise<boolean> => {
        channelObject.data = new TracesData()
        channelObject.instanceConfig = new TracesInstanceConfig()
        channelObject.config = new TracesConfig()
        return false
    }

    startChannel = (channelObject: IChannelObject): boolean => {
        const data = channelObject.data as ITracesData
        data.traces = new Map()
        data.paused = false
        data.frozen = []
        data.frozenIds = new Set()
        data.started = true
        return true
    }

    // 'started' is what the tab reads to show the common not-started screen (ChannelNotStarted) again.
    stopChannel = (channelObject: IChannelObject): boolean => {
        (channelObject.data as ITracesData).started = false
        return true
    }
    pauseChannel = (_channelObject: IChannelObject): boolean => true
    continueChannel = (_channelObject: IChannelObject): boolean => true
    socketDisconnected = (_channelObject: IChannelObject): boolean => false
    socketReconnect = (_channelObject: IChannelObject): boolean => false
}
