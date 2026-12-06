import { EInstanceConfigView } from "@kwirthmagnify/kwirth-common"
import { IChannel, IChannelObject } from "../channels/IChannel"

interface ITabObject {
    /*
        What tells an open tab apart from the others, given when it is created and gone when it is closed. The name is
        only its label: two tabs may have the same one (opened twice from the home page), and with the name as the key
        React took them for the same tab and the second one showed the first one's state.
    */
    id: string
    name: string
    ws: WebSocket|undefined
    keepAliveRef: NodeJS.Timer|undefined
    reconnectRef: NodeJS.Timer|undefined
    defaultTab: boolean
    channel: IChannel
    channelObject: IChannelObject
    channelStarted: boolean
    /** When the channel was last started (ms since epoch); undefined while it has never run. */
    channelStartedAt?: number
    channelPaused: boolean
    channelPending: boolean
    headerEl:any
    /** The tab's window of its own while it is out (plans/completed/tab-popout, D3: a tab is in one place at a time). */
    popout?: Window
}

interface ITabSummary {
    name: string
    description: string
    channel: string
    channelObject: {
        clusterName: string
        view: EInstanceConfigView
        namespace: string
        group: string
        pod: string
        container: string
    }
}

export type { ITabObject, ITabSummary }
