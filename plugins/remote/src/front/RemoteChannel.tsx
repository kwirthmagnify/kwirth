import React, { FC } from 'react'
import { IChannel, IChannelRequirements, IChannelObject, IContentProps, ISetupProps, EChannelRefreshAction, IChannelMessageAction } from '@kwirthmagnify/kwirth-common-front'
import { EInstanceConfigScope } from '@kwirthmagnify/kwirth-common'
import { RemoteIcon } from './RemoteIcon'
import { RemoteTabContent } from './RemoteTabContent'
import { IRemoteData, RemoteData } from './RemoteData'

/*
    The channel that shows Kwirth's own front, working against the cluster of the tab.

    It has no back end to talk to (frontOnly): what it needs is the core's, channelObject.remoteFront, which gives
    it the page to load and keeps it connected. The tab stays mounted when another one is shown (keepMounted):
    unmounting the iframe would close everything open inside it.
*/
export class RemoteChannel implements IChannel {
    SetupDialog: FC<ISetupProps> = () => null
    TabContent: FC<IContentProps> = RemoteTabContent
    channelId = 'remote'

    requirements: IChannelRequirements = {
        accessString: false,
        clusterUrl: false,
        clusterInfo: false,
        exit: false,
        frontChannels: false,
        backChannels: false,
        metrics: false,
        notifier: false,
        notifications: false,
        setup: false,
        settings: false,
        palette: false,
        userSettings: false,
        webSocket: false,
        frontOnly: true,
        keepMounted: true,
        remoteFront: true,
    }

    getScope = () => EInstanceConfigScope.NONE
    getChannelIcon = (): JSX.Element => <RemoteIcon />
    getSetupVisibility = (): boolean => false
    setSetupVisibility = (_visible: boolean): void => {}

    processChannelMessage = (_channelObject: IChannelObject, _wsEvent: MessageEvent): IChannelMessageAction => ({ action: EChannelRefreshAction.NONE })

    initChannel = async (channelObject: IChannelObject): Promise<boolean> => {
        channelObject.data = new RemoteData()
        return false
    }

    startChannel = (channelObject: IChannelObject): boolean => {
        (channelObject.data as IRemoteData).started = true
        return true
    }

    // Stopping unmounts the iframe: the remote Kwirth's front ends with everything open in it.
    stopChannel = (channelObject: IChannelObject): boolean => {
        (channelObject.data as IRemoteData).started = false
        return true
    }

    pauseChannel = (_channelObject: IChannelObject): boolean => false
    continueChannel = (_channelObject: IChannelObject): boolean => false
    socketDisconnected = (_channelObject: IChannelObject): boolean => false
    socketReconnect = (_channelObject: IChannelObject): boolean => false
}
