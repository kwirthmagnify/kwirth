import { FC, ReactNode, useEffect } from 'react'
import { EInstanceConfigView, EChannelRefreshAction, ENotifyLevel, IChannelMessageAction, IChannelSettings, IChannelRequirements, EExtensionType, IExtensionScope, BackChannelData, IClusterRoute } from '@kwirthmagnify/kwirth-common'

type CloseWithId = (id: string) => void
type CloseNoId = () => void

export const useKeyboard = (onEscape?: CloseWithId | CloseNoId, id?: string) => {
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            event.stopPropagation()
            if (event.key === 'Escape' && onEscape) {
                if (id)
                    (onEscape as CloseWithId)(id)
                else
                    (onEscape as CloseNoId)()
            }
        }
        const handleKeyUp = (event: KeyboardEvent) => {
            event.stopPropagation()
        }
        window.addEventListener('keydown', handleKeyDown, true)
        window.addEventListener('keyup', handleKeyUp, true)
        return () => {
            window.removeEventListener('keydown', handleKeyDown, true)
            window.removeEventListener('keyup', handleKeyUp, true)
        }
    }, [onEscape, id])
}

export { EChannelRefreshAction, ENotifyLevel }
export type { EInstanceConfigView, IChannelMessageAction, IChannelSettings, IChannelRequirements }

export type TChannelConstructor = (new () => IChannel) | undefined

export interface IClusterSummary {
    name: string
    home: boolean          // el cluster desde el que se lanzó Kwirth (antes 'source')
}

// The full endpoint of a known cluster (name + url + accessString), so a channel can open connections to
// OTHER clusters (multi-cluster federation). The core exposes it through IChannelObject.getClusters()
// when the channel declares requirements.clusterManagement. The front end already stores this data
// (manage clusters).
export interface IClusterEndpoint {
    name: string
    url: string
    accessString: string
    home: boolean              // the cluster Kwirth was launched from (formerly 'source')
    id: string                 // the cluster's uid (kube-system uid); '' when not resolved yet (readClusterInfo pending)
    /*
        Set on PROXIED entries (see ClusterRoute in common). Informative only: 'url' is already the one to
        connect to, resolved by the core, so a channel never resolves anything itself.
    */
    route?: IClusterRoute
}

// State of a remote connection managed by the core (multi-cluster federation). Never string literals.
export enum ERemoteConnState {
    CONNECTED = 'connected',
    RECONNECTING = 'reconnecting',
    DOWN = 'down'
}

// Callbacks the channel registers to consume the remote connections (keyed by cluster uid).
export interface IRemoteChannelHandlers {
    onMessage: (clusterId: string, msg: any) => void
    onState: (clusterId: string, state: ERemoteConnState) => void
}

// Managed handle returned by openRemoteChannels: the raw WS is NOT exposed (it is replaced on reconnect).
export interface IRemoteChannelHandle {
    send: (clusterId: string, msg: any) => void   // routes to the cluster's live WS
    close: () => void                             // closes every connection and stops the retries
}

/** How the front opened against another Kwirth is doing. Never string literals. */
export enum ERemoteFrontState {
    CONNECTING = 'connecting',
    READY = 'ready',
    REFUSED = 'refused',            // the remote Kwirth does not take the entry's credential (expired, revoked…)
    UNREACHABLE = 'unreachable'
}

/*
    Kwirth's own front against the cluster of the tab (requirements.remoteFront), for a channel that shows it in an
    iframe. The channel never sees the remote's credential: it gives the core the iframe, and the core hands the
    connection over to the front running inside.
*/
export interface IRemoteFront {
    /** The iframe's src. It carries neither the remote's url nor its credential. */
    url: string
    /**
        Connects the iframe, which MUST be sandboxed without 'allow-same-origin': the front inside runs the remote
        Kwirth's extensions, and refuses to start anywhere else. Returns the function that lets it go.
    */
    attach: (frame: HTMLIFrameElement, onState: (state: ERemoteFrontState, detail?: string) => void) => () => void
}

/*
    What a new tab is made of: the channel, the cluster, the view and the resources it starts on, and the
    tab's name. What the resource selector produces when the user adds a tab, and what `createTab` takes so
    that a channel can open a tab of another one (a setup tool opening each product it installed).
*/
export interface IResourceSelected {
    channelId: string
    clusterName: string
    view: EInstanceConfigView
    namespaces: string[]
    controllers: string[]
    pods: string[]
    containers: string[]
    name: string
}

