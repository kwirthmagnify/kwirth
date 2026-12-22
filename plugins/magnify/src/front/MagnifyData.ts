import { IInstanceMessage } from '@kwirthmagnify/kwirth-common'
import { IFileObject } from '@jfvilas/react-file-manager'
import { IContentExternalObject } from './components/ContentExternal'
import { MagnifyUserPreferences } from './components/MagnifyUserPreferences'
import { IContentWindow } from './MagnifyTabContent'

export interface IMagnifyData {
    clusterInfo: any
    files: IFileObject[]
    paused: boolean
    started: boolean
    clusterEvents: any[]
    currentPath: string

    timers: number[]

    contentWindows : (IContentExternalObject)[]
    windows: IContentWindow[]
    leftMenuAnchorParent: Element | undefined
    pendingWebSocketRequests : Map<string, (value: any) => void>

    metricsCluster: any[]
    // the back said the 'metrics' provider is not installed: the overview explains it instead of drawing empty charts
    metricsProviderMissing: boolean
    // same for the 'events' provider: the overview explains it instead of showing an empty events list
    eventsProviderMissing: boolean
    /*
        The list of CRDs has arrived, even if empty. It is what tells "Gateway API is not installed" (the list
        came and its CRD is not there) from "Magnify cannot tell" (the key does not reach CRDs, or the user
        took them out of the data preferences, so the list never comes).
    */
    crdListReceived: boolean
    /*
        The CRDs ('<plural>.<group>') whose instances Kubernetes refused to list to kwirth's service account (a
        403: its ClusterRole does not reach the group). A Gateway API folder of one of them says so, instead of
        showing an empty list that looks like "there are none".
    */
    crdListForbidden: Set<string>
    metricsPodDetail: any[]

    logSearchResults: ILogSearchResult[]
    logSearchDone: boolean

    refreshUsage?: () => void
    // updateNamespaces?: (action:string, namespace:string) => void
    // updateNodes?: (action:string, node:string) => void
    updateCategoryValues?: (categoryName:string, action:string, value:string) => void
    userPreferences: MagnifyUserPreferences
    selectedCategories?: Record<string, string[]>
}

export class MagnifyData implements IMagnifyData {
    clusterInfo = undefined
    paused = false
    started = false
    files = []
    clusterEvents = []
    currentPath = '/'
    timers = []
    windows = []
    contentWindows = []
    leftMenuAnchorParent: undefined
    pendingWebSocketRequests = new Map<string, (value: any) => void>()
    metricsCluster = []
    metricsProviderMissing = false
    eventsProviderMissing = false
    crdListReceived = false
    crdListForbidden = new Set<string>()
    metricsPodDetail = []
    logSearchResults = []
    logSearchDone = true
    updateNamespaces = undefined
    userPreferences = new MagnifyUserPreferences()
}

export enum EMagnifyCommand {
    NONE = 'none',
    CREATE = 'create',
    APPLY = 'apply',
    DELETE = 'delete',
    CLUSTERINFO = 'clusterinfo',
    LIST = 'list',
    SUBSCRIBE = 'subscribe',
    LISTCRD = 'listcrd',
    WATCH = 'watch',
    EVENTS = 'events',
    K8EVENT = 'k8event',
    USAGE = 'usage',
    CRONJOB = 'CronJob',
    INGRESSCLASS = 'IngressClass',
    POD = 'Pod',
    NODE = 'Node',
    IMAGE = 'Image',
    CONTROLLER = 'Controller',
    LOGSEARCH = 'logsearch',
    LOGSEARCH_STOP = 'logsearchstop',
}

export interface ILogSearchResult {
    namespace: string
    pod: string
    container: string
    lines: string[]
}

export interface IMagnifyMessage extends IInstanceMessage {
    msgtype: 'magnifymessage'
    id: string
    accessKey: string
    instance: string
    namespace: string
    group: string
    pod: string
    container: string
    command: EMagnifyCommand
    params?: string[]
}

export interface IMagnifyMessageResponse extends IInstanceMessage {
    msgtype: 'magnifymessageresponse'
    id: string
    command: EMagnifyCommand
    namespace: string
    group: string
    pod: string
    container: string
    event?: string
    data?: any
}
