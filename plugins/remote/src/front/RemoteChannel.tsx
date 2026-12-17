import React, { FC } from 'react'
import { IChannel, IChannelRequirements, IChannelObject, IContentProps, ISetupProps, EChannelRefreshAction, IChannelMessageAction } from '@kwirthmagnify/kwirth-common-front'
import { EInstanceConfigScope } from '@kwirthmagnify/kwirth-common'
import { RemoteIcon } from './RemoteIcon'
import { RemoteTabContent } from './RemoteTabContent'
import { IRemoteData, RemoteData } from './RemoteData'
import { ERemoteCredential, IRemoteConfig } from './RemoteConfig'
import { RemoteSetup } from './RemoteSetup'

/*
    The channel that shows Kwirth's own front, working against the cluster of the tab.

    It has no back end to talk to (frontOnly): it loads Kwirth's own front, embedded, in an iframe, and hands it the
    cluster's url and a credential itself (RemoteGuest). The tab stays mounted when another one is shown
    (keepMounted): unmounting the iframe would close everything open inside it.

    The start dialog (setup) chooses the credential: the cluster entry's (requirements.accessString), or a sign-in
    made in the dialog. The core starts a frontOnly channel as soon as it is added: without a credential chosen,
    starting opens the dialog instead.
*/
/*
    Why Remote cannot be opened in this tab, or undefined when it can:
      - inside another Remote tab: its window is an iframe;
      - on the user's own Kwirth: the cluster list (requirements.clusterManagement) marks it as home.
*/
const refusalOf = (channelObject: IChannelObject): string | undefined => {
    if (window.parent !== window) return 'Remote cannot be opened inside another Remote tab.'
    if (channelObject.clusters?.find(c => c.name === channelObject.clusterName)?.home) return `${channelObject.clusterName} is your own Kwirth: Remote opens the Kwirth of another cluster of your list.`
    return undefined
}

export class RemoteChannel implements IChannel {
    private setupVisible = false
    SetupDialog: FC<ISetupProps> = RemoteSetup
    TabContent: FC<IContentProps> = RemoteTabContent
    channelId = 'remote'

    requirements: IChannelRequirements = {
        accessString: true,          // the cluster entry's credential, when the tab does not sign in
        clusterUrl: true,
        clusterInfo: false,
        exit: false,
        frontChannels: false,
        backChannels: false,
        metrics: false,
        notifier: false,
        notifications: false,
        setup: true,
        settings: false,
        palette: false,
        userSettings: false,
        webSocket: false,
        clusterManagement: true,     // the cluster list, to know whether the tab's cluster is the user's own Kwirth
        frontOnly: true,
        keepMounted: true,
    }

    getScope = () => EInstanceConfigScope.NONE
    getChannelIcon = (): JSX.Element => <RemoteIcon />
    getSetupVisibility = (): boolean => this.setupVisible
    setSetupVisibility = (visible: boolean): void => { this.setupVisible = visible }

    processChannelMessage = (_channelObject: IChannelObject, _wsEvent: MessageEvent): IChannelMessageAction => ({ action: EChannelRefreshAction.NONE })

    initChannel = async (channelObject: IChannelObject): Promise<boolean> => {
        channelObject.data = new RemoteData()
        return false
    }

    startChannel = (channelObject: IChannelObject): boolean => {
        const data = channelObject.data as IRemoteData
        const config = channelObject.config as IRemoteConfig | undefined
        // where it cannot be opened, it says so in the tab instead of starting
        data.refusal = refusalOf(channelObject)
        if (data.refusal) {
            data.started = false
            return true
        }
        // no credential chosen yet, or a sign-in whose key is gone (the tab reopened: the key is never kept)
        if (!config?.credential || (config.credential === ERemoteCredential.USER && !data.accessString)) {
            data.started = false
            this.setupVisible = true
            return true
        }
        data.started = true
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