export interface IChannelObject {
    clusterName: string
    view: EInstanceConfigView
    namespace: string
    group: string
    pod: string
    container: string
    instanceId: string
    instanceConfig: any
    config: any
    data: any
    accessString?: string
    userName?: string
    isDesktop: boolean
    isFullscreen?: boolean
    /** The version of the Kwirth this tab is CONNECTED to: its cluster's, which may be another than the app's. */
    kwirthVersion?: string
    /** The version of the Kwirth application being used (the front, the desktop). Absent with a core older than this field. */
    appVersion?: string
    channelId: string
    clusters?: IClusterSummary[]
    selectedClusterName?: string
    selectCluster?: (clusterName: string) => void
    /** In-place cluster switch: closes the current WS, resets the channel and opens a fresh one against the target cluster — same tab, no recreation. */
    switchCluster?: (clusterName: string) => void
    openClusterManager?: () => void
    getClusters?: () => IClusterEndpoint[]   // clusters with an endpoint (url+accessString) for multi-cluster federation
    // Opens a channel connection to each cluster (by name), already started; the core handles the
    // handshake and the reconnection (the channel only receives onMessage/onState). Gated by
    // requirements.clusterManagement.
    openRemoteChannels?: (clusterNames: string[], instanceConfig: any, handlers: IRemoteChannelHandlers) => IRemoteChannelHandle
    frontChannels?: Map<string, TChannelConstructor>
    /** The channels the back end offers on this cluster, with what each one supports (to embed another channel). */
    backChannels?: BackChannelData[]
    /** Enters full-screen mode for this tab, for a channel that draws its own control for it. */
    enterFullscreen?: () => void
    /** Leaves full-screen mode, for a channel that draws its own control for it. */
    exitFullscreen?: () => void
    notifications?: any[]
    webSocket?: WebSocket
    clusterUrl?: string
    clusterInfo?: any
    channelSettings?: IChannelSettings
    updateChannelSettings?: (channelSettings: IChannelSettings) => void
    createTab?: (resource: IResourceSelected, start: boolean, settings: any) => void
    readChannelUserPreferences?: (channelId: string) => Promise<any>
    writeChannelUserPreferences?: (channelId: string, data: any) => Promise<boolean>
    setPalette?: (palette: string) => void
    notify?: (channelId: string | undefined, level: ENotifyLevel, message: string) => void
    exit?: () => void
    startChannel?: () => void   // starts this tab's channel exactly as the tab menu's Start does (its setup dialog first, when the channel has one)
    stopChannel?: () => void
    /** Opens one of Kwirth's extension managers. They manage the user's OWN Kwirth, so it is absent on a tab of another cluster. */
    openManager?: (type: EExtensionType) => void
    /** Kwirth's own front against this tab's cluster. Present when the channel declares requirements.remoteFront. */
    remoteFront?: IRemoteFront
    metricsList?: Map<string, MetricDefinition>
    isExtensionLicensed?: (type: string, id: string) => boolean
}

export class MetricDefinition {
    public metric: string = ''
    public type: string = ''
    public help: string = ''
    public eval: string = ''
}

export interface ISetupProps {
    onChannelSetupClosed: (channel: IChannel, channelSettings: IChannelSettings, start: boolean, defaultValues: boolean) => void
    channel: IChannel
    setupConfig?: IChannelSettings
    channelObject: IChannelObject
    instanceSettings?: any
}

export interface IContentProps {
    channelObject: IChannelObject
    onEnd?: () => void
}

export interface IChannel {
    SetupDialog: FC<ISetupProps>
    TabContent: FC<IContentProps>
    readonly channelId: string
    requirements: IChannelRequirements
    getScope(): string
    // Catalogue of RBAC scopes the extension declares (to populate the security editor). Optional.
    getScopeCatalog?(): IExtensionScope[]
    getChannelIcon(): JSX.Element
    getSetupVisibility(): boolean
    setSetupVisibility(visibility: boolean): void
    processChannelMessage(channelObject: IChannelObject, wsEvent: MessageEvent): IChannelMessageAction
    initChannel(channelObject: IChannelObject): Promise<boolean>
    startChannel(channelObject: IChannelObject): boolean
    pauseChannel(channelObject: IChannelObject): boolean
    continueChannel(channelObject: IChannelObject): boolean
    stopChannel(channelObject: IChannelObject): boolean
    socketDisconnected(channelObject: IChannelObject): boolean
    socketReconnect(channelObject: IChannelObject): boolean
    prepareExternalChannel?: (view: EInstanceConfigView, selectedResources: any[], container: string) => { data: any; config: any; instanceConfig: any; formConfig: any }
    getExternalHelpContent?: () => ReactNode
    onExternalConfigApply?: (channelObject: IChannelObject, values: any) => boolean
    /**
        Called by the core when the tab switches cluster in place (switchCluster), after closing the old
        WebSocket and before opening the new one: the channel clears whatever it holds about the old
        cluster in channelObject.data. Optional — a channel with nothing cluster-bound to clear omits it.
    */
    onClusterSwitch?: (channelObject: IChannelObject) => void
}

export { getIconFromKind } from './KindIcons'
export { createChannelInstance, getChannelIconSafe, getChannelIconOf } from './ChannelTools'
export const cleanANSI =(text: string): string => text.replace(/\x1b\[[0-9;]*[mKHVfJrcegH]|\x1b\[\d*n/g, '')
export { MarkdownViewer } from './MarkdownViewer'
export { MiniGauge } from './MiniGauge'
export type { IMiniGaugeProps } from './MiniGauge'
export { MsgBoxButtons, MsgBoxOk, MsgBoxOkWarning, MsgBoxOkError, MsgBoxOkCancel, MsgBoxYesNo, MsgBoxYesNoCancel, MsgBoxWait, MsgBoxWaitCancel } from './MsgBox'
export { UserPicker } from './UserPicker'
export type { IUserPickerProps } from './UserPicker'
export { HelpButton } from './HelpButton'
export type { IHelpButtonProps } from './HelpButton'
export { docsUrl, pluginDocsUrl } from './docsUrl'
export { getDce, hasDce } from './dce'
export { DialogTitleHelp } from './DialogTitleHelp'
export type { IDialogTitleHelpProps } from './DialogTitleHelp'
export { KwirthDialog, EDialogKind } from './KwirthDialog'
export type { IKwirthDialogProps } from './KwirthDialog'
export { MenuNotification } from './MenuNotification'
export { ChannelNotStarted } from './ChannelNotStarted'
export type { IChannelNotStartedProps } from './ChannelNotStarted'
// the bar of a channel in full screen: menu, icon, name, cluster and its URL (0.5.94; menu 0.5.95)
export { ChannelAppBar } from './ChannelAppBar'
export type { IChannelAppBarProps } from './ChannelAppBar'
export { JsonBlock } from './JsonBlock'
export type { IJsonBlockProps } from './JsonBlock'
export { SortableHeaderCell } from './SortableHeaderCell'
export type { ISortableHeaderCellProps } from './SortableHeaderCell'
// the line above a table: title, row count and text filter (0.5.81)
export { TableToolbar, TABLE_TOOLBAR_HEIGHT, filterRows, rowCountLabel } from './TableToolbar'
export type { ITableToolbarProps } from './TableToolbar'
// the state of a standard table: text filter, sort by any column and the widths the user drags (0.5.96; columns of
// their own and natural order 0.5.97)
export { useStandardTable, compareTableValues } from './useStandardTable'
export type { IStandardTable } from './useStandardTable'
// a Select whose list starts with a text filter, optionally taking what was typed as a value (0.5.84)
export { FilterableSelect, filterSelectOptions } from './FilterableSelect'
export type { IFilterableSelectOption, IFilterableSelectProps } from './FilterableSelect'
export type { INotification } from './MenuNotification'

export interface ITabSummary {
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

export interface IWorkspaceSummary {
    name: string
    description: string
}

export interface IClusterEvent {
    time: string
    type: string
    reason: string
    namespace?: string
    object: string
    message: string
}

export interface IHomepageProps {
    cluster: any
    clusters: any[]
    frontChannels: Map<string, TChannelConstructor>
    lastTabs: ITabSummary[]
    favTabs: ITabSummary[]
    lastWorkspaces: IWorkspaceSummary[]
    favWorkspaces: IWorkspaceSummary[]
    onRestoreTabParameters: (tab: ITabSummary) => void
    onHomepageSelectTab: (tab: ITabSummary) => void
    onSelectWorkspace: (workspace: IWorkspaceSummary) => void
    onRestoreWorkspace: (workspace: IWorkspaceSummary) => void
    onUpdateTabs: (last: ITabSummary[], fav: ITabSummary[]) => void
    onUpdateWorkspaces: (last: IWorkspaceSummary[], fav: IWorkspaceSummary[]) => void
    dataCpu: { value: number }[]
    dataMemory: { value: number }[]
    dataNetwork: { value: number }[]
    isExtensionLicensed?: (type: string, id: string) => boolean
    getClusterEvents?: (clusterName: string, limit?: number) => Promise<IClusterEvent[]>
    getClusterMetrics?: (clusterName: string) => Promise<{ cpu: number; memory: number; vcpus: number; totalMemoryBytes: number; pods: number; maxPods: number } | null>
    config?: Record<string, any>
}

export interface IHomepageSetupProps {
    config: Record<string, any>
    onSave: (config: Record<string, any>) => void
    onClose: () => void
}

export interface IHomepageExtension {
    homepageId: string
    displayName: string
    Component: FC<IHomepageProps>
    SetupDialog?: FC<IHomepageSetupProps>
    defaultConfig?: Record<string, any>
}
