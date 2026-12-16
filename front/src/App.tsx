import { useState, useRef, useEffect, useMemo } from 'react'

// material & icons
import { Alert, AppBar, Box, Button, CircularProgress, createTheme, CssBaseline, Drawer, FormControlLabel, IconButton, PaletteMode, Snackbar, SnackbarCloseReason, Stack, Switch, Tab, Tabs, ThemeProvider, Toolbar, Tooltip, Typography } from '@mui/material'
import { Settings as SettingsIcon, Menu, Person, Home, Notifications, NotificationsActive, Launch } from '@kwirthmagnify/kwirth-common-front/icons'
import { AccountCircle } from './icons'

// model
import { Cluster, IClusterInfo } from './model/Cluster'
import { resolveRemoteChannelHost } from './tools/ChannelResolution'
import { bindClusterUrl, clusterBaseUrl, setClusterRouting } from './tools/ClusterRouting'
import { RemoteConnection } from './tools/RemoteConnection'
import { startRouteTickets } from './tools/RouteTickets'
import { IRemoteFrontConnection, IRemoteFrontGuest } from './tools/RemoteFront'
import { createRemoteFront } from './tools/RemoteFrontLink'
import { needsLogin } from './tools/ClusterLogin'

// components
import { RenameTab } from './components/common/RenameTab'
import { SaveWorkspace } from './components/workspace/SaveWorkspace'
import { SelectWorkspace }  from './components/workspace/SelectWorkspace'
import { WorkspacePickerDialog } from './components/workspace/WorkspacePickerDialog'
import { ManageApiSecurity } from './components/security/ManageApiSecurity'
import { Login } from './components/login/Login'
import { SignupDialog } from './components/login/SignupDialog'
import { ManageClusters } from './components/home/ManageClusters'
import { ClusterLoginDialog, EClusterLoginReason } from './components/home/ClusterLoginDialog'
import { ManageUserSecurity } from './components/security/ManageUserSecurity'
import { ResourceSelector } from './components/home/ResourceSelector'
import { TabContent } from './components/home/TabContent'
import { SettingsKwirth } from './components/settings/SettingsKwirth'
import { SettingsExport } from './components/settings/SettingsExport'
import { SettingsImport } from './components/settings/SettingsImport'
import { IKwirthSettings, IMarketplaceEntry, EClusterType, ESsoResult, ESignupStatus, ISignupRequest } from '@kwirthmagnify/kwirth-common'
import { SettingsUser } from './components/settings/SettingsUser'
import { MenuTab, MenuTabOption } from './menus/MenuTab'
import { MenuDrawer, MenuDrawerOption } from './menus/MenuDrawer'
import { MsgBoxButtons, MsgBoxOk, MsgBoxOkError, MsgBoxOkWarning, MsgBoxYesNo } from './tools/MsgBox'
import { ERestartAction, restartNotice, dceReloadNotice } from './components/extensions/extensionRestart'
import { IChannelSettings, Settings } from './model/Settings'
import { FirstTimeLogin } from './components/login/FirstTimeLogin'
import { IWorkspace, IWorkspaceSummary } from './model/IWorkspace'

import { SessionContext } from './model/SessionContext'
import { addGetAuthorization, addDeleteAuthorization, addPostAuthorization, addPutAuthorization } from './tools/AuthorizationManagement'
import { IInstanceMessage, versionGreaterThan, InstanceConfigScopeEnum, IInstanceConfig, InstanceMessageChannelEnum, parseResources, KwirthData, BackChannelData, IUser, ISignalMessage, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, EInstanceConfigView, EInstanceConfigObject, AccessKey, accessKeyDeserialize, IAuthMethod, ILoginResponse, EExtensionType, EChannelMode } from '@kwirthmagnify/kwirth-common'
import { ITabObject, ITabSummary } from './model/ITabObject'

import { TChannelConstructor, EChannelRefreshAction, IChannel, IChannelMessageAction, IChannelRequirements, ISetupProps } from './channels/IChannel'
import { getMetricsNames, ENotifyLevel, readClusterInfo, fetchProvider, recheckCluster } from './tools/Global'
import { Homepage } from './components/home/Homepage'
import { DEFAULTLASTTABS, IColors, TABSELECTEDCOLORS, TABUNSELECTEDCOLORS } from './tools/Constants'
import { createChannelInstance, getChannelIconOf, getChannelIconSafe, getIconFromKind } from '@kwirthmagnify/kwirth-common-front'
import { clusterColor } from './tools/clusterColor'
import { MenuNotification, INotification, IResourceSelected, MetricDefinition } from '@kwirthmagnify/kwirth-common-front'
import { ContextSelector } from './components/common/ContextSelector'
import { v4 as uuid } from 'uuid'
import { About } from './components/home/About'
import { makePluginDescriptor, IInstalledPlugin } from './components/extensions/PluginDescriptor'
import { providerDescriptor } from './components/extensions/ProviderDescriptor'
import { makeIdpDescriptor } from './components/extensions/IdpDescriptor'
import { senderDescriptor } from './components/extensions/SenderDescriptor'
import { webhookDescriptor } from './components/extensions/WebhookDescriptor'
import { makeThemeDescriptor } from './components/extensions/ThemeDescriptor'
import { makeHomepageDescriptor } from './components/extensions/HomepageDescriptor'
import { makeDocsDescriptor } from './components/extensions/DocsDescriptor'
import { ExtensionManagerDialog } from './components/extensions/ExtensionManagerDialog'
import { makeAiToolsetDescriptor } from './components/extensions/AiToolsetDescriptor'
import { makeDceDescriptor } from './components/extensions/DceDescriptor'
import { makeRouterDescriptor } from './components/extensions/RouterDescriptor'
import { ensureDcesLoaded, resetDceCache } from './tools/DceLoader'
import { frontScriptUrl } from './tools/frontScriptUrl'
import { VERSION } from './version'
import { buildKwirthTheme } from './tools/kwirthTheme'
import { closeAllPopouts, focusPopout, forgetPopout, isPoppedOut, popOutTab, repaintPopout } from './tools/Popout'
import { loginDescriptor } from './components/extensions/LoginDescriptor'
import { makePackDescriptor } from './components/extensions/PackDescriptor'
import { LoginExtensionPage } from './components/login/LoginExtensionPage'
import { IHomepageExtension, ERemoteConnState } from '@kwirthmagnify/kwirth-common-front'
import { AiConfigProvider, AiConfigLlm } from '@kwirthmagnify/kwirth-common-ai/front'
import { ILlmProvider, ILlm, IUsageTotals, PROVIDERS_AVAILABLE } from '@kwirthmagnify/kwirth-common-ai'

interface IAppProps {
    backendUrl:string
    isDesktop: boolean
    /** This front works against ANOTHER Kwirth, inside a 'remote' tab (plans/remote): there is no login. */
    remote?: IRemoteFrontGuest
    auth: string
    authMethods: IAuthMethod[]
    /** The channel to open right after a desktop login, named by whoever launched this Kwirth. */
    startChannel?: string
}

// Minimal shape of a raw kube Event as returned by the 'events' provider (/core/providerconfig/events, or
// /provider/events on an older Kwirth), projected to IClusterEvent for homepages.
interface IRawInvolvedObject {
    kind?: string
    name?: string
    namespace?: string
}
interface IRawKubeEvent {
    type?: string
    reason?: string
    message?: string
    lastTimestamp?: string
    eventTime?: string
    firstTimestamp?: string
    involvedObject?: IRawInvolvedObject
}

/*
    What is looked at in /managekwirth/previouslog to decide whether to warn. The core's answer brings
    more (the full detail is painted by the About); only what decides the warning is here.
*/
interface IPreviousLogNotice {
    restarted?: boolean
    abnormal?: boolean
    lines?: string[]
    termination?: { exitCode?: number, reason?: string, finishedAt?: string }
}

/*
    What 'GET /core/aiconfig/usage' answers with. 'available' is false when no usage service is
    registered, and 'durable' false when the counters are in memory and go on every restart — which the
    dialog says out loud rather than showing a total that quietly lies about what it covers.
*/
interface IAiUsageResponse {
    available: boolean
    durable: boolean
    providers: Record<string, IUsageTotals>
    llms: Record<string, IUsageTotals>
}

// How long the startup tab may keep the spinner while its channel does not start (see waitTabStarted)
const STARTUP_TAB_WAIT_MS = 10000

/*
    What the back end emits in the IdP's callback (AuthApi), and in a refused signup: a readable message for
    each one. A Record over the enum, so a new outcome does not compile until it has its message.
*/
const SSO_RESULT_MESSAGES: Record<ESsoResult, string> = {
    [ESsoResult.UNVERIFIED]: 'Your email address is not verified by the identity provider.',
    [ESsoResult.NOTFOUND]: 'This account is not authorized to access Kwirth.',
    [ESsoResult.IDPMISMATCH]: 'This account is registered with a different identity provider.',
    [ESsoResult.CALLBACK]: 'Sign-in could not be completed. Please try again.',
    [ESsoResult.STATE]: 'The sign-in request expired or was invalid. Please try again.',
    [ESsoResult.UNAVAILABLE]: 'Single Sign-On is currently unavailable.',
    [ESsoResult.ISSUE]: 'Your access key could not be issued. Please try again.',
    [ESsoResult.PENDING]: 'Your access request is pending. An administrator will review it.',
    [ESsoResult.REJECTED]: 'Your access request was rejected.',
    [ESsoResult.SIGNUPLIMIT]: 'Access requests cannot be accepted right now. Please contact an administrator.',
    [ESsoResult.IPNOTALLOWED]: 'Login is not allowed from your IP address.'
}

const App: React.FC<IAppProps> = (props:IAppProps) => {
    const [mode, setMode] = useState<PaletteMode>((localStorage.getItem('kwirth.mode') as PaletteMode) || 'light')
    const [activeThemeName, setActiveThemeName] = useState<string | undefined>(undefined)
    const [themeAssignments, setThemeAssignments] = useState<Record<string, string>>({})
    const [themeScriptsVersion, setThemeScriptsVersion] = useState(0)
    const [installedThemes, setInstalledThemes] = useState<{id: string, name: string, displayName?: string}[]>([])
    const [installedHomepages, setInstalledHomepages] = useState<{id: string, name: string, displayName?: string}[]>([])
    const [themeReady, setThemeReady] = useState(() => !localStorage.getItem('kwirth.theme'))
    const theme = useMemo(() => buildKwirthTheme(mode, activeThemeName), [mode, activeThemeName])

    const [frontChannels, setFrontChannels] = useState<Map<string, TChannelConstructor>>(new Map())
    /*
        The LATEST front channel map, for the tabs. A tab that needs it used to copy the 'frontChannels' of the
        render that created it, and it only joins tabs.current at the end of createTab: a plugin front that
        finished loading in between updated every tab but that one, which kept a map without it for good. On
        the desktop it happened every time — its start channel (Magnify) opens as soon as ITS front is loaded,
        while the others are still coming — and Magnify offered no log, ops, metrics… for a selected pod.
    */
    const frontChannelsRef = useRef<Map<string, TChannelConstructor>>(new Map())
    const [licenseInfo, setLicenseInfo] = useState<{ customerId: string; extensions: Record<string, string[]>; expiry: string } | null>(null)
    const [user, setUser] = useState<IUser>()
    const [logged,setLogged] = useState(false)
    const [firstLogin,setFirstLogin]=useState(false)
    const [refresh,setRefresh]=useState(0)

    const [backendUrl,setBackendUrl] = useState(props.backendUrl)
    const backendUrlRef = useRef(backendUrl)        // for what outlives a render: in a remote tab the url changes
    backendUrlRef.current = backendUrl
    const [remoteError, setRemoteError] = useState('')
    // the open 'remote' tabs: how each one sends its connection again, and the sign-in one of them is waiting for
    const remoteLinks = useRef<Set<() => void>>(new Set())
    const [remoteSignIn, setRemoteSignIn] = useState<{ cluster: Cluster, done: (signedIn: boolean) => void }>()
    const [accessString,setAccessString] = useState('')
    const [msgBox, setMsgBox] =useState(<></>)

    const [clusters, setClusters] = useState<Cluster[]>([])
    const clustersRef = useRef<Cluster[]>([])
    /*  Una función por federación abierta, para pedirle que compruebe si alguno de sus clusters cambió de
        dirección. Las registra `openRemoteChannels` y las llama `onManageClustersClosed`: sin un punto de
        encuentro, una pestaña abierta no tiene forma de enterarse de que el usuario movió un cluster.  */
    const fedRefreshRef = useRef<(() => void)[]>([])
    /*  ¿Se llegó a LEER la lista de clusters? Guardarla sobrescribe la entera, así que escribir sin haber
        podido leer antes borra lo que hubiera. Ver el bloque de carga y `onManageClustersClosed`. */
    const clustersLoadedRef = useRef<boolean>(false)
    const [selectedClusterName, setSelectedClusterName] = useState<string>()

    const tabs = useRef<ITabObject[]>([])
    const selectedTab = useRef<ITabObject>()
    const [ fullscreenTab, setFullscreenTab ] = useState<ITabObject|undefined>(undefined)
    const [channelMessageAction, setChannelMessageAction] = useState<IChannelMessageAction>({action: EChannelRefreshAction.NONE})

    const userSettingsRef = useRef<Settings>(new Settings())
    const autoStartedRef = useRef<boolean>(false)
    const canExitFullscreenRef = useRef<boolean>(true)
    const [autoStartPending, setAutoStartPending] = useState<boolean>(false)
    const [pluginsLoaded, setPluginsLoaded] = useState<boolean>(false)
    const [ssoExchangePending, setSsoExchangePending] = useState<boolean>(() => !!new URLSearchParams(window.location.search).get('sso'))
    const [signupCode, setSignupCode] = useState<string | undefined>(undefined)

    const [backChannels, setBackChannels] = useState<BackChannelData[]>([])
    const backChannelsRef = useRef(backChannels)
    backChannelsRef.current= backChannels

    // menus/navigation
    const [anchorMenuTab, setAnchorMenuTab] = useState<null | HTMLElement>(null)
    const [menuDrawerOpen,setMenuDrawerOpen]=useState(false)

    // workspaces
    const [currentWorkspaceName, setCurrentWorkspaceName] = useState('')
    const [currentWorkspaceDescription, setCurrentWorkspaceDescription] = useState('')
    const [workspaces, setWorkspaces] = useState<{name:string, description:string}[]>([])
    const [selectWorkspaceAction, setSelectWorkspaceAction] = useState('')

    // components
    const [showAbout, setShowAbout]=useState<boolean>(false)
    const [showAiProviders, setShowAiProviders]=useState<boolean>(false)
    const [showAiModels, setShowAiModels]=useState<boolean>(false)
    const [aiProviders, setAiProviders]=useState<ILlmProvider[]>([])
    const [aiLlms, setAiLlms]=useState<ILlm[]>([])
    /*
        What has been spent against each AI key, so a ceiling is set knowing where you already are. It is
        read when a dialog OPENS and not kept up to date: these are totals of a day and of a month, and
        polling them while somebody types a number would be movement without information.
    */
    const [aiUsage, setAiUsage]=useState<IAiUsageResponse>({ available: false, durable: false, providers: {}, llms: {} })
    const [showRenameTab, setShowRenameLog]=useState<boolean>(false)
    const [showManageClusters, setShowManageClusters]=useState<boolean>(false)
    const [showSaveWorkspace, setShowSaveWorkspace]=useState<boolean>(false)
    const [showSelectWorkspace, setShowSelectWorkspace]=useState<boolean>(false)
    const [workspacePickerMode, setWorkspacePickerMode] = useState<'export'|'import'|null>(null)
    const [workspacePickerNames, setWorkspacePickerNames] = useState<string[]>([])
    const [pendingImportData, setPendingImportData] = useState<Record<string,any>>({})
    const [pendingExportData, setPendingExportData] = useState<Record<string,any>>({})
    const [showApiSecurity, setShowApiSecurity]=useState<boolean>(false)
    const [showUserSecurity, setShowUserSecurity]=useState<boolean>(false)
    const [showSettingsUser, setShowSettingsUser]=useState<boolean>(false)
    const [showSettingsKwirth, setShowSettingsKwirth]=useState<boolean>(false)
    const [showSettingsExport, setShowSettingsExport]=useState<boolean>(false)
    const [showSettingsImport, setShowSettingsImport]=useState<boolean>(false)
    const [showPluginManagerDialog, setShowPluginManagerDialog]=useState<boolean>(false)
    const [showProviderManagerDialog, setShowProviderManagerDialog]=useState<boolean>(false)
    const [showIdpManagerDialog, setShowIdpManagerDialog]=useState<boolean>(false)
    // const [showDaemonDialog, setShowDaemonDialog]=useState<boolean>(false)
    const [showSenderManagerDialog, setShowSenderManagerDialog]=useState<boolean>(false)
    const [showWebhookManagerDialog, setShowWebhookManagerDialog]=useState<boolean>(false)
    const [showThemeManagerDialog, setShowThemeManagerDialog]=useState<boolean>(false)
    const [showHomepageManagerDialog, setShowHomepageManagerDialog]=useState<boolean>(false)
    const [showDocsManagerDialog, setShowDocsManagerDialog]=useState<boolean>(false)
    const [showAiToolsetManagerDialog, setShowAiToolsetManagerDialog]=useState<boolean>(false)
    const [showDceManagerDialog, setShowDceManagerDialog]=useState<boolean>(false)
    const [showRouterManagerDialog, setShowRouterManagerDialog]=useState<boolean>(false)
    const [showLoginManagerDialog, setShowLoginManagerDialog]=useState<boolean>(false)
    const [showPackManagerDialog, setShowPackManagerDialog]=useState<boolean>(false)
    const [loginExtError, setLoginExtError]=useState<string|undefined>(undefined)
    const [loginExtSlug, setLoginExtSlug]=useState<string|undefined>(() => new URLSearchParams(window.location.search).get('loginExt') ?? undefined)
    const [activeHomepageId, setActiveHomepageId]=useState<string|undefined>(undefined)
    const [homepageConfig, setHomepageConfig]=useState<Record<string, any>>({})
    const [homepageSetupId, setHomepageSetupId]=useState<string|undefined>(undefined)
    const [homepageSetupConfig, setHomepageSetupConfig]=useState<Record<string, any>>({})
    const homepageIdMounted = useRef(false)
    const themeNameMounted = useRef(false)

    const modeRef = useRef(mode)
    modeRef.current = mode
    useEffect(() => {
        localStorage.setItem('kwirth.mode', mode)
        for (const resend of remoteLinks.current) resend()      // the remote tabs follow the light/dark of this window
    }, [mode])

    // Closing or reloading Kwirth closes the tabs' windows of their own: the tabs live here (plans/completed/tab-popout, D7)
    useEffect(() => {
        const onPageHide = () => closeAllPopouts(tabs.current)
        window.addEventListener('pagehide', onPageHide)
        return () => window.removeEventListener('pagehide', onPageHide)
    }, [])
    useEffect(() => {
        if (!themeNameMounted.current) { themeNameMounted.current = true; return }
        if (activeThemeName) localStorage.setItem('kwirth.theme', activeThemeName)
        else localStorage.removeItem('kwirth.theme')
    }, [activeThemeName])
    useEffect(() => {
        if (!homepageIdMounted.current) { homepageIdMounted.current = true; return }
        if (activeHomepageId) localStorage.setItem('kwirth.homepage', activeHomepageId)
        else localStorage.removeItem('kwirth.homepage')
    }, [activeHomepageId])
    useEffect(() => {
        if (activeHomepageId) {
            const saved = localStorage.getItem(`kwirth.homepage.config.${activeHomepageId}`)
            setHomepageConfig(saved ? JSON.parse(saved) : {})
        } else {
            setHomepageConfig({})
        }
    }, [activeHomepageId])

    /*
        The restart notice, one for the nine extension managers (docs does not need it: its guide is
        served from the tgz on every request, it does not hook into anything at startup).

        Each dialog used to carry the literal repeated in its own line, and it said 'installed' even when
        uninstalling — because uninstalling did not even warn.
    */
    const onExtensionRestartRequired = (extension: string, action: ERestartAction) =>
        setMsgBox(MsgBoxOkError('Kwirth server restart required', restartNotice(extension, action), setMsgBox))

    /*
        The DCEs' own notice: besides the server, the PAGE has to be reloaded (plan: plans/completed/dce/PRD.md,
        RNF4). A DCE is one object every consumer holds a reference to, and the one this tab loaded stays
        in use until the page is reloaded — so the generic text would be half the truth, and the missing
        half is the one the user is looking at. Installing is not an error either: the DCE is already
        there for whoever comes next.
    */
    const onDceReloadRequired = (extension: string, action: ERestartAction) => {
        resetDceCache()
        const title = action === ERestartAction.INSTALL ? 'DCE installed' : 'Restart and reload required'
        const box = action === ERestartAction.INSTALL ? MsgBoxOk : MsgBoxOkError
        setMsgBox(box(title, dceReloadNotice(extension, action), setMsgBox))
    }

    const onHomepageActivate = (id: string | undefined, config: Record<string, any>) => {
        if (id) {
            localStorage.setItem(`kwirth.homepage.config.${id}`, JSON.stringify(config))
            setHomepageConfig(config)
        } else {
            setHomepageConfig({})
        }
        setActiveHomepageId(id)
    }

    const onHomepageChangeFromSettings = (id: string | undefined) => {
        if (!id) {
            onHomepageActivate(undefined, {})
            return
        }
        const ext = (window as any).__kwirth_homepages__?.[id]
        const saved = localStorage.getItem(`kwirth.homepage.config.${id}`)
        const config = saved ? JSON.parse(saved) : (ext?.defaultConfig ?? {})
        if (ext?.SetupDialog) {
            setHomepageSetupConfig(config)
            setHomepageSetupId(id)
        }
        else {
            onHomepageActivate(id, config)
        }
    }

    const [initialMessage, setInitialMessage]=useState<string>('')

    // last & favs
    const [lastTabs, setLastTabs] = useState<ITabSummary[]>([])
    const [favTabs, setFavTabs] = useState<ITabSummary[]>([])
    const [lastWorkspaces, setLastWorkspaces] = useState<IWorkspaceSummary[]>([])
    const [favWorkspaces, setFavWorkspaces] = useState<IWorkspaceSummary[]>([])
    const dataCpu = useRef([])
    const dataMemory = useRef([])
    const dataNetwork = useRef([])

    // ui notifications
    const [notifySnackbarOpen, setNotifySnackbarOpen] = useState(false)
    const [notifySnackbarMessage, setNotifySnackbarMessage] = useState('')
    const [notifySnackbarLevel, setNotifySnackbarLevel] = useState<ENotifyLevel>(ENotifyLevel.INFO)
    //const [notifications, setNotifications] = useState<INotification[]>([])
    const [notificationMenuAnchorParent, setNotificationMenuAnchorParent] = useState<null | HTMLElement>(null)
    const notifications = useRef<INotification[]>([])
    const [resourceSelected, setResourceSelected] = useState<IResourceSelected|undefined>(undefined)
    const [pluginVersion, setPluginVersion] = useState(0)

    const pluginVersionsRef = useRef<Map<string, number>>(new Map())

    // The DCEs, before anything that may consume them (plan: plans/completed/dce/PRD.md, RF7). The loading itself
    // lives in tools/DceLoader, because the configuration dialog awaits the very same promise.
    const ensureDces = (): Promise<void> => ensureDcesLoaded(backendUrl, accessString)

    // 'version' makes the URL cacheable (tools/frontScriptUrl); without it, a fresh download
    const loadPluginFront = async (id: string, version?: string): Promise<void> => {
        // RF7: the DCEs first, always. A plugin may call getDce() while its script is being evaluated.
        await ensureDces()
        let done: () => void = () => {}
        const p = new Promise<void>(r => { done = r })
        const existing = document.getElementById(`kwirth-plugin-${id}`)
        if (existing) existing.remove()
        const script = document.createElement('script')
        script.id = `kwirth-plugin-${id}`
        script.src = frontScriptUrl(`${backendUrl}/core/plugins/${id}/front`, version)
        script.onload = () => {
            const PluginChannel = window.__kwirth_plugins__?.[id]
            if (PluginChannel) {
                for (const tab of tabs.current) {
                    if (tab.channel.channelId === id) {
                        const refreshed = createChannelInstance(PluginChannel as TChannelConstructor)
                        if (refreshed) tab.channel = refreshed
                    }
                }
                setFrontChannels(prev => {
                    const next = new Map(prev).set(id, PluginChannel as TChannelConstructor)
                    frontChannelsRef.current = next
                    for (const tab of tabs.current) {
                        if (tab.channel.requirements.frontChannels) {
                            tab.channelObject.frontChannels = next
                        }
                    }
                    return next
                })
                setPluginVersion(v => v + 1)
                setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
            }
            done()
        }
        script.onerror = () => done()
        document.head.appendChild(script)
        return p
    }

    const unloadPluginFront = (id: string) => {
        const script = document.getElementById(`kwirth-plugin-${id}`)
        if (script) script.remove()
        pluginVersionsRef.current.delete(id)
        setFrontChannels(prev => {
            const next = new Map(prev)
            next.delete(id)
            frontChannelsRef.current = next
            for (const tab of tabs.current) {
                if (tab.channel.requirements.frontChannels) {
                    tab.channelObject.frontChannels = next
                }
            }
            return next
        })
        setPluginVersion(v => v + 1)
    }

    // The DCEs first, as with the plugins (RF7). The signature stays synchronous: the callers only ask
    // for it to be loaded, and the 'onload' they pass is what tells them it is there.
    // 'version' makes the URL cacheable (tools/frontScriptUrl); without it, a fresh download
    const loadThemeFront = (id: string, onload?: () => void, version?: string) => { void ensureDces().then(() => loadThemeFrontNow(id, onload, version)) }

    const loadThemeFrontNow = (id: string, onload?: () => void, version?: string) => {
        const existing = document.getElementById(`kwirth-theme-${id}`)
        if (existing) existing.remove()
        const script = document.createElement('script')
        script.id = `kwirth-theme-${id}`
        script.src = frontScriptUrl(`${backendUrl}/core/themes/${id}/front`, version)
        script.onload = () => {
            console.log(`[themes] loaded theme front: ${id}`)
            setThemeScriptsVersion(v => v + 1)
            if (onload) onload()
        }
        script.onerror = () => {
            console.log(`[themes] failed to load theme front: ${id}`)
            setThemeReady(true)
        }
        document.head.appendChild(script)
    }

    const loadHomepageFront = (id: string, onload?: () => void, version?: string) => { void ensureDces().then(() => loadHomepageFrontNow(id, onload, version)) }

    const loadHomepageFrontNow = (id: string, onload?: () => void, version?: string) => {
        const existing = document.getElementById(`kwirth-homepage-${id}`)
        if (existing) existing.remove()
        const script = document.createElement('script')
        script.id = `kwirth-homepage-${id}`
        script.src = frontScriptUrl(`${backendUrl}/core/homepages/${id}/front`, version)
        if (onload) script.onload = onload
        document.head.appendChild(script)
    }

    const unloadHomepageFront = (id: string) => {
        const script = document.getElementById(`kwirth-homepage-${id}`)
        if (script) script.remove()
        if (window.__kwirth_homepages__) delete window.__kwirth_homepages__[id]
        if (activeHomepageId === id) setActiveHomepageId(undefined)
    }

    const unloadThemeFront = (id: string) => {
        const script = document.getElementById(`kwirth-theme-${id}`)
        if (script) script.remove()
        if (window.__kwirth_themes__) delete window.__kwirth_themes__[id]
        if (activeThemeName === id) setActiveThemeName(undefined)
    }

    /*
        Installing a theme or a homepage changes TWO things, and until now only one was done: its front
        was loaded hot, but the LIST of installed ones was read only on login. That list feeds the User
        Settings dropdown, so a freshly installed theme did not show up there until logging in again. It
        is re-read on both paths that install and uninstall: the extension manager and the pack one.
    */
    const refreshInstalledThemes = () => {
        fetch(`${backendUrl}/core/themes`, addGetAuthorization(accessString))
            .then(r => r.json())
            .then((themes: { id: string, name: string, displayName?: string }[]) => setInstalledThemes(themes))
            .catch(err => console.log(`[themes] failed to refresh installed themes: ${err}`))
    }

    const refreshInstalledHomepages = () => {
        fetch(`${backendUrl}/core/homepages`, addGetAuthorization(accessString))
            .then(r => r.json())
            .then((homepages: { id: string, name: string, displayName?: string }[]) => setInstalledHomepages(homepages))
            .catch(err => console.log(`[homepages] failed to refresh installed homepages: ${err}`))
    }

    /*
        Persistence for the extension manager's two plugin selectors. Each control used to fend for
        itself inside its own descriptor; now the generic one paints the control and the session (which
        is the one holding accessString) takes care of reading and writing.
    */
    const saveThemeAssignments = async (a: Record<string, string>) => {
        const res = await fetch(`${backendUrl}/core/themes/assignments`, addPutAuthorization(accessString, JSON.stringify(a)))
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
    }

    const loadIdpInstances = async () => {
        const res = await fetch(`${backendUrl}/core/idps/instances`, addGetAuthorization(accessString))
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return await res.json()
    }

    const onThemeInstalled = (id: string) => { loadThemeFront(id); refreshInstalledThemes() }
    const onThemeUninstalled = (id: string) => { unloadThemeFront(id); refreshInstalledThemes() }
    const onHomepageInstalled = (id: string) => { loadHomepageFront(id); refreshInstalledHomepages() }
    const onHomepageUninstalled = (id: string) => { unloadHomepageFront(id); refreshInstalledHomepages() }

    useEffect(() => {
        const ids = Array.from(frontChannels.keys())
        if (ids.length === 0) return
        let intervalId: ReturnType<typeof setInterval> | undefined

        const initAndPoll = async () => {
            const devIds: string[] = []
            for (const id of ids) {
                try {
                    const res = await fetch(`${backendUrl}/core/plugins/${id}/version`, { headers: { 'X-Kwirth-App': 'true' } })
                    if (!res.ok) continue
                    const { dev, version } = await res.json()
                    if (dev) { devIds.push(id); pluginVersionsRef.current.set(id, version) }
                } catch {}
            }
            if (devIds.length === 0) return
            intervalId = setInterval(async () => {
                for (const id of devIds) {
                    try {
                        const res = await fetch(`${backendUrlRef.current}/core/plugins/${id}/version`, { headers: { 'X-Kwirth-App': 'true' } })
                        if (!res.ok) continue
                        const { version } = await res.json()
                        const prev = pluginVersionsRef.current.get(id)
                        if (prev !== undefined && prev !== version) {
                            pluginVersionsRef.current.set(id, version)
                            loadPluginFront(id)
                        }
                    } catch {}
                }
            }, 2000)
        }

        initAndPoll()
        return () => { if (intervalId) clearInterval(intervalId) }
    }, [frontChannels])

    useEffect(() => {
        if (pluginVersion === 0) return
        const cluster = clusters?.find(c => c.name === selectedClusterName)
        if (!cluster) return
        readClusterInfo(cluster, notify).then(() => {
            // the home's channels may have changed with the plugin: so may the routing of the proxied entries
            if (cluster.home) applyHomeRouting(cluster)
            setUsablechannels(cluster)
        })
    }, [pluginVersion])


    useEffect(() => {
        const previousFocus = document.activeElement as HTMLElement

        const handleKeyDown = (event: KeyboardEvent) => {
            /*
                Ctrl+Shift+Enter, the same on Windows and Linux. Not Ctrl+Shift+F11: GNOME grabs it before the
                browser sees it. This one is taken by neither desktop nor by Chrome/Edge/Firefox while the page
                has the focus (they only use it in the address bar), and CodeMirror binds Ctrl+Enter, not this.
                Listened to in the capture phase, so a focused xterm or editor does not swallow it first.
            */
            if (event.key === 'Enter' && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey) {
                event.stopPropagation()
                event.preventDefault()
                setFullscreenTab( (prev) => {
                    if (prev!==undefined) {
                        if (!canExitFullscreenRef.current) return prev
                        return undefined
                    }
                    else {
                        if (selectedTab.current && selectedTab.current.channelStarted) return selectedTab.current
                    }
                })
            }
        }

        window.addEventListener('keydown', handleKeyDown, true)
        return () => {
            window.removeEventListener('keydown', handleKeyDown, true)
            previousFocus?.focus()
        }
    }, [])

    useEffect ( () => {
        // only when user logs on / off
        if (!logged || !backendUrl) return

        getClusters()
        const settingsLoaded = readLoggedUserSettings()

        /*
            load front.js for already-installed plugins, THE STARTUP CHANNEL'S ONE FIRST.

            The initial tab is not created until its channel is registered (see the 'user.startChannel'
            effect), so what the user is waiting for while staring at an empty screen is a single bundle:
            theirs. Loading them all at once made that bundle compete with the rest for the six
            connections the browser opens per host, and with a dozen plugins installed it could fall into
            the last batch.

            Measured with thirteen plugins: the tab appeared after 9.3 s, exactly when the last one
            finished downloading. Bringing it forward, the rest goes on loading behind with nobody
            watching and waiting for it.
        */
        fetch(`${backendUrl}/core/plugins`, addGetAuthorization(accessString))
            .then(r => r.json())
            .then(async (plugins: { id: string, version?: string }[]) => {
                const arranque = plugins.find(p => p.id === user?.startChannel)
                // With no startup channel there is nothing to prioritise: they all load at once, as always.
                // By version: from the second login on they come from the browser's cache.
                if (arranque) await loadPluginFront(arranque.id, arranque.version)
                await Promise.all(plugins.filter(p => p.id !== arranque?.id).map(p => loadPluginFront(p.id, p.version)))
            })
            .catch(err => console.log(`[plugins] failed to load installed plugins: ${err}`))
            .finally(() => setPluginsLoaded(true))

        // load front.js for already-installed themes
        fetch(`${backendUrl}/core/themes`, addGetAuthorization(accessString))
            .then(r => r.json())
            .then((themes: { id: string, name: string, displayName?: string, version?: string }[]) => {
                setInstalledThemes(themes)
                const savedTheme = localStorage.getItem('kwirth.theme')
                console.log(`[themes] installed themes: [${themes.map(t => t.id).join(', ')}], saved theme: ${savedTheme ?? 'none'}`)
                const activeFound = savedTheme && themes.some(t => t.id === savedTheme)
                themes.forEach(t => {
                    const isActive = t.id === savedTheme
                    loadThemeFront(t.id, isActive ? () => { setActiveThemeName(t.id); setThemeReady(true) } : undefined, t.version)
                })
                if (!savedTheme || !activeFound) {
                    console.log(`[themes] no active theme to load — marking ready`)
                    setThemeReady(true)
                }
            })
            .catch(err => { console.log(`[themes] failed to load installed themes: ${err}`); setThemeReady(true) })

        fetch(`${backendUrl}/core/themes/assignments`, addGetAuthorization(accessString))
            .then(r => r.json())
            .then((a: Record<string, string>) => setThemeAssignments(a))
            .catch(() => {})

        // load front.js for already-installed homepages, restoring active homepage from localStorage
        fetch(`${backendUrl}/core/homepages`, addGetAuthorization(accessString))
            .then(r => r.json())
            .then((homepages: { id: string, name: string, displayName?: string, version?: string }[]) => {
                setInstalledHomepages(homepages)
                const savedHomepage = localStorage.getItem('kwirth.homepage')
                if (savedHomepage && !homepages.some(h => h.id === savedHomepage)) localStorage.removeItem('kwirth.homepage')
                homepages.forEach(h => {
                    const isActive = h.id === savedHomepage
                    loadHomepageFront(h.id, isActive ? () => setActiveHomepageId(h.id) : undefined, h.version)
                })
            })
            .catch(err => console.log(`[homepages] failed to load installed homepages: ${err}`))

        // check for extension updates, unless the user turned the check off in settings.
        // We wait for the settings to load: in web mode they are read with a fetch, so without the await
        // the flag would be evaluated against the default values.
        const checkExtensionUpdates = async () => {
            await settingsLoaded
            if (userSettingsRef.current?.checkExtensionUpdates === false) return
            // The back end resolves the catalogue (/core/marketplace/<type>): it arrives already filtered
            // by type and with the marketplace precedence applied. That matters here: if a private
            // marketplace publishes its own 'log', the comparison has to be against ITS versions and not
            // against the public 'log'. idp connectors do not hang off /core, they have their own router.
            const ENDPOINTS: Record<string, string> = {
                [EExtensionType.PLUGIN]:   `${backendUrl}/core/plugins`,
                [EExtensionType.SENDER]:   `${backendUrl}/core/senders`,
                [EExtensionType.PROVIDER]: `${backendUrl}/core/providers`,
                [EExtensionType.THEME]:    `${backendUrl}/core/themes`,
                [EExtensionType.HOMEPAGE]: `${backendUrl}/core/homepages`,
                [EExtensionType.WEBHOOK]:  `${backendUrl}/core/webhooks`,
                [EExtensionType.LOGIN]:    `${backendUrl}/core/logins`,
                [EExtensionType.PACK]:     `${backendUrl}/core/packs`,
                [EExtensionType.DOCS]:     `${backendUrl}/core/docs`,
                [EExtensionType.IDP]:      `${backendUrl}/core/idps`,
                [EExtensionType.AITOOLSET]: `${backendUrl}/core/aitoolsets`,
                [EExtensionType.DCE]:      `${backendUrl}/core/dces`,
                [EExtensionType.ROUTER]:   `${backendUrl}/core/routers`,
            }
            // Coming in through a login extension is a NARROW door: the user lands on a specific login's
            // page and goes straight to its channel, with no marketplace and usually with no Kwirth beyond
            // that one. Listing there that there is a new version of the corporate theme or of a sender is
            // of no use to them, so the notice is limited to what is theirs: the login itself and the
            // plugin it redirects to (if it redirects). The startup channel IS the plugin's id (see the
            // poll of /core/plugins/<channelId>/version).
            const relevantForLoginExt = (type: EExtensionType, id: string): boolean => {
                if (!loginExtSlug) return true
                switch (type) {
                    case EExtensionType.LOGIN:
                        return id === loginExtSlug
                    case EExtensionType.PLUGIN:
                        return user?.startChannel !== undefined && id === user.startChannel
                    default:
                        return false
                }
            }
            try {
                /*
                    with a login extension only the two types that can appear in the notice are queried

                    Types with no endpoint are skipped. The loop walks the whole enum, so a type added
                    there and forgotten here used to end up as fetch(undefined) -- the browser asking
                    for the literal string "undefined" relative to the front, a 404 on every login.
                    The catch below swallowed it, so the only visible trace was a red line in the
                    console, while that type silently never got its update check. It happened with
                    aitoolset, and the enum will keep growing.
                */
                const allTypes = loginExtSlug ? [EExtensionType.LOGIN, EExtensionType.PLUGIN] : Object.values(EExtensionType)
                const types = allTypes.filter(t => ENDPOINTS[t])
                const [catalogs, installeds] = await Promise.all([
                    Promise.all(types.map(t => fetch(`${backendUrl}/core/marketplace/${t}`, addGetAuthorization(accessString)).then(r => r.ok ? r.json() : []).catch(() => []))),
                    Promise.all(types.map(t => fetch(ENDPOINTS[t], addGetAuthorization(accessString)).then(r => r.ok ? r.json() : []).catch(() => [])))
                ])
                const updates: string[] = []
                types.forEach((type, i) => {
                    const catalog: IMarketplaceEntry[] = catalogs[i]
                    const installed: { id: string, version: string, installedFrom?: string }[] = installeds[i]
                    // an endpoint that does not return an array must not bring down the check of the other types
                    if (!Array.isArray(catalog) || !Array.isArray(installed)) return
                    for (const inst of installed) {
                        if (inst.installedFrom === 'dev') continue
                        // bundled connectors (idp) carry no version and are not updatable
                        if (!inst.version) continue
                        if (!relevantForLoginExt(type, inst.id)) continue
                        const latest = catalog.filter(m => m.id === inst.id).map(m => m.version).sort((a, b) => versionGreaterThan(a, b) ? -1 : 1)[0]
                        if (latest && versionGreaterThan(latest, inst.version)) updates.push(`${type} ${inst.id} ${inst.version}→${latest}`)
                    }
                })
                /*
                    INFO, not WARNING. Nothing is wrong: an extension having a newer version in the
                    catalogue is news, not an incident, and there is nothing to attend to. Shouting it
                    as a warning next to the ones that DO need attention is how a warning stops being
                    read — and this one shows up on every single login.
                */
                if (updates.length > 0) notify(undefined, ENotifyLevel.INFO, `Updates available: ${updates.join(', ')}`)
            } catch {}
        }

        /*
            The check does NOT block the render —there is no await— but it fired its 20 requests
            (catalogue and installed, one of each per extension type) exactly while the front end is
            downloading the plugins' bundles, which is what it needs in order to paint.

            Measured on a real startup: 146 requests, 34 in flight AT ONCE against a limit of 6
            connections per host, and the plugin bundles taking 700-900 ms competing with these. What is
            seen from outside is that the home is slow to respond "until the notice comes up", when in
            fact the notice is merely the end of the storm.

            Knowing there is a new version is in no hurry at all, so it waits for the browser to be idle.
            The timeout is the ceiling: if calm never comes, it is done anyway after 10 s.
        */
        if (window.requestIdleCallback) window.requestIdleCallback(() => { checkExtensionUpdates() }, { timeout: 10000 })
        else setTimeout(() => { checkExtensionUpdates() }, 5000)

        /*
            If the core's previous container went away, warn: the log that explains it is in the About,
            and only for as long as the kubelet keeps it.

            It is an ERROR, not a warning: the core restarting on its own is not a minor incident, and
            what explains it EXPIRES —the kubelet rotates that log and a rollout takes it away— so
            whoever sees it has to go and look now. That is why the text gives the exact path to the
            lines instead of mentioning the About in passing: whoever receives the notice has no reason
            to know that button exists.

            The notice is given ONCE per restart, not on every reload of the SPA: the timestamp of that
            death is remembered, and it does not change until there is another one. Without that, someone
            opening Kwirth ten times a day would see ten notices of the same restart and stop reading them.
        */
        const checkPreviousContainer = async () => {
            if (!hasAdminScope()) return
            try {
                const response = await fetch(`${backendUrl}/managekwirth/previouslog`, addGetAuthorization(accessString))
                if (!response.ok) return
                const previous = await response.json() as IPreviousLogNotice
                // with no restart there is nothing to tell; with a restart there IS, even when the exit was
                // clean: the core does not restart for the fun of it, and the previous log is the only
                // thing that explains it
                if (!previous.restarted) return
                const seenKey = 'kwirth.previouslog.notified'
                const stamp = previous.termination?.finishedAt ?? ''
                if (localStorage.getItem(seenKey) === stamp) return
                localStorage.setItem(seenKey, stamp)
                const reason = previous.termination?.reason ? ` (${previous.termination.reason})` : ''
                const lineas = previous.lines?.length ?? 0
                const donde = lineas > 0
                    ? `Its last ${lineas} log lines are available in the Status channel, "Previous log" tab.`
                    : 'Its log is no longer available (the kubelet has already rotated it).'
                /*
                    A SIGTERM that was attended to exits with 0, which is exactly what happens when the
                    kubelet stops this container: saying "abnormal exit: code 0" would be lying, and
                    whoever read it would stop trusting the notice. But the notice is given ANYWAY,
                    because what matters is that the core restarted, not how clean the exit was.
                */
                const salida = previous.abnormal
                    ? `after an abnormal exit: code ${previous.termination?.exitCode}${reason}`
                    : `after a clean exit: code ${previous.termination?.exitCode}${reason}`
                notify(undefined, ENotifyLevel.ERROR, `Kwirth restarted ${salida}. ${donde}`)
            } catch {}
        }
        checkPreviousContainer()

        // RF6 (signup): an admin logging in is told there are people waiting for access. On EVERY login
        // while they wait — a request nobody looks at is a person locked out.
        const checkPendingSignups = async () => {
            if (!hasAdminScope()) return
            try {
                const response = await fetch(`${backendUrl}/core/signups`, addGetAuthorization(accessString))
                if (!response.ok) return
                const pending = (await response.json() as ISignupRequest[]).filter(r => r.status === ESignupStatus.PENDING).length
                if (pending === 0) return
                notify(undefined, ENotifyLevel.WARNING, `${pending} access request${pending === 1 ? ' is' : 's are'} waiting for approval. Review ${pending === 1 ? 'it' : 'them'} in User security.`)
            } catch {}
        }
        checkPendingSignups()


        // load user tabs
        const uid = user?.id ?? ''
        let lastTabs = localStorage.getItem(`lastTabs.${uid}`)
        if (lastTabs)
            setLastTabs(JSON.parse(lastTabs))
        else
            setLastTabs(DEFAULTLASTTABS)
        let favTabs = localStorage.getItem(`favTabs.${uid}`)
        if (favTabs) setFavTabs(JSON.parse(favTabs))

        // load user Workspaces
        let lastWorkspaces = localStorage.getItem(`lastWorkspaces.${uid}`)
        if (lastWorkspaces)
            setLastWorkspaces(JSON.parse(lastWorkspaces))
        else
            setLastWorkspaces([])
        let favWorkspaces = localStorage.getItem(`favWorkspaces.${uid}`)
        if (favWorkspaces) setFavWorkspaces(JSON.parse(favWorkspaces))
        // In a remote tab the url is renewed every few minutes (a route ticket) and the session is the same: nothing starts again
    },[logged, props.remote ? '' : backendUrl])

    // Scopes string of a stored cluster's access key (empty if missing/malformed) — so channels can validate
    // their own scope (e.g. Agora needs agora$read) without seeing the whole key.
    const clusterResources = (accessString?: string): string => {
        try { return accessKeyDeserialize(accessString ?? '')?.resources ?? '' }
        catch { return '' }
    }

    useEffect( () => {
        clustersRef.current = clusters
        // the clusters a tab is told about: the ones the user switched off are not among them
        const summary = clusters.filter(c => c.inUse !== false).map(c => ({ name: c.name, home: !!c.home, reachable: c.home ? true : !!c.enabled, resources: clusterResources(c.accessString) }))
        console.log(`[fedtrace][clusters] summary pushed to tabs: ${JSON.stringify(summary)} (total=${clusters.length}, home=${clusters.filter(c => c.home).length})`)
        tabs.current.forEach(tab => {
            if (tab.channel.requirements.clusterManagement) tab.channelObject.clusters = summary
            if (tab.channel.requirements.multiCluster) tab.channelObject.getClusters = () => clustersRef.current.map(c => ({ name: c.name, url: clusterBaseUrl(c), accessString: c.accessString, home: !!c.home, id: c.id, route: c.route }))
        })
        let c = clusters.find(c => c.home)
        if (c) onChangeCluster(c.name)
    }, [clusters])

    useEffect( () => {
        if (!logged || !user?.startChannel || clusters.length === 0 || autoStartedRef.current) return
        const srcCluster = clusters.find(c => c.home)
        if (!srcCluster) return   // el cluster home aún no está listo; el effect re-corre al cambiar clusters
        if (!frontChannels.has(user.startChannel)) {
            // the channel (a plugin's, say) is not registered yet: we wait for it to load (the effect
            // re-runs on every setFrontChannels). We only give up → home once the plugin loading has
            // finished and the channel still does not exist (an invalid startChannel, or no access).
            if (pluginsLoaded) { autoStartedRef.current = true; setAutoStartPending(false) }
            return
        }
        autoStartedRef.current = true
        populateTabObject(user, user.startChannel, user.startChannel, srcCluster,
            (user.startView as EInstanceConfigView) ?? EInstanceConfigView.CLUSTER,
            user.startNamespace ?? '',
            user.startGroup ?? '',
            user.startPod ?? '',
            user.startContainer ?? '',
            true, true, { config: undefined, instanceConfig: undefined })
            .then(waitTabStarted)
            .catch(err => console.log(`[startup] could not open '${user.startChannel}': ${err}`))
            .finally(() => setAutoStartPending(false))
    }, [clusters, user, frontChannels, pluginsLoaded])

    useEffect(() => {
        tabs.current.forEach(tab => {
            if (tab.channel.requirements.backChannels) tab.channelObject.backChannels = backChannels
        })
    }, [backChannels])

    const toggleColorMode = () => {
        setMode((prevMode) => (prevMode === 'light' ? 'dark' : 'light'))
    }

    const onNotifySnackbarClose = (event: React.SyntheticEvent | Event | null, reason?: SnackbarCloseReason) => {
        if (reason === 'clickaway') return
        setNotifySnackbarOpen(false)
    }

    const notify = (channelId:string|undefined, level:ENotifyLevel, message:string) => {
        setNotifySnackbarMessage(message)
        setNotifySnackbarLevel(level)
        setNotifySnackbarOpen(true)
        notifications.current.push({ timestamp: new Date(), level, text: message, channelId })
        setRefresh(Math.random())
    }

    const fillTabSummary = async (tab:ITabSummary) => {
        let namespacesArray:string[] = []
        if (tab.channelObject.clusterName === '$cluster') {
            if (props.isDesktop)
                tab.channelObject.clusterName = 'inElectron'
            else
                tab.channelObject.clusterName = 'inCluster'
        }
        let allClusterPodsArray = (await (await fetch(`${backendUrl}/config/pod`, addGetAuthorization(accessString))).json())

        if (tab.channelObject.namespace==='*all' || tab.channelObject.group==='*all'|| tab.channelObject.pod==='*all'|| tab.channelObject.container==='*all') {
            namespacesArray = [...new Set<string>(allClusterPodsArray.map((p: any) => p.namespace))]
            tab.channelObject.namespace = namespacesArray.join(',')
        }
    
        let controllersArray = []
        if (tab.channelObject.group==='*all') {
            for (let namespace of namespacesArray) {
                let data = allClusterPodsArray.filter((p:any) => p.namespace===namespace).map((p:any) => {return { name:p.controllerName, type:p.controllerType}})
                data = data.map ( (g:any) => ({ ...g, namespace }))
                controllersArray.push(...data)
            }
            tab.channelObject.group = controllersArray.slice(0, 5).map(g => g.type+'+'+g.name).join(',')
        }
    
        let podsArray:any[] = []
        if (tab.channelObject.pod==='*all' || tab.channelObject.container==='*all') {
            for (let controller of controllersArray.filter(g => g.type!=='Deployment')) {
                let data = allClusterPodsArray.filter((p:any) => p.namespace===controller.namespace && p.controllerName===controller.name && p.controllerType===controller.type).map((c:any) => c.name)
                data = data.map ((name:string) => ({ name, namespace:controller.namespace}))
                podsArray.push (...data)
            }
            if (tab.channelObject.pod==='*all') {
                tab.channelObject.pod = podsArray.slice(0, 5).map(pod => pod.name).join(',')
            }
        }
    
        let containersArray:string[] = []
        if (tab.channelObject.container==='*all') {
            for (let pod of podsArray) {
                let data = allClusterPodsArray.filter((p:any) => p.namespace===pod.namespace && p.name===pod.name).map((p:any) => p.containers)
                data = data.map( (c:string) => pod.name+'+'+c)
                containersArray.push (...(data as string[]))
            }
            tab.channelObject.container = containersArray.slice(0, 5).join(',')
        }
    }

    /*
        Proxied cluster-list entries resolve against THIS core and the ROUTERS it announces (KwirthData.routers),
        so the routing comes from the home cluster: at startup, and again every time the home is re-read (a router
        may have been installed or removed since). Only when it CHANGES: the session's route ticket is asked for
        again (the entries waiting for it are read when it comes), and the proxied entries are read again, so they
        follow the change (one whose ticket has not come yet just waits).
    */
    const applyHomeRouting = (home: Cluster) => {
        if (!home.kwirthData) return
        if (!setClusterRouting(home.url, home.kwirthData.routers)) return
        const refresh = () => setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
        startRouteTickets(home, () => {
            for (const c of clustersRef.current) {
                if (c.route && !c.enabled && c.inUse !== false) readClusterInfo(c, notify).then(refresh)
            }
        })
        for (const c of clustersRef.current) {
            if (c.route && c.inUse !== false) readClusterInfo(c, notify).then(refresh)
        }
    }

    /*
        The cluster selector was opened: every entry in use (the home is this Kwirth) is checked again, so a grey
        one whose tunnel came up turns usable, and one that stopped answering turns grey (recheckCluster).
    */
    const recheckClusters = () => {
        const refresh = () => setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
        for (const c of clustersRef.current) {
            if (c.home || c.inUse === false) continue
            recheckCluster(c).then(changed => { if (changed) refresh() })
        }
    }

    // The home is read again and its routing applied: after the Routers manager, a router may have come or gone
    const refreshHomeRouting = async (): Promise<void> => {
        const home = clustersRef.current.find(c => c.home)
        if (!home) return
        await readClusterInfo(home, notify)
        applyHomeRouting(home)
    }

    const loadSourceCluster = async (url:string, myAccessString:string) : Promise<Cluster|undefined> => {
        let response = await fetch(`${url}/config/info`, addGetAuthorization(myAccessString))
        let srcCluster = new Cluster()
        srcCluster.kwirthData = await response.json() as KwirthData
        if (!srcCluster.kwirthData) {
            console.log('No KwirthData received from source cluster')
            return
        }
        let responseCluster = await fetch(`${url}/config/cluster`, addGetAuthorization(myAccessString))
        srcCluster.clusterInfo = await responseCluster.json() as IClusterInfo
        srcCluster.id = srcCluster.clusterInfo.id

        srcCluster.name = srcCluster.kwirthData.clusterName
        srcCluster.url = url
        srcCluster.accessString = myAccessString
        srcCluster.home = true
        srcCluster.enabled = true
        // in a remote tab there is no cluster list, so nothing to route: the remote's routers are its own
        if (!props.remote) applyHomeRouting(srcCluster)
        let srcMetricsRequired = Array.from(srcCluster.kwirthData.channels).reduce( (prev, current) => { return prev || current.metrics}, false)
        if (srcMetricsRequired) getMetricsNames(srcCluster)
        return srcCluster
    }

    const getClusters = async () => {
        // get current cluster
        try {
            let srcCluster = await loadSourceCluster(backendUrl, accessString)
            if (!srcCluster || !srcCluster.kwirthData) {
                setMsgBox(MsgBoxOkError('Kwirth start', 'Could not get source cluster info, so you will back to login page for starting again (... and trying to get more luck)', setMsgBox,  (b:MsgBoxButtons) => {
                    setLogged(false)
                }))
                return
            }
            if (versionGreaterThan(srcCluster.kwirthData.version, srcCluster.kwirthData.lastVersion)) {
                setInitialMessage(`You have Kwirth version ${srcCluster.kwirthData.version} installed. A new version is available (${srcCluster.kwirthData.version}), it is recommended to update your Kwirth deployment. If you're a Kwirth admin and you're using 'latest' tag, you can update Kwirth from the main menu.`)
            }

            // get previously configured clusters
            let clusterList:Cluster[]=[]
            if (!props.isDesktop && !props.remote) {
                let response = await fetch (`${backendUrl}/store/${user?.id}/clusters/list`, addGetAuthorization(accessString))
                if (response.status===200) {
                    /*
                        What the store gives back is plain JSON, not Clusters: a Map comes back as {}. The
                        metrics list is runtime data (getMetricsNames fills it), so every entry starts with an
                        EMPTY Map — a metrics channel opened on an entry whose list was never read (no
                        Kubernetes, unreachable, a route still waiting) got {} and broke on .keys().
                    */
                    const stored = JSON.parse (await response.json()) as Cluster[]
                    clusterList = stored
                        .filter (c => c.name !== srcCluster!.name)
                        .map (c => Object.assign(new Cluster(), c, { metricsList: new Map<string, MetricDefinition>() }))
                    clustersLoadedRef.current = true
                }
                /*
                    🔴 404 = la clave no existe todavía (nadie ha guardado clusters). Es una lista vacía
                    legítima y se puede escribir encima. CUALQUIER OTRA COSA es "no he podido leer", y
                    entonces NO se puede guardar: cerrar Manage clusters escribe la lista ENTERA, así que
                    guardar desde una memoria que nunca se llenó BORRA lo que hubiera.

                    Pasó en dev el 2026-10-09: al reiniciar, el front cargó antes de que el back estuviera
                    listo, el GET falló, se quedó con el home solo —sin decir nada— y al abrir y cerrar el
                    diálogo se llevó por delante cuatro clusters con sus API keys. Leer mal es recuperable;
                    leer mal y escribir encima, no.
                */
                else if (response.status===404) clustersLoadedRef.current = true
                else {
                    clustersLoadedRef.current = false
                    notify(undefined, ENotifyLevel.ERROR, `Your cluster list could not be loaded (HTTP ${response.status}). It is NOT lost: changes are disabled until it loads — reload the page`)
                }
            }
            else clustersLoadedRef.current = true

            // an entry the user switched off (inUse false) is not read: nothing reaches out to a cluster nobody uses
            for (let cluster of clusterList.filter(c => c.inUse !== false)) {
                readClusterInfo(cluster, notify).then( () => { setChannelMessageAction({action : EChannelRefreshAction.REFRESH}) })
            }
            clusterList.push(srcCluster)
            console.log(`[fedtrace][clusters] getClusters: home srcCluster name='${srcCluster.name}' home=${srcCluster.home} | full list: ${JSON.stringify(clusterList.map(c => ({ name: c.name, home: !!c.home })))}`)
            setClusters(clusterList)
            setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        }
        catch (err) {
            notify(undefined, ENotifyLevel.ERROR, 'Cannot build clusters list: '+err)
        }
    }

    const readLoggedUserSettings = async () => {
        if (props.isDesktop) {
            let settingsStr = localStorage.getItem('settingsGeneral')
            if (settingsStr) {
                userSettingsRef.current = JSON.parse(settingsStr) as Settings
                return
            }
        }
        // a remote tab has no user of that Kwirth behind it: it works with the defaults and saves nothing
        else if (!props.remote) {
            let resp = await fetch (`${backendUrl}/store/${user?.id}/settings/general`, addGetAuthorization(accessString))
            if (resp.status===200) {
                let json=await resp.json()
                if (json) {
                    userSettingsRef.current = JSON.parse(json) as Settings
                    return
                }
            }
        }
        userSettingsRef.current = { channelSettings: [], keepAliveInterval: 30, channelUserPreferences:[], checkExtensionUpdates: true }
    }

    const writeLoggedUserSettings = async (user:IUser) => {
        if (user) {
            if (props.isDesktop) {
                localStorage.setItem('settingsGeneral', JSON.stringify(userSettingsRef.current))
            }
            else if (!props.remote) {
                let payload = JSON.stringify(userSettingsRef.current)
                fetch (`${backendUrl}/store/${user.id}/settings/general`, addPostAuthorization(accessString, payload))
            }
        }
        else {
            console.log('No user specified on writing logged user settings')
        }
    }

    const setUsablechannels = (cluster:Cluster) => {
        if (cluster && cluster.kwirthData) {
            let usableChannels = [...cluster.kwirthData.channels]
            usableChannels = usableChannels.filter(c => {
                if (!Array.from(frontChannels.keys()).includes(c.id)) return false
                // 'single' channels announced as remote are shown too (Agora & co.). If no in-cluster Kwirth
                // hosts it, the ADD handler explains how to connect it; WS routing to the host is set in
                // populateTabObject (its first consumer is Agora).
                return true
            })
            // a channel that needs nothing from the cluster's back end is offered as long as it is installed HERE
            if (!cluster.home) {
                const own = clustersRef.current.find(c => c.home)?.kwirthData?.channels ?? []
                for (const channel of own) {
                    if (frontRequirementsOf(channel.id)?.frontOnly && !usableChannels.some(c => c.id === channel.id)) usableChannels.push(channel)
                }
            }
            setBackChannels(usableChannels)
        }
    }

    /** What an installed channel's front asks for; undefined when its front is not loaded. */
    const frontRequirementsOf = (channelId: string): IChannelRequirements | undefined =>
        createChannelInstance(frontChannelsRef.current.get(channelId))?.requirements

    // A channel that opens another Kwirth has nothing to do on this very one, nor inside another remote tab
    const channelBlockedReason = (channelId: string, cluster: Cluster): string | undefined => {
        if (!frontRequirementsOf(channelId)?.remoteFront) return undefined
        if (props.remote) return 'not inside a remote tab'
        return cluster.home ? 'this is your own Kwirth' : undefined
    }

    const onChangeCluster = (clusterName:string) => {
        if (!clusters) return
        let cluster = clusters.find(c => c.name === clusterName)
        if (cluster && cluster.kwirthData) {
            setUsablechannels(cluster)
            setSelectedClusterName(clusterName)
        }
    }

    const startSocket = (tab:ITabObject, cluster:Cluster, fn: () => void) => {
        // A REMOTE (single, delegated) channel had its in-cluster host resolved into channelObject.clusterUrl by
        // populateTabObject; the framework socket must open there, not to the local cluster. Non-remote channels
        // leave clusterUrl = cluster.url (or unset) → same as before.
        tab.ws = new WebSocket(tab.channelObject?.clusterUrl ?? clusterBaseUrl(cluster))
        tab.ws.onopen = fn
    }

    /*
        The startup tab exists before its channel starts: that waits for the socket to open. Without this wait the
        spinner went away in between, and the channel's not-started screen, with its Start button, was seen for an
        instant on every connection. It ends when the socket fails too, and after STARTUP_TAB_WAIT_MS in any case.
    */
    const waitTabStarted = async (tab:ITabObject): Promise<void> => {
        const deadline = Date.now() + STARTUP_TAB_WAIT_MS
        while (!tab.channelStarted && tab.ws && tab.ws.readyState <= WebSocket.OPEN && Date.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 50))
        }
    }

    const onResourceSelectorAdd = async (selection:IResourceSelected, start:boolean, settings:any) : Promise<void> => {
        let cluster = clusters.find(c => c.name===selection.clusterName)
        if (!cluster || !user) {
            setMsgBox(MsgBoxOkError('Kwirth',`Cluster established at tab configuration ${selection.clusterName} does not exist.`, setMsgBox))
            return
        }

        // A 'single' channel announced REMOTE here is hosted by the in-cluster Kwirth of this cluster. If
        // that Kwirth is not connected, we cannot delegate — tell the user the situation and how to fix it.
        const channelData = cluster.kwirthData?.channels?.find(ch => ch.id === selection.channelId)
        if (channelData?.mode === EChannelMode.REMOTE && !resolveRemoteChannelHost(selection.channelId, cluster.clusterInfo?.id ?? '', clusters)) {
            setMsgBox(MsgBoxOkError('Channel runs in-cluster',
                `'${selection.channelId}' runs on the in-cluster Kwirth of cluster '${cluster.name}', which is not connected here. Connect that Kwirth (Manage clusters) to use this channel from this app.`,
                setMsgBox))
            return
        }

        if (frontChannels.has(selection.channelId)) {
           await populateTabObject(user, selection.name, selection.channelId, cluster, selection.view as EInstanceConfigView, selection.namespaces.join(','), selection.controllers.join(','), selection.pods.join(','), selection.containers.join(','), start, false, settings)
        }
        else {
            console.log(`Error, invalid channel: `, selection.channelId)
            setMsgBox(MsgBoxOkError('Add resource', `Channel '${selection.channelId}' is not supported`, setMsgBox))
        }
    }

    const readChannelUserPreferences = async (channelId:string) : Promise<any> => {
        let chanPref = userSettingsRef.current.channelUserPreferences?.find(c => c.channelId===channelId)
        if (chanPref) {
            return chanPref.data
        }
        else {
            console.log('Channel preferences are undefined')
            return undefined
        }
    }

    const writeChannelUserPreferences = async (user:IUser, channelId:string, data:any) : Promise<boolean> => {
        if (!userSettingsRef.current?.channelUserPreferences) userSettingsRef.current.channelUserPreferences = []

        let channelPreferences = userSettingsRef.current?.channelUserPreferences?.find(c => c.channelId===channelId)
        if (channelPreferences) {
            channelPreferences.data = data
        }
        else {
            userSettingsRef.current.channelUserPreferences.push ({ channelId, data })
        }
        await writeLoggedUserSettings(user)
        return true
    }

    const openManager = (type: EExtensionType) => {
        switch (type) {
            case EExtensionType.PLUGIN:   setShowPluginManagerDialog(true); break
            case EExtensionType.PROVIDER: setShowProviderManagerDialog(true); break
            case EExtensionType.SENDER:   setShowSenderManagerDialog(true); break
            case EExtensionType.WEBHOOK:  setShowWebhookManagerDialog(true); break
            case EExtensionType.THEME:    setShowThemeManagerDialog(true); break
            case EExtensionType.HOMEPAGE: setShowHomepageManagerDialog(true); break
            case EExtensionType.DOCS:     setShowDocsManagerDialog(true); break
        }
    }

    const populateTabObject = async (user:IUser, name:string, channelId:string, cluster:Cluster, view:EInstanceConfigView, namespaces:string, controllers:string, pods:string, containers:string, start:boolean, fullscreen: boolean, settings:any, tab?:ITabObject) : Promise<ITabObject> => {
        let newChannel = createChannelInstance(frontChannels.get(channelId))
        if (!newChannel) {
            throw 'Invalid channel instance'
        }
        let newTab:ITabObject = {
            id: crypto.randomUUID(),
            name: name,
            ws: undefined,
            keepAliveRef: undefined,
            reconnectRef: undefined,
            defaultTab: false,
            channel: newChannel,
            channelObject: {
                clusterName: cluster.name,
                instanceId: '',
                view: view as EInstanceConfigView,
                namespace: namespaces,
                group: controllers,
                pod: pods,
                container: containers,
                config: undefined,
                isDesktop: props.isDesktop,
                userName: user?.id,
                data: undefined,
                instanceConfig: undefined,
                channelId: newChannel.channelId
            },
            channelStarted: false,
            channelPaused: false,
            channelPending: false,
            headerEl: undefined
        }

        // For a 'single' channel announced REMOTE here, delegate to the in-cluster Kwirth that hosts it:
        // the WS (clusterUrl) + credential (accessString) point to that host, not the local (e.g. desktop) back.
        // Non-remote channels keep the selected cluster (host is undefined → falls back). clusterInfo/clusterName
        // stay the target cluster (same id).
        const channelMode = cluster.kwirthData?.channels?.find(ch => ch.id === channelId)?.mode
        const host = channelMode === EChannelMode.REMOTE ? resolveRemoteChannelHost(channelId, cluster.clusterInfo?.id ?? '', clusters) : undefined
        // live: read with the route ticket of the moment, not the one of when the tab was created (ClusterRouting)
        if (newTab.channel.requirements.clusterUrl) bindClusterUrl(newTab.channelObject, host ?? cluster)
        if (newTab.channel.requirements.clusterInfo) newTab.channelObject.clusterInfo = cluster.clusterInfo
        newTab.channelObject.kwirthVersion = cluster.kwirthData?.version   // the connected Kwirth's, for any plugin to show
        newTab.channelObject.appVersion = VERSION
        if (newTab.channel.requirements.accessString) newTab.channelObject.accessString = host?.accessString ?? cluster?.accessString
        if (newTab.channel.requirements.metrics) newTab.channelObject.metricsList = cluster.metricsList
        if (newTab.channel.requirements.frontChannels) newTab.channelObject.frontChannels = frontChannelsRef.current
        if (newTab.channel.requirements.backChannels) newTab.channelObject.backChannels = backChannels
        if (newTab.channel.requirements.notifier) newTab.channelObject.notify = notify
        if (newTab.channel.requirements.notifications) newTab.channelObject.notifications = notifications.current
        if (newTab.channel.requirements.palette) newTab.channelObject.setPalette = (palette:string) => setMode(palette as 'light'|'dark')
        if (newTab.channel.requirements.remoteFront) newTab.channelObject.remoteFront = createRemoteFront({
            cluster: () => clustersRef.current.find(c => c.name === newTab.channelObject.clusterName),
            mode: () => modeRef.current,
            signIn: target => new Promise<boolean>(resolve => setRemoteSignIn({ cluster: target, done: resolve })),
            links: remoteLinks.current
        })
        // The managers are the HOME's: on a tab of another cluster they would manage a Kwirth that is not the tab's (plans/remote, D6)
        if (newTab.channel.requirements.openManager && cluster.home) newTab.channelObject.openManager = openManager
        if (newTab.channel.requirements.multiCluster) {
            newTab.channelObject.getClusters = () => clustersRef.current.map(c => ({ name: c.name, url: clusterBaseUrl(c), accessString: c.accessString, home: !!c.home, id: c.id, route: c.route }))
            // Multi-cluster federation: it opens one WS per cluster (by name), starts it (START with ITS
            // accessKey) and delivers messages through onMessage(uid). It handles reconnection (a 10s
            // backoff, a fresh START → a new snapshot → the channel re-merges). The raw WS is NOT exposed;
            // the channel uses send(uid)/close(). With no id → DOWN + a warning.
            newTab.channelObject.openRemoteChannels = (clusterNames: string[], instanceConfig: any, handlers) => {
                // One managed connection per cluster (tools/RemoteConnection, where the lessons it carries are written).
                const conns: RemoteConnection[] = []
                for (const name of clusterNames) {
                    const ep = clustersRef.current.find(c => c.name === name)
                    const clusterId = ep?.id || name
                    if (!ep || !ep.id) {
                        handlers.onState(clusterId, ERemoteConnState.DOWN)
                        notify(undefined, ENotifyLevel.WARNING, `Cluster '${name}' has no id or is unreachable; excluded from the landscape view`)
                        continue
                    }
                    /*
                        Re-resolved on every retry. If the cluster is no longer in the list it falls back to the
                        previous endpoint: going on trying with the last one that worked is better than giving up.
                    */
                    let last: Cluster = ep
                    const resolve = (): Cluster => {
                        const fresh = clustersRef.current.find(c => (c.id || c.name) === clusterId || c.name === last.name)
                        if (fresh) last = fresh
                        return last
                    }
                    const conn = new RemoteConnection(clusterId, resolve, instanceConfig, newTab.channel.channelId, () => userSettingsRef.current?.keepAliveInterval || 30, handlers)
                    conns.push(conn)
                    conn.start()
                }
                /*
                    🔴 Reevaluar las conexiones VIVAS cuando cambia la lista de clusters.

                    Sin esto, una pestaña abierta seguía hablando con la dirección que leyó al arrancar
                    aunque el usuario la hubiera cambiado en Manage clusters — y entonces el MISMO front,
                    con el MISMO landscape, decía `3/3` en una pestaña y `2/3` en otra. No es que cada una
                    tuviera razón "a su manera": la primera estaba informando de una conectividad basada en
                    una dirección **que ya no está configurada**. Visto en dev, 2026-10-08.

                    Se cierra el socket y el bucle de reintento (que ya re-resuelve) se encarga de levantar
                    el nuevo. Solo se tocan las que de verdad cambiaron: tirar conexiones sanas por guardar
                    un diálogo sería peor que el problema.
                */
                const refresh = (): void => {
                    for (const c of conns) {
                        const fresh = clustersRef.current.find(x => (x.id || x.name) === c.clusterId)
                        if (fresh) c.refresh(fresh)
                    }
                }
                fedRefreshRef.current.push(refresh)
                return {
                    // The command must carry the instance THIS cluster assigned to its DATA connection (not the
                    // home one's): the back end looks the instance up by id and discards the command when it does
                    // not match. RemoteConnection.send fills it in.
                    send: (clusterId: string, msg: any) => conns.find(x => x.clusterId === clusterId)?.send(msg),
                    close: () => {
                        fedRefreshRef.current = fedRefreshRef.current.filter(f => f !== refresh)
                        for (const c of conns) c.close()
                    }
                }
            }
        }
        if (newTab.channel.requirements.clusterManagement) {
            newTab.channelObject.clusters = clustersRef.current.filter(c => c.inUse !== false).map(c => ({ name: c.name, home: !!c.home, reachable: c.home ? true : !!c.enabled, resources: clusterResources(c.accessString) }))
            newTab.channelObject.selectedClusterName = selectedClusterName
            newTab.channelObject.openClusterManager = () => setShowManageClusters(true)
            newTab.channelObject.selectCluster = (clusterName: string) => {
                const target = clustersRef.current.find(c => c.name === clusterName)
                if (!target || !user) return
                const tabName = newTab.name
                const channelId = newTab.channel.channelId
                const view = newTab.channelObject.view
                const namespace = newTab.channelObject.namespace
                const group = newTab.channelObject.group
                const pod = newTab.channelObject.pod
                const container = newTab.channelObject.container
                const wasStarted = newTab.channelStarted
                const cfg = { config: newTab.channelObject.config, instanceConfig: newTab.channelObject.instanceConfig }
                removeTab(newTab)
                tabs.current = tabs.current.filter(t => t !== newTab)
                populateTabObject(user, tabName, channelId, target, view, namespace, group, pod, container, wasStarted, fullscreen, cfg)
            }
            // In-place cluster switch: same tab, same channel instance, fresh WS against the target cluster.
            // Available to any channel with clusterManagement — the channel decides whether to call this
            // or selectCluster (which recreates the tab). No channelId branching here.
            newTab.channelObject.switchCluster = (clusterName: string) => {
                const target = clustersRef.current.find(c => c.name === clusterName)
                if (!target || target.name === newTab.channelObject.clusterName) return
                // 1. Stop the channel (clears task intervals, sets started=false)
                newTab.channel.stopChannel(newTab.channelObject)
                // 2. Close the old WebSocket properly
                if (newTab.ws) {
                    newTab.ws.onopen = null
                    newTab.ws.onerror = null
                    newTab.ws.onmessage = null
                    newTab.ws.onclose = null
                    newTab.ws.close()
                }
                clearInterval(newTab.keepAliveRef)
                if (newTab.reconnectRef) clearInterval(newTab.reconnectRef)
                newTab.keepAliveRef = undefined
                newTab.reconnectRef = undefined
                // 3. Repoint the channelObject at the target cluster
                newTab.channelObject.clusterName = target.name
                bindClusterUrl(newTab.channelObject, target)
                newTab.channelObject.accessString = target.accessString
                newTab.channelObject.clusterInfo = target.clusterInfo
                newTab.channelObject.kwirthVersion = target.kwirthData?.version
                if (newTab.channel.requirements.openManager) newTab.channelObject.openManager = target.home ? openManager : undefined
                newTab.channelObject.instanceId = ''
                // 4. The channel clears what it holds about the old cluster. What that is, only the
                //    channel knows: the core used to reset Magnify's own fields here, by name, for any
                //    channel that switched.
                newTab.channel.onClusterSwitch?.(newTab.channelObject)
                // 5. Open a fresh WS and start the channel on connect
                newTab.channelStarted = false
                startSocket(newTab, target, () => {
                    if (newTab.channel.requirements.webSocket) newTab.channelObject.webSocket = newTab.ws
                    setKeepAlive(newTab)
                    startTabChannel(newTab, target)
                    setChannelMessageAction({action: EChannelRefreshAction.REFRESH})
                })
            }
        }
        /*
            🔴 Leaving the cluster leaves NOTHING of it behind (desktop: back to the context selector).
            - The tabs are closed HERE, while this cluster's running instance is still the active one: their
              STOP goes out with a key the back still knows. Closed later, after the next context has been
              activated, every STOP and PING was answered 'Invalid API key'.
            - The cluster list is emptied: the start-up effect takes the HOME cluster from it, and with the
              previous list still there it opened the next context's Magnify against the previous home, with
              the previous key — 'Invalid API key' and an empty Magnify. Empty, it waits for the new home.
        */
        if (newTab.channel.requirements.exit && !props.remote) newTab.channelObject.exit = () => {
            clearTabs()
            setClusters([])
            setBackendUrl(props.backendUrl)
            setFullscreenTab(undefined)
            setLogged(false)
        }
        /*
            The extension's own Start (its not-started screen): the same as the tab menu's Start. Its button is only
            on the tab being shown, which is the selected one, the tab onClickChannelStart starts. Then a refresh, as
            Stop does: starting only flips the channel's own data (started = true), and from the menu the repaint
            came from the menu closing. Without it Agora stayed on its not-started screen until something else
            repainted the tab.
        */
        newTab.channelObject.startChannel = () => {
            onClickChannelStart()
            setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
        }
        newTab.channelObject.stopChannel = () => stopTabChannel(newTab)
        newTab.channelObject.isExtensionLicensed = (type: string, id: string) => licenseInfo ? (licenseInfo.extensions[type]?.includes(id) ?? false) : true
        if (newTab.channel.requirements.userSettings) {
            // console.log(user)
            // this is reallyreallyreally tricky. 
            // we recieve user as parm in this function (we ignore the 'user' in the useState), since readchanneluserprefs y writechanneluserprefs do use a variable named
            // 'user', so this 'user' value will be added to the newly create closure when invoking writechanneluserprefs original function
            newTab.channelObject.readChannelUserPreferences = readChannelUserPreferences
            newTab.channelObject.writeChannelUserPreferences = (channelId:string, data:any) => {
                return writeChannelUserPreferences(user, channelId, data)
            }
        }
        newTab.channelObject.config = userSettingsRef.current?.channelSettings?.find(c => c.channelId === newTab.channel.channelId)
        if ((await newTab.channel.initChannel(newTab.channelObject))) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        if (tab) newTab.channelObject.instanceConfig = tab.channelObject.instanceConfig
        if (newTab.channel.requirements.settings) {
            // this 'requiresSettings' must be executed after managing config and instanceConfig
            if (userSettingsRef.current) {
                let thisChannnel = userSettingsRef.current.channelSettings.find(c => c.channelId === newTab.channel.channelId)
                if (thisChannnel) {
                    newTab.channelObject.channelSettings = {
                        channelId: newTab.channel.channelId,
                        channelConfig: thisChannnel.channelConfig,
                        channelInstanceConfig: thisChannnel.channelInstanceConfig
                    }
                }
                else {
                    newTab.channelObject.channelSettings = {
                        channelId: newTab.channel.channelId,
                        channelConfig: undefined,
                        channelInstanceConfig: undefined
                    }
                }
            }
            newTab.channelObject.updateChannelSettings = (channelSettings:IChannelSettings) => {
                if (userSettingsRef.current) {
                    let thisChannnel = userSettingsRef.current.channelSettings.find(c => c.channelId === newTab.channel.channelId)
                    if (!thisChannnel) {
                        thisChannnel = {
                            channelId: newTab.channel.channelId,
                            channelConfig: channelSettings.channelConfig,
                            channelInstanceConfig: undefined
                        }
                        userSettingsRef.current.channelSettings.push(thisChannnel)
                    }
                    else {
                        thisChannnel.channelConfig = channelSettings.channelConfig
                    }
                    writeLoggedUserSettings(user)
                }
            }
        }
        
        newTab.channelObject.createTab = (resource:IResourceSelected, start:boolean, settings:any) => {
            onResourceSelectorAdd(resource, start, settings)
        }

        if (!newTab.channel.requirements.frontOnly) startSocket(newTab, cluster, () => {
            console.log(`WebSocket connected: ${newTab.ws?.url}`, new Date().toISOString())
            setKeepAlive(newTab)
            if (newTab.channel.requirements.webSocket) newTab.channelObject.webSocket = newTab.ws
            if (newTab && (newTab.channelStarted || start)) {
                // *********************************************************************************************
                // *** REVIEW THE IMPACT ON OTHER CHANNELS AND EXECUTION ENVIRONMENTS BEFORE ACCEPTING.      ***
                // *** We guard against settings.config/instanceConfig === undefined so as NOT to trash      ***
                // *** what initChannel left. Without this, auto-start with start=true (login/fullscreen     ***
                // *** enforcement, say) passes settings={config:undefined} and overwrites config with       ***
                // *** undefined, breaking channels whose startChannel reads config (montag:                 ***
                // *** config.selectedSessionId). This used to be unconditional:                             ***
                // *** `channelObject.config = settings.config`.                                             ***
                // *** STILL TO VERIFY: normal tab, desktop/ELECTRON, in-cluster, remote, restore tabs.      ***
                // *********************************************************************************************
                if (settings) {
                    if (settings.config !== undefined) newTab.channelObject.config = settings.config
                    if (settings.instanceConfig !== undefined) newTab.channelObject.instanceConfig = settings.instanceConfig
                }
                startTabChannel(newTab, cluster)
                setChannelMessageAction({action : EChannelRefreshAction.REFRESH})  // we force rendering
            }
        })
        selectedTab.current = newTab
        // again, now that it is in tabs.current: what loaded while it was being created has to reach it too
        if (newTab.channel.requirements.frontChannels) newTab.channelObject.frontChannels = frontChannelsRef.current
        tabs.current.push(newTab)
        if (newTab.channel.requirements.frontOnly) startTabChannel(newTab, cluster)     // there is no socket to wait for
        if (fullscreen) setFullscreenTab(newTab)
        setChannelMessageAction({action : EChannelRefreshAction.REFRESH})  // force re-render for showing new tab
        return newTab
    }

    const showChannelSetup = () => {
        if (!selectedTab.current || !selectedTab.current.channel || !selectedTab.current.channel.getSetupVisibility()) return
        const SetupDialog = selectedTab.current.channel.SetupDialog
        let props:ISetupProps = {
            channel: selectedTab.current.channel,
            onChannelSetupClosed,
            channelObject: selectedTab.current.channelObject,
            setupConfig: {
                channelId: selectedTab.current.channel.channelId,
                channelConfig: selectedTab.current.channelObject.config,
                channelInstanceConfig: selectedTab.current.channelObject.instanceConfig
            }
        }
        if (userSettingsRef.current?.channelSettings && userSettingsRef.current.channelSettings.some(c => c.channelId === selectedTab.current?.channel.channelId)) {
            props.setupConfig = userSettingsRef.current.channelSettings.find(c => c.channelId === selectedTab.current?.channel.channelId)
        }
        return <SetupDialog {...props} />
    }

    const onChannelSetupClosed = (channel:IChannel, channelSettings:IChannelSettings, start:boolean, setDefaultValues:boolean) => {
        channel.setSetupVisibility(false)
        if (!selectedTab.current || !userSettingsRef.current) return
        if (!start) {
            setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
            return
        }

        if (setDefaultValues) {
            userSettingsRef.current.channelSettings = userSettingsRef.current.channelSettings.filter(c => c.channelId !== channel.channelId)
            userSettingsRef.current.channelSettings.push ({
                channelId: selectedTab.current.channel.channelId,
                channelInstanceConfig: channelSettings.channelInstanceConfig,
                channelConfig: channelSettings.channelConfig
            })
            if (user) writeLoggedUserSettings(user)
        }

        selectedTab.current.channelObject.config = channelSettings.channelConfig
        selectedTab.current.channelObject.instanceConfig = channelSettings.channelInstanceConfig
        setChannelMessageAction({action : EChannelRefreshAction.REFRESH})  // we force rendering

        let cluster = clusters.find(c => c.name === selectedTab.current!.channelObject.clusterName)
        if (!cluster) {
            setMsgBox(MsgBoxOk('Kwirth',`Cluster (${selectedTab.current!.channelObject.clusterName}) could not be found.`, setMsgBox))
            return
        }
        startTabChannel(selectedTab.current, cluster)
    }

    const setKeepAlive = (tab:ITabObject) => {
        tab.keepAliveRef = setInterval((t:ITabObject) => {
            if (t.channelObject.instanceId) {
                // we only send keealive (ping) if we have a valid instance id
                let instanceConfig:IInstanceMessage = {
                    action: EInstanceMessageAction.PING,
                    channel: t.channel.channelId,
                    flow: EInstanceMessageFlow.REQUEST,
                    type: EInstanceMessageType.SIGNAL,
                    instance: t.channelObject.instanceId
                }
                if (t.ws && t.ws.readyState === WebSocket.OPEN) t.ws.send(JSON.stringify(instanceConfig))
            }
        }, (userSettingsRef.current?.keepAliveInterval || 30) * 1000, tab)
    }

    const getTabColor = (tab:ITabObject) => {
        let colorTable:IColors = TABUNSELECTEDCOLORS
        if (selectedTab.current === tab) colorTable = TABSELECTEDCOLORS
        if (tab.channelStarted) { 
            if (tab.channelPaused) {
                return colorTable.pause
            }
            else {
                if (tab.channelPending) {
                    return colorTable.pending
                }
                else {
                    if (tab.ws?.readyState) {
                        if (tab.ws?.readyState === 1)
                            return colorTable.start
                        else
                            return colorTable.interrupt
                    }
                    else {
                        return colorTable.start
                    }
                    // if (selectedTab.current?.ws?.readyState) {
                    //     if (selectedTab.current?.ws?.readyState === 1)
                    //         return colorTable.start
                    //     else
                    //         return colorTable.interrupt
                    // }
                    // else {
                    //     return colorTable.start
                    // }
                }
            }
        }
        else {
            return colorTable.stop
        }
    }

    const onChangeTab = (_event:unknown, tabNumber:number)=> {
        if (tabNumber>=0) {
            let newTab = tabs.current[tabNumber]
            if (newTab.channelObject) {
                newTab.channelPending = false
                setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
                let cluster = clusters.find(c => c.name === newTab.channelObject.clusterName)
                if (cluster) setUsablechannels(cluster)
            }
            selectedTab.current = newTab
            // choosing a tab that is in its own window brings that window to the front (plans/completed/tab-popout, D5)
            if (isPoppedOut(newTab)) focusPopout(newTab)
        }
        else {
            selectedTab.current = undefined
            setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        }
    }

    const wsOnMessage = (wsEvent:MessageEvent) => {
        let instanceMessage:IInstanceMessage
        try {
            instanceMessage = JSON.parse(wsEvent.data) as IInstanceMessage
        }
        catch (err:any) {
            console.log(err.stack)
            console.log(wsEvent.data)
            return
        }
        if (instanceMessage.action === EInstanceMessageAction.PING || instanceMessage.channel === InstanceMessageChannelEnum.NONE) return

        if (instanceMessage.type === EInstanceMessageType.SIGNAL && instanceMessage.action === EInstanceMessageAction.RECONNECT && instanceMessage.flow === EInstanceMessageFlow.RESPONSE) {
            let msg:ISignalMessage = JSON.parse(wsEvent.data) as ISignalMessage
            if (msg.data!==undefined) {
                if (msg.data===false) {
                    notify(undefined, ENotifyLevel.ERROR, msg.text||'Error reconnecting')
                    let tab = tabs.current.find(tab => tab.ws !== null && tab.ws === wsEvent.target)
                    if (tab) stopTabChannel(tab)
                }
            }
        }

        if (frontChannels.has(instanceMessage.channel)) {
            let tab = tabs.current.find(tab => tab.ws !== null && tab.ws === wsEvent.target)
            if (!tab || !tab.channel || !tab.channelObject) return
            let refresh = tab.channel.processChannelMessage(tab.channelObject, wsEvent)
            if (refresh.action === EChannelRefreshAction.REFRESH) {
                // a tab in its own window is painted there (plans/completed/tab-popout); here it only shows where it is
                if (tab.popout) {
                    repaintPopout(tab)
                }
                // the very tab shown, not one with its name: another with the same name is marked pending
                else if (selectedTab?.current === tab) {
                    setChannelMessageAction({action: EChannelRefreshAction.REFRESH})
                }
                else {
                    if (!tab.channelPending) tab.channelPending = true
                }
            }
            else if (refresh.action === EChannelRefreshAction.STOP) {
                stopTabChannel(tab)
            }
        }
        else {
            console.log('Received invalid channel in message: ', instanceMessage)
            notify(undefined, ENotifyLevel.ERROR, `'Received invalid channel in message: ${instanceMessage.channel}`)
        }
    }

    const onClickChannelStart = () => {
        if (selectedTab.current && selectedTab.current.channel) {
            if (selectedTab.current.channel.requirements.setup) {
                selectedTab.current.channel.setSetupVisibility(true)
            }
            else {
                let cluster = clusters.find(c => c.name === selectedTab.current!.channelObject.clusterName)
                if (!cluster) {
                    setMsgBox(MsgBoxOk('Kwirth',`Cluster (${selectedTab.current!.channelObject.clusterName}) could not be found.`, setMsgBox))
                    return
                }
                startTabChannel(selectedTab.current, cluster)
            }
        }
        else {
            console.log(`Unsupported channel ${selectedTab.current?.channel.channelId}`)
        }
    }

    const socketReconnect = (wsEvent:any, id:NodeJS.Timer) => {
        clearInterval(id)
        console.log('Reconnected, will reconfigure socket')
        let tab = tabs.current.find(tab => tab.ws === wsEvent.target)
        if (!tab || !tab.channelObject) return
        tab.reconnectRef = undefined   // the retry interval succeeded and was cleared above

        let instanceConfig:IInstanceConfig = {
            channel: tab.channel.channelId,
            objects: EInstanceConfigObject.PODS,
            flow: EInstanceMessageFlow.REQUEST,
            action: EInstanceMessageAction.RECONNECT,
            instance: tab.channelObject.instanceId,
            scope: InstanceConfigScopeEnum.NONE,
            // The back now requires a valid key to reattach (a leaked instance UUID is no longer enough).
            // Same credential the START used: the delegated host key for REMOTE channels, else the session key.
            accessKey: tab.channelObject.accessString ?? accessString,
            view: EInstanceConfigView.NONE,
            namespace: '',
            group: '',
            pod: '',
            container: '',
            type: EInstanceMessageType.SIGNAL
        }
        if (wsEvent.target) {
            tab.ws = wsEvent.target
            // Refresh the socket handle: it was only set on the first connect (see startSocket, l.945), so
            // channels that send through channelObject.webSocket would otherwise hold the dead socket.
            if (tab.channel.requirements.webSocket) tab.channelObject.webSocket = tab.ws
            tab.ws!.onerror = (event) => socketDisconnect(event)
            tab.ws!.onmessage = (event) => wsOnMessage(event)
            tab.ws!.onclose = (event) => socketDisconnect(event)
            tab.ws!.send(JSON.stringify(instanceConfig))
            // Let the channel resync after reconnecting (re-open room, re-subscribe…), mirroring socketDisconnected.
            if (tab.channel.socketReconnect(tab.channelObject)) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        }
        else {
            console.log('Target not set on reconnect')
        }
    }

    const socketDisconnect = (wsEvent:any) => {
        // Same reason as the remote DATA sockets: without the close code, every drop looks alike.
        console.log(`WebSocket disconnected: code=${wsEvent?.code} reason='${wsEvent?.reason ?? ''}' wasClean=${wsEvent?.wasClean}`, new Date().toISOString())
        let tab = tabs.current.find(tab => tab.ws === wsEvent.target)
        if (!tab || !tab.channelObject) return

        notify(undefined, ENotifyLevel.ERROR, `Websocket for channel '${tab.channel.channelId}' has been interrupted`)
        const reconnectable = backChannels.find(c => c.id === tab!.channel.channelId && c.reconnectable)
        if (reconnectable) {
            console.log(`Trying to reconnect...`)
            if (tab.ws) {
                tab.ws.onerror = null
                tab.ws.onmessage = null
                tab.ws.onclose = null
                tab.ws = undefined
            }
            let cluster = clusters.find(c => c.name === tab!.channelObject!.clusterName)
            if (!cluster) return

            // the tab whose socket dropped, not the one shown: a tab in the background must learn of its own drop,
            // and the one shown must not be told of a drop that is not its own (same as the non-reconnectable branch)
            tab.channel.socketDisconnected(tab.channelObject)
            setChannelMessageAction({action : EChannelRefreshAction.REFRESH})

            if (tab.reconnectRef) clearInterval(tab.reconnectRef)   // never stack retry loops
            let selfId = setInterval( (cluster:Cluster, tab:ITabObject) => {
                // read on every try, with clusterUrl or without: a route ticket expires while the retries go on
                const url = tab.channelObject.clusterUrl ?? clusterBaseUrl(cluster)
                console.log(`Trying to reconnect using ${url} and ${tab.channelObject.instanceId}`)
                try {
                    let ws = new WebSocket(url)
                    tab.ws = ws
                    ws.onopen = (event) => socketReconnect(event, selfId)
                }
                catch  {}
            }, 10000, cluster, tab)   // clusterUrl: the delegated host's, when there is one
            tab.reconnectRef = selfId   // track it so removeTab can stop retrying when the tab closes
        }
        else {
            /*
                "Not reconnectable" does NOT mean "give up". It means the instance cannot be RESUMED: a
                channel like this serves a full snapshot on entry, so resuming would silently lose whatever
                happened during the gap. The socket still has to come back.

                Giving up left the tab dead with a red error, and the drop is not the user's fault: behind a
                load balancer a websocket gets cut with code 1006 sooner or later, however much keep-alive
                you send -- measured on a real ALB, four times in an hour, at irregular intervals of 7 to 29
                minutes (2026-10-08). AWS documents no maximum lifetime for these connections, only an idle
                timeout, so this is not something a setting can prevent: it is absorbed by reconnecting.

                Same retry loop as above, ending in a fresh START instead of a RECONNECT.
            */
            console.log(`Channel ${tab.channel.channelId} cannot resume its instance: retrying with a fresh start.`)
            if (tab.ws) {
                tab.ws.onerror = null
                tab.ws.onmessage = null
                tab.ws.onclose = null
                tab.ws = undefined
            }
            const restartCluster = clusters.find(c => c.name === tab!.channelObject!.clusterName)
            if (!restartCluster) return

            if (tab.channel.socketDisconnected(tab.channelObject)) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})

            if (tab.reconnectRef) clearInterval(tab.reconnectRef)   // never stack retry loops
            let restartId = setInterval( (cluster:Cluster, t:ITabObject) => {
                // read on every try, with clusterUrl or without: a route ticket expires while the retries go on
                const url = t.channelObject.clusterUrl ?? clusterBaseUrl(cluster)
                console.log(`Trying to restart ${t.channel.channelId} using ${url}`)
                try {
                    let ws = new WebSocket(url)
                    t.ws = ws
                    ws.onopen = () => {
                        clearInterval(restartId)
                        t.reconnectRef = undefined
                        // The back removed the instance when the socket closed (that is what non-reconnectable
                        // means on its side), so there is nothing to refer to: START asks for a new one. Until
                        // it arrives the keep-alive stays quiet, which is exactly what it checks for.
                        t.channelObject.instanceId = ''
                        t.channelStarted = false
                        // Same as socketReconnect: channels that send through channelObject.webSocket would
                        // otherwise keep writing to the dead socket, and what they send is lost without a word.
                        if (t.channel.requirements.webSocket) t.channelObject.webSocket = ws
                        startTabChannel(t, restartCluster)
                        if (t.channel.socketReconnect(t.channelObject)) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
                    }
                }
                catch  {}
            }, 10000, restartCluster, tab)
            tab.reconnectRef = restartId
        }
    }
    
    // The home page's 'last tabs': the five most recent ones, by name and channel
    const rememberLastTab = (tab: ITabObject) => {
        if (lastTabs.some(t => t.name === tab.name && t.channel === tab.channel.channelId)) return
        const newTab: ITabSummary = {
            name: tab.name,
            description: tab.name,
            channel: tab.channel.channelId,
            channelObject: {
                clusterName: tab.channelObject.clusterName,
                view: tab.channelObject.view,
                namespace: tab.channelObject.namespace,
                group: tab.channelObject.group,
                pod: tab.channelObject.pod,
                container: tab.channelObject.container
            }
        }
        const previous = lastTabs.length > 5 ? lastTabs.slice(0, 4) : lastTabs
        setLastTabs([newTab, ...previous])
        localStorage.setItem(`lastTabs.${user?.id ?? ''}`, JSON.stringify([newTab, ...previous]))
    }

    const startTabChannel = (tab:ITabObject, cluster:Cluster) => {
        // +++ i think cluster can be obtained from tab object: tab.channelObject
        if (!tab || !tab.channelObject) {
            console.log('No active tab found')
            return
        }

        if (tab.channel.requirements.frontOnly) {
            tab.channelStarted = true
            tab.channelStartedAt = Date.now()
            tab.channel.startChannel(tab.channelObject)
            rememberLastTab(tab)
            return
        }

        if (tab.ws && tab.ws.readyState === WebSocket.OPEN) {
            tab.ws.onerror = (event) => socketDisconnect(event)
            tab.ws.onmessage = (event) => wsOnMessage(event)
            tab.ws.onclose = (event) => socketDisconnect(event)

            let instanceConfig: IInstanceConfig = {
                channel: tab.channel.channelId,
                objects: EInstanceConfigObject.PODS,
                action: EInstanceMessageAction.START,
                flow: EInstanceMessageFlow.REQUEST,
                instance: '',
                // Use the delegated host credential for REMOTE channels (populateTabObject stamped it into
                // channelObject.accessString); non-remote keeps the local cluster key. Must match clusterUrl.
                accessKey: tab.channelObject.accessString ?? cluster.accessString,
                scope: InstanceConfigScopeEnum.NONE,
                view: tab.channelObject.view,
                namespace: tab.channelObject.namespace,
                group: tab.channelObject.group,
                pod: tab.channelObject.pod,
                container: tab.channelObject.container,
                type: EInstanceMessageType.SIGNAL
            }

            if (tab.channel) {
                instanceConfig.scope = tab.channel.getScope()
                instanceConfig.data = tab.channelObject.instanceConfig
                tab.ws.send(JSON.stringify(instanceConfig))
                tab.channelStarted = true
                tab.channelStartedAt = Date.now()
                tab.channelPaused = false
                
                tab.channel.startChannel(tab.channelObject)

                rememberLastTab(tab)
            }
            else {
                console.log('Channel is not supported')
            }            
        }
        else {
            console.log('Tab web socket is not started')
        }
    }

    const onClickChannelStop = () => {
        setAnchorMenuTab(null)
        if (selectedTab.current && selectedTab.current.channelObject) stopTabChannel(selectedTab.current)
    }

    const stopTabChannel = (tab:ITabObject) => {
        if (!tab || !tab.channelObject) return
        let cluster = clusters.find(c => c.name === tab.channelObject.clusterName)

        if (!cluster) return
        let instanceConfig: IInstanceConfig = {
            channel: tab.channel.channelId,
            objects: EInstanceConfigObject.PODS,
            action: EInstanceMessageAction.STOP,
            flow: EInstanceMessageFlow.REQUEST,
            instance: tab.channelObject.instanceId,
            accessKey: tab.channelObject.accessString ?? cluster.accessString,   // delegated host credential for REMOTE
            view: tab.channelObject.view,
            scope: InstanceConfigScopeEnum.NONE,
            namespace: '',
            group: '',
            pod: '',
            container: '',
            type: EInstanceMessageType.SIGNAL
        }
        // the tab being stopped, which may not be the one shown (a background tab whose back end stopped it)
        if (tab.channel.stopChannel(tab.channelObject)) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        if (tab.ws && tab.ws.readyState === tab.ws.OPEN) tab.ws.send(JSON.stringify(instanceConfig))
        tab.channelStarted = false
        tab.channelStartedAt = undefined
        tab.channelPaused = false
    }

    const onClickChannelPause = () => {
        setAnchorMenuTab(null)
        if (!selectedTab.current || !selectedTab.current.channelObject || !selectedTab.current.ws) return
        let cluster = clusters.find(c => c.name === selectedTab.current!.channelObject.clusterName)
        if(!cluster) return
        
        let instanceConfig:IInstanceConfig = {
            channel: selectedTab.current.channel.channelId,
            objects: EInstanceConfigObject.PODS,
            action: EInstanceMessageAction.PAUSE,
            flow: EInstanceMessageFlow.REQUEST,
            instance: selectedTab.current.channelObject?.instanceId,
            accessKey: cluster.accessString,
            scope: InstanceConfigScopeEnum.NONE,
            view: selectedTab.current.channelObject.view,
            namespace: selectedTab.current.channelObject.namespace,
            group: selectedTab.current.channelObject.group,
            pod: selectedTab.current.channelObject.pod,
            container: selectedTab.current.channelObject.container,
            type: EInstanceMessageType.SIGNAL
        }

        if (selectedTab.current.channelPaused) {
            selectedTab.current.channelPaused = false
            instanceConfig.action = EInstanceMessageAction.CONTINUE
            if (selectedTab.current.channel.continueChannel(selectedTab.current.channelObject)) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        }
        else {
            selectedTab.current.channelPaused = true
            instanceConfig.action = EInstanceMessageAction.PAUSE
            if (selectedTab.current.channel.pauseChannel(selectedTab.current.channelObject)) setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
        }
        selectedTab.current.ws.send(JSON.stringify(instanceConfig))
    }

    const isKeptMounted = (tab: ITabObject): boolean => tab.channel.requirements.keepMounted === true && !isPoppedOut(tab)

    const removeTab = (tab:ITabObject) => {
        // a tab that goes away takes its window of its own with it (plans/completed/tab-popout)
        forgetPopout(tab)
        if (tab.ws) {
            tab.ws.onopen = null
            tab.ws.onerror = null
            tab.ws.onmessage = null
            tab.ws.onclose = null
        }
        clearInterval(tab.keepAliveRef)
        if (tab.reconnectRef) clearInterval(tab.reconnectRef)   // stop any in-flight reconnect retry loop
        if (tab.channelObject) stopTabChannel(tab)
        tab.ws?.close()     // the STOP above leaves first: a socket flushes what is queued before its close frame
    }

    /*
        A tab in a window of its own (plans/completed/tab-popout). It stays alive here — WebSocket, channelObject, data — and the
        new window paints it with the plugin's code loaded THERE. Called from the menu's click: the browser only lets a
        click open a window.
    */
    const popOut = (tab: ITabObject) => {
        setAnchorMenuTab(null)
        const opened = popOutTab(tab, {
            backendUrl,
            accessString,
            channelId: tab.channel.channelId,
            channelVersion: undefined,
            usesFrontChannels: tab.channel.requirements.frontChannels === true,
            channelObject: tab.channelObject,
            tabName: tab.name,
            clusterName: tab.channelObject.clusterName,
            themeId: activeThemeName,
            popIn: () => popIn(tab)
        })
        if (!opened) setMsgBox(MsgBoxOkWarning('Pop out', 'The browser did not open the window: allow pop-ups for Kwirth and try again.', setMsgBox))
        setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
    }

    /*
        Back to the main window — from its Pop in button or from closing it (D6). A channel that embeds others comes back
        RESTARTED (D10): what it opened inside while out belonged to that window and died with it.
    */
    const popIn = (tab: ITabObject) => {
        if (!forgetPopout(tab)) return
        if (tab.channel.requirements.frontChannels === true && tab.channelStarted) {
            const cluster = clusters.find(c => c.name === tab.channelObject.clusterName)
            stopTabChannel(tab)
            if (cluster) startTabChannel(tab, cluster)
        }
        setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
    }

    const onClickTabRemove = () => {
        setAnchorMenuTab(null)
        if (!selectedTab.current) return

        removeTab(selectedTab.current)

        let current = tabs.current.findIndex(t => t === selectedTab.current)
        let newTabs = tabs.current.filter(t => t !== selectedTab.current)

        if (current >= newTabs.length) current--
        if (current >= 0 && current<newTabs.length) newTabs[current].channelPending = false
        if (current>=0) selectedTab.current = newTabs[current]
        tabs.current = newTabs
        selectedTab.current = undefined
    }

    const menuTabOptionSelected = (option: MenuTabOption) => {
        setAnchorMenuTab(null)
        if (!selectedTab?.current) return
        let selectedTabIndex = tabs.current.indexOf(selectedTab.current)
        switch(option) {
            case MenuTabOption.TabInfo:
                if (selectedTab.current) {
                    let a=`
                        <b>Tab type</b>: ${selectedTab.current.channel.channelId}</br>
                        <b>Cluster</b>: ${selectedTab.current.channelObject.clusterName}</br>
                        <b>View</b>: ${selectedTab.current.channelObject.view}<br/>
                        <b>Namespace</b>: ${selectedTab.current.channelObject.namespace}<br/>
                        <b>Group</b>: ${selectedTab.current.channelObject.group}<br/>
                        <b>Pod</b>: ${selectedTab.current.channelObject.pod}<br/>
                        <b>Container</b>: ${selectedTab.current.channelObject.container}
                    `
                    setMsgBox(MsgBoxOk('Tab info',a,setMsgBox))
                }
                break
            case MenuTabOption.TabRename:
                setShowRenameLog(true)
                break
            case MenuTabOption.TabMoveLeft:
                if (selectedTab.current) {
                    tabs.current[selectedTabIndex] = tabs.current[selectedTabIndex-1]
                    tabs.current[selectedTabIndex-1] = selectedTab.current
                    selectedTab.current = tabs.current[selectedTabIndex]
                }
                break
            case MenuTabOption.TabMoveRight:
                if (selectedTab.current) {
                    tabs.current[selectedTabIndex] = tabs.current[selectedTabIndex+1]
                    tabs.current[selectedTabIndex+1] = selectedTab.current
                    onChangeTab(null, selectedTabIndex+1)
                }
                break
            case MenuTabOption.TabMoveFirst:
                if (selectedTab.current) {
                    tabs.current.splice(selectedTabIndex, 1)
                    tabs.current.splice(0, 0, selectedTab.current)
                }
                break
            case MenuTabOption.TabMoveLast:
                if (selectedTab.current) {
                    tabs.current.splice(selectedTabIndex, 1)
                    tabs.current.push(selectedTab.current)
                }
                break
            case MenuTabOption.TabRemove:
                onClickTabRemove()
                break
            case MenuTabOption.TabSetDefault:
                if (selectedTab.current && selectedTab.current.channelObject) selectedTab.current.defaultTab=true
                break
            case MenuTabOption.TabRestoreParameters:
                if (selectedTab.current) {
                    setResourceSelected( {
                        view:selectedTab.current.channelObject.view,
                        name: selectedTab.current.name,
                        controllers: selectedTab.current.channelObject.group.split(','),
                        clusterName: selectedTab.current.channelObject.clusterName,
                        containers: selectedTab.current.channelObject.container.split(','),
                        pods:selectedTab.current.channelObject.pod.split(','),
                        namespaces:selectedTab.current.channelObject.namespace.split(','),
                        channelId: selectedTab.current.channel.channelId
                    })
                }
                break
            case MenuTabOption.FullScreen:
                setFullscreenTab(selectedTab.current)
                break
            case MenuTabOption.PopOut:
                if (selectedTab.current) popOut(selectedTab.current)
                break
            case MenuTabOption.ChannelStart:
                onClickChannelStart()
                break
            case MenuTabOption.ChannelPause:
                onClickChannelPause()
                break
            case MenuTabOption.ChannelStop:
                onClickChannelStop()
                break
            case MenuTabOption.PluginInfo:
                showPluginInfo(selectedTab.current)
                break
        }
    }

    /*
        What the tab's plugin is —the installed plugin's own metadata, asked of the back when it is wanted
        (it is not kept in the front)— and how the tab itself is doing: since when its channel runs and
        the state of its websocket. The message box renders HTML, so every value is escaped: they come
        from a package's package.json.
    */
    const showPluginInfo = async (tab: ITabObject) => {
        const esc = (s?: string) => (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
        const channelId = tab.channel.channelId

        const wsStates = ['connecting', 'open', 'closing', 'closed']
        const wsState = tab.ws ? wsStates[tab.ws.readyState] ?? `unknown (${tab.ws.readyState})` : 'no connection'
        const started = tab.channelStarted && tab.channelStartedAt
            ? `${new Date(tab.channelStartedAt).toLocaleString()} (${Math.floor((Date.now() - tab.channelStartedAt) / 60000)} min ago)`
            : 'not started'
        const tabInfo = `
            <br/><b>Tab</b>: ${esc(tab.name)}<br/>
            <b>Started at</b>: ${esc(started)}<br/>
            <b>Connection</b>: ${esc(wsState)}${tab.channelPaused ? ' (paused)' : ''}
        `

        try {
            const plugins = await (await fetch(`${backendUrl}/core/plugins`, addGetAuthorization(accessString))).json() as IInstalledPlugin[]
            const p = plugins.find(x => x.id === channelId)
            if (!p) {
                setMsgBox(MsgBoxOk('Info', `The channel <b>${esc(channelId)}</b> is not an installed plugin.<br/>${tabInfo}`, setMsgBox))
                return
            }
            const origin = p.installedFrom === 'dev' ? 'development (kwirth-dev.json)'
                : p.installedFrom === 'bundled' ? 'bundled with this Kwirth'
                : p.marketplaceLabel ? `marketplace ${p.marketplaceLabel}`
                : p.installedFrom ?? ''
            const a = `
                <b>${esc(p.displayName || p.id)}</b> (${esc(p.id)} ${esc(p.version)})<br/>
                <b>Description</b>: ${esc(p.description)}<br/>
                <b>Package</b>: ${esc(p.name)}<br/>
                ${p.website ? `<b>Website</b>: <a href="${esc(p.website)}" target="_blank" rel="noopener noreferrer">${esc(p.website)}</a><br/>` : ''}
                <b>Installed from</b>: ${esc(origin)}<br/>
                ${tabInfo}
            `
            setMsgBox(MsgBoxOk('Info', a, setMsgBox))
        }
        catch (err) {
            setMsgBox(MsgBoxOkError('Info', `Could not read the plugin's information: ${esc(String(err))}<br/>${tabInfo}`, setMsgBox))
        }
    }

    const saveWorkspace = async (name:string, description:string) => {
        let newTabs:ITabObject[] = []
        for (let tab of tabs.current) {
            let newTab:ITabObject = {
                // saved with it, but not read back: a tab restored from a workspace is a new tab, with an id of its own
                id: tab.id,
                name: tab.name,
                defaultTab: tab.defaultTab,
                ws: undefined,
                keepAliveRef: undefined,
                reconnectRef: undefined,
                channel: tab.channel,
                channelObject: {
                    ...tab.channelObject,
                    data: undefined
                },
                channelStarted: tab.channelStarted,
                channelPaused: false,
                channelPending: false,
                headerEl: undefined
            }
            newTabs.push(newTab)
        }
        let workspace:IWorkspace = {
            name,
            description,
            tabs: newTabs
        }
        let payload=JSON.stringify( workspace )
        await fetch (`${backendUrl}/store/${user?.id}/workspaces/${name}`, addPostAuthorization(accessString, payload))

        if (currentWorkspaceName !== name) {
            setCurrentWorkspaceName(name)
            setCurrentWorkspaceDescription(description)
            
            let newLastWorkspaces=[{name: workspace.name, description:workspace.description}, ...lastWorkspaces]
            setLastWorkspaces(newLastWorkspaces)
            localStorage.setItem(`lastWorkspaces.${user?.id ?? ''}`, JSON.stringify(newLastWorkspaces))
        }
    }

    const onSaveWorkspaceClosed = (name?:string, description?:string) => {
        setShowSaveWorkspace(false)
        if (name) saveWorkspace(name, description||'No description')
    }

    const onSelectWorkspaceClosed = async (action:string, name?:string) => {
        setShowSelectWorkspace(false)
        if (!name) return
        if (action === 'delete') {
            setMsgBox(MsgBoxYesNo('Delete workspace',`Are you sure you want to delete workspace ${name} (you cannot undo this action)?`, setMsgBox, (button) => {
                if (button===MsgBoxButtons.Yes) {
                    fetch (`${backendUrl}/store/${user?.id}/workspaces/${name}`, addDeleteAuthorization(accessString))
                    if (name === currentWorkspaceName) {
                        setCurrentWorkspaceName('untitled')
                        setCurrentWorkspaceDescription('No description yet')                            
                    }
                    let newLastWorkspaces=[...lastWorkspaces.filter(b => b.name!==name)]
                    setLastWorkspaces(newLastWorkspaces)
                    localStorage.setItem(`lastWorkspaces.${user?.id ?? ''}`, JSON.stringify(newLastWorkspaces))
                }
            }))
        }
        else if (action === 'load') {
            loadWorkspace(name)
        }
    }

    const loadWorkspace = async (name: string, autoStart: boolean = true) => {
        let errors = ''
        clearTabs()

        let workspaceDef = await (await fetch (`${backendUrl}/store/${user?.id}/workspaces/${name}`, addGetAuthorization(accessString))).json()
        let newWorkspace:IWorkspace = JSON.parse(workspaceDef)
        if (newWorkspace?.tabs && newWorkspace.tabs.length>0) {
            for (let t of newWorkspace.tabs) {
                let clusterName = t.channelObject.clusterName
                if (!clusters.find(c => c.name === clusterName)) {
                    errors += `Cluster '${clusterName}' used in tab '${t.name}' does not exist — tab will be skipped<br/><br/>`
                }
                if (!frontChannels.has(t.channel.channelId)) {
                    errors += `Channel '${t.channel.channelId}' used in tab '${t.name}' is not available (plugin not installed?) — tab will be skipped<br/><br/>`
                }
            }
            if (errors!=='') setMsgBox(MsgBoxOkError('Kwirth',`Some errors have been detected when loading workspace:<br/><br/>${errors}`, setMsgBox))
            setCurrentWorkspaceName(name)
            setCurrentWorkspaceDescription(newWorkspace.description)
            for (let t of newWorkspace.tabs) {
                if (!clusters.find(c => c.name === t.channelObject.clusterName)) continue
                if (!frontChannels.has(t.channel.channelId)) continue
                let res:IResourceSelected = {
                    channelId: t.channel.channelId,
                    clusterName: t.channelObject.clusterName,
                    view: t.channelObject.view,
                    namespaces: t.channelObject.namespace.split(','),
                    controllers: t.channelObject.group.split(','),
                    pods: t.channelObject.pod.split(','),
                    containers: t.channelObject.container.split(','),
                    name: t.name
                }
                onResourceSelectorAdd(res, autoStart && t.channelStarted, { config: t.channelObject.config, instanceConfig: t.channelObject.instanceConfig })
            }

            if (!lastWorkspaces.some(workspace => workspace.name === newWorkspace.name)) {
                let newLastWorkspaces = lastWorkspaces
                if (newLastWorkspaces.length>5) newLastWorkspaces= newLastWorkspaces.slice(0,4)
                setLastWorkspaces([newWorkspace, ...newLastWorkspaces])
                localStorage.setItem(`lastWorkspaces.${user?.id ?? ''}`, JSON.stringify([newWorkspace, ...newLastWorkspaces]))
            }
        }
    }

    const showNoWorkspaces = () => {
        setMsgBox(MsgBoxOk('Workspace management','You have no workspaces stored in your personal Kwirth space', setMsgBox))
    }

    const getWorkspaces = async () => {
        let allWorkspaces:IWorkspace[] = await (await fetch (`${backendUrl}/store/${user?.id}/workspaces?full=true`, addGetAuthorization(accessString))).json()
        if (allWorkspaces.length===0) {
            showNoWorkspaces()
            return undefined
        }
        else {
            let values = allWorkspaces.map( b => {
                let name=Object.keys(b)[0]
                let workspace = JSON.parse((b as any)[name]) as IWorkspace
                return { name: workspace.name,  description: workspace.description }
            })
            return values
        }
    }

    const clearTabs = () => {
        // for (let tab of tabs.current) {
        //     if (tab.channelObject) stopTabChannel(tab)
        // }
        // tabs.current = []
        for(let t of tabs.current) {
            removeTab(t)
        }
        tabs.current = []
        selectedTab.current = undefined   // sin tabs no hay seleccion: evita renderizar el contenido del tab viejo (fantasma)
        setRefresh(Math.random())
    }

    /*
        Reads what has been spent, just before a config dialog opens. It never breaks the dialog: a core
        without the endpoint —or without a usage service— simply shows no figures, and the ceilings can
        still be set. 'available: false' is a fact about this Kwirth, not an error of the screen.
    */
    const loadAiUsage = () => {
        fetch(`${backendUrl}/core/aiconfig/usage`, addGetAuthorization(accessString))
            .then(r => r.ok ? r.json() : { available: false, durable: false, providers: {}, llms: {} })
            .then((data: IAiUsageResponse) => setAiUsage(data))
            .catch(() => setAiUsage({ available: false, durable: false, providers: {}, llms: {} }))
    }

    const menuDrawerOptionSelected = async (option:MenuDrawerOption) => {
        setMenuDrawerOpen(false)
        switch(option) {
            case MenuDrawerOption.NewWorkspace: {
                const doNew = () => {
                    clearTabs()
                    setCurrentWorkspaceName('untitled')
                    setCurrentWorkspaceDescription('No description yet')
                    selectedTab.current = undefined
                }
                const hasStarted = tabs.current.some(t => t.channelStarted)
                if (hasStarted)
                    setMsgBox(MsgBoxYesNo('New workspace', 'Some tabs are still running. Creating a new workspace will stop and remove all current tabs. Continue?', setMsgBox, (b: MsgBoxButtons) => b === MsgBoxButtons.Yes ? doNew() : {}))
                else
                    doNew()
                break
            }
            case MenuDrawerOption.SaveWorkspace:
                if (currentWorkspaceName !== '' && currentWorkspaceName !== 'untitled')
                    saveWorkspace(currentWorkspaceName, currentWorkspaceDescription)
                else {
                    setShowSaveWorkspace(true)
                }
                break
            case MenuDrawerOption.SaveWorkspaceAs: {
                    let values = await getWorkspaces()
                    if (values) {
                        setWorkspaces(values)
                        setShowSaveWorkspace(true)
                }}
                break
            case MenuDrawerOption.LoadWorkspace: {
                let values = await getWorkspaces()
                if (values) {
                    setWorkspaces(values)
                    setSelectWorkspaceAction ('load')
                    setShowSelectWorkspace(true)
                }}
                break
            case MenuDrawerOption.DeleteWorkspace: {
                let values = await getWorkspaces()
                if (values) {
                    setWorkspaces( values )
                    setSelectWorkspaceAction ('delete')
                    setShowSelectWorkspace(true)
                }}
                break
            case MenuDrawerOption.ManageCluster:
                setShowManageClusters(true)
                break
            case MenuDrawerOption.ApiSecurity:
                setShowApiSecurity(true)
                break
            case MenuDrawerOption.UserSecurity:
                setShowUserSecurity(true)
                break
            case MenuDrawerOption.ManagePlugins:
                setShowPluginManagerDialog(true)
                break
            case MenuDrawerOption.ManageProviders:
                setShowProviderManagerDialog(true)
                break
            case MenuDrawerOption.ManageSenders:
                setShowSenderManagerDialog(true)
                break
            case MenuDrawerOption.ManageWebhooks:
                setShowWebhookManagerDialog(true)
                break
            // case MenuDrawerOption.ManageDaemons:
            //     setShowDaemonDialog(true)
            //     break
            case MenuDrawerOption.ManageThemes:
                setShowThemeManagerDialog(true)
                break
            case MenuDrawerOption.ManageHomepages:
                setShowHomepageManagerDialog(true)
                break
            case MenuDrawerOption.ManageIdps:
                setShowIdpManagerDialog(true)
                break
            case MenuDrawerOption.ManageDocs:
                setShowDocsManagerDialog(true)
                break
            case MenuDrawerOption.ManageAiToolsets:
                setShowAiToolsetManagerDialog(true)
                break
            case MenuDrawerOption.ManageRouters:
                setShowRouterManagerDialog(true)
                break
            case MenuDrawerOption.ManageDces:
                setShowDceManagerDialog(true)
                break
            case MenuDrawerOption.ManageLogins:
                setShowLoginManagerDialog(true)
                break
            case MenuDrawerOption.ManagePacks:
                setShowPackManagerDialog(true)
                break
            case MenuDrawerOption.ExportWorkspaces: {
                const allNames:string[] = await (await fetch (`${backendUrl}/store/${user?.id}/workspaces`, addGetAuthorization(accessString))).json()
                if (allNames.length===0) { showNoWorkspaces(); break }
                const allContent:Record<string,any> = {}
                for (const name of allNames) {
                    const ws = await (await fetch (`${backendUrl}/store/${user?.id}/workspaces/${name}`, addGetAuthorization(accessString))).json()
                    allContent[name] = JSON.parse(ws)
                }
                setPendingExportData(allContent)
                setWorkspacePickerNames(allNames)
                setWorkspacePickerMode('export')
                break
            }
            case MenuDrawerOption.ImportWorkspaces:
                // nothing to do, the menuitem launches the handleUpload
                break
            case MenuDrawerOption.SettingsUser:
                setShowSettingsUser(true)
                break
            case MenuDrawerOption.SettingsKwirth:
                setShowSettingsKwirth(true)
                break
            case MenuDrawerOption.SettingsExport:
                setShowSettingsExport(true)
                break
            case MenuDrawerOption.SettingsImport:
                setShowSettingsImport(true)
                break
            case MenuDrawerOption.AiProviders:
                loadAiUsage()
                fetch(`${backendUrl}/core/aiconfig/providers`, addGetAuthorization(accessString))
                    .then(r => r.json())
                    .then((data: ILlmProvider[]) => { setAiProviders(data); setShowAiProviders(true) })
                    .catch(() => { setAiProviders([]); setShowAiProviders(true) })
                break
            case MenuDrawerOption.AiModels:
                loadAiUsage()
                Promise.all([
                    fetch(`${backendUrl}/core/aiconfig/providers`, addGetAuthorization(accessString)).then(r => r.json()),
                    fetch(`${backendUrl}/core/aiconfig/llms`, addGetAuthorization(accessString)).then(r => r.json())
                ])
                    .then(([provs, llms]: [ILlmProvider[], ILlm[]]) => { setAiProviders(provs); setAiLlms(llms); setShowAiModels(true) })
                    .catch(() => { setAiProviders([]); setAiLlms([]); setShowAiModels(true) })
                break
            case MenuDrawerOption.RestartKwirth:
                setMsgBox(MsgBoxYesNo('Restart Kwirth',`This action will restart the Kwirth instance and users won't be able to work during 7 to 10 seconds. In addition, all volatile API keys will be deleted. Do you want to continue?`,setMsgBox, (button) => {
                    if (button===MsgBoxButtons.Yes) {
                        fetch (`${backendUrl}/managekwirth/restart`, addGetAuthorization(accessString))
                    }
                }))
                break
            case MenuDrawerOption.About:
                setShowAbout(true)
                break
            case MenuDrawerOption.Exit:
                setLogged(false)
                break
        }
    }

    const handleDownload = (content:string, filename:string,  mimeType:string='text/plain') => {
        const blob = new Blob([content], { type: mimeType })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
    }

    const handleUpload = (event:any) => {
        setMenuDrawerOpen(false)
        const file = event.target.files[0]
        if (file) {
            const reader = new FileReader()
            reader.onload = (e:any) => {
                const allWorkspaces = JSON.parse(e.target.result) as Record<string,any>
                setPendingImportData(allWorkspaces)
                setWorkspacePickerNames(Object.keys(allWorkspaces))
                setWorkspacePickerMode('import')
            }
            reader.readAsText(file)
        }
    }

    const onWorkspacePickerConfirm = (selected: string[]) => {
        if (workspacePickerMode === 'export') {
            const content: Record<string,any> = {}
            for (const name of selected) content[name] = pendingExportData[name]
            handleDownload(JSON.stringify(content), `${user?.id}-export-${new Date().toLocaleDateString()+'-'+new Date().toLocaleTimeString()}.kwirth.json`)
        } else if (workspacePickerMode === 'import') {
            for (const name of selected)
                fetch(`${backendUrl}/store/${user?.id}/workspaces/${name}`, addPostAuthorization(accessString, JSON.stringify(pendingImportData[name])))
        }
        setWorkspacePickerMode(null)
    }

    const onSettingsUserClosed = (ok:boolean) => {
        setShowSettingsUser(false)
        if (ok && user) writeLoggedUserSettings(user)
    }

    // the dialog has already persisted to /core/settings and returns the effective values to us;
    // here we only refresh the in-memory copy ManageClusters consumes
    const onSettingsKwirthClosed = (savedSettings:IKwirthSettings|undefined) => {
        setShowSettingsKwirth(false)
        if (!savedSettings?.metricsInterval) return
        let cluster = clusters.find(c => c.home)
        if (cluster && cluster.kwirthData) cluster.kwirthData.metricsInterval = savedSettings.metricsInterval
    }

    const onRenameTabClosed = (newname:string|undefined) => {
        setShowRenameLog(false)
        if (!selectedTab.current || !newname) return
        selectedTab.current.name = newname
    }
 
    /*
        Saves the user's cluster list (everything but the home entry). Used by Manage clusters on close and by a
        sign-in to a LOGIN cluster, which keeps the key it obtained in its entry (plans/completed/cluster-login, D2).
        Returns whether it was sent: false when the list was never loaded.
    */
    const saveClusterList = (cc: Cluster[]): boolean => {
        let otherClusters = cc.filter (c => !c.home)
        /*  🔴 Si la lista no se pudo LEER al arrancar, no se escribe. El POST manda la lista completa, y
            mandar la de una memoria que nunca se llenó borra los clusters del usuario con sus API keys —
            que no se pueden recuperar de un ConfigMap. Mejor negarse a guardar y decirlo. */
        if (!clustersLoadedRef.current) {
            notify(undefined, ENotifyLevel.ERROR, 'Your cluster list was never loaded, so it will NOT be saved (saving now would erase it). Reload the page and try again')
            return false
        }
        let payload=JSON.stringify(otherClusters)
        /*  🔴 Se COMPRUEBA que se ha guardado. Esto se mandaba y nadie miraba la respuesta: el día que el
            back no pudo escribir el store —el id del usuario era un email y el nombre del ConfigMap salía
            inválido— la lista se quedó solo en memoria. El usuario añadió un cluster, lo probó, lo usó, y
            al recargar había desaparecido sin que nada lo hubiera dicho. Un guardado que falla en silencio
            es peor que uno que no se intenta. */
        fetch (`${backendUrl}/store/${user?.id}/clusters/list`, addPostAuthorization(accessString, payload))
            .then (resp => { if (!resp.ok) notify(undefined, ENotifyLevel.ERROR, `Your cluster list could not be saved (HTTP ${resp.status}). It will be lost when you reload`) })
            .catch (err => notify(undefined, ENotifyLevel.ERROR, `Your cluster list could not be saved: ${err}. It will be lost when you reload`))
        return true
    }

    /*
        A LOGIN cluster was just signed in to from the resource selector: its entry already holds the key. It is
        saved with the list —so the session survives a reload and works from another browser until it expires—
        and the cluster is read with it, so its channels are known before it is used.
    */
    const onClusterSignedIn = async (signedIn: Cluster): Promise<void> => {
        saveClusterList(clusters)
        await readClusterInfo(signedIn, notify)
        setClusters([...clusters])
        setChannelMessageAction({ action: EChannelRefreshAction.REFRESH })
    }

    const onManageClustersClosed = (cc:Cluster[]) => {
        setShowManageClusters(false)
        if (!saveClusterList(cc)) {
            setClusters([...cc])
            clustersRef.current = [...cc]
            return
        }
        setClusters([...cc])
        // El ref se sincroniza en un efecto, o sea DESPUÉS de pintar: se adelanta aquí para que la
        // reevaluación de abajo compare contra la lista nueva y no contra la que acabamos de sustituir.
        clustersRef.current = [...cc]
        // Las conexiones federadas vivas apuntan a la dirección que leyeron al abrirse. Si acaba de
        // cambiar, hay que soltarlas: si no, esta pestaña sigue informando de un cluster que ya no está
        // donde dice, y otra recién abierta dirá lo contrario.
        for (const refresh of fedRefreshRef.current) refresh()
    }

    const onFirstTimeLoginClose = (exit:boolean) => {
        setFirstLogin(false)
        if (exit) setLogged(false)
    }

    const formatTabName = (tab : ITabObject) => {
        if (!tab.name) return <>noname</>
        let icon = <Box sx={{minWidth:'24px'}}/>
        if (tab.channel) icon = getChannelIconOf(tab.channel)
        let name = tab.name
        if (name.length>20) name = tab.name.slice(0, 8) + '...' + tab.name.slice(-8)
        // a tab in its own window says so (plans/completed/tab-popout, D5)
        return <>{icon}&nbsp;{name}{isPoppedOut(tab) && <>&nbsp;<Launch sx={{ fontSize: 14 }} titleAccess='In its own window' /></>}</>
    }

    const hasAdminScope = () => {
        if (!user) return false
        let resources = parseResources(user.accessKey.resources)
        return resources.some(r => r.scopes.split(',').includes('admin'))
    }

    const onHomepageSelectTab = async (tab: ITabSummary): Promise<void> => {
        let cluster = clusters.find(c => c.name === tab.channelObject.clusterName)
        if (cluster && user) {
            let clonedTab:ITabSummary = JSON.parse(JSON.stringify(tab))
            await fillTabSummary(clonedTab)
            await populateTabObject(user, clonedTab.name, clonedTab.channel, cluster, clonedTab.channelObject.view, clonedTab.channelObject.namespace, clonedTab.channelObject.group, clonedTab.channelObject.pod, clonedTab.channelObject.container, false, false, undefined)
            onClickChannelStart()
            setRefresh(Math.random())
        }
        else {
            notify(undefined, ENotifyLevel.ERROR, `Cluster ${tab.channelObject.clusterName} does not exist in your clusters list`)
        }
    }

    const onHomepageRestoreParameters = async (tab: ITabSummary): Promise<void> => {
        let cluster = clusters.find(c => c.name === tab.channelObject.clusterName)
        if (cluster) {
            setResourceSelected( {
                view:tab.channelObject.view,
                name: tab.name,
                controllers: tab.channelObject.group.split(','),
                clusterName: tab.channelObject.clusterName,
                containers: tab.channelObject.container.split(','),
                pods:tab.channelObject.pod.split(','),
                namespaces: tab.channelObject.namespace.split(','),
                channelId: tab.channel
            })
        }
    }

    const onHomepageSelectWorkspace = (workspace: IWorkspaceSummary): void => {
        loadWorkspace(workspace.name, true)
    }

    const onHomepageRestoreWorkspace = (workspace: IWorkspaceSummary): void => {
        loadWorkspace(workspace.name, false)
    }
    
    const onHomepageUpdateTabs = (last: ITabSummary[], fav: ITabSummary[]): void => {
        const uid = user?.id ?? ''
        localStorage.setItem(`lastTabs.${uid}`, JSON.stringify(last))
        localStorage.setItem(`favTabs.${uid}`, JSON.stringify(fav))
        setLastTabs(last)
        setFavTabs(fav)
    }

    const onHomepageUpdateWorkspaces = (last: IWorkspaceSummary[], fav: IWorkspaceSummary[]): void => {
        const uid = user?.id ?? ''
        localStorage.setItem(`lastWorkspaces.${uid}`, JSON.stringify(last))
        localStorage.setItem(`favWorkspaces.${uid}`, JSON.stringify(fav))
        setLastWorkspaces(last)
        setFavWorkspaces(fav)
    }
    
    const onSelectHome = () => {
        selectedTab.current = undefined
        setChannelMessageAction({action : EChannelRefreshAction.REFRESH})
    }

    const showNotifications = (event:any) => {
        setNotificationMenuAnchorParent(event.currentTarget)
    }

    const onLoginClosed = (user:IUser|undefined, firstTime:boolean) => {
        if (user) {
            autoStartedRef.current = false
            canExitFullscreenRef.current = user.exitFullScreen !== false
            if (user.startChannel) setAutoStartPending(true)
            setLogged(true)
            setFirstLogin(firstTime)
            setUser(user)
            const as = user.accessKey.id + '|' + user.accessKey.type + '|' + user.accessKey.resources
            setAccessString(as)
            setCurrentWorkspaceName('untitled')
            setCurrentWorkspaceDescription('No description yet')
            clearTabs()
            setFullscreenTab(undefined)   // no heredar el fullscreen del usuario anterior (salio sin limpiarlo)
            fetch(`${backendUrl}/core/license`, addGetAuthorization(as))
                .then(r => r.ok ? r.json() : null)
                .then(data => { if (data && data.customerId) setLicenseInfo(data) })
                .catch(() => {})
        }
        else {
            setLogged(false)
            setRefresh(Math.random())
        }
    }

    // SSO handoff: on coming back from the IdP the back end redirects with ?sso=<code> (or
    // ?ssoerror=<reason>). We exchange the code (single use) for the ILoginResponse and start the session.
    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const sso = params.get('sso')
        const ssoerror = params.get('ssoerror')
        const signup = params.get('signup')
        if (!sso && !ssoerror && !signup) return
        const loginExt = params.get('loginExt')
        params.delete('sso')
        params.delete('ssoerror')
        params.delete('signup')
        const remaining = params.toString()
        window.history.replaceState({}, '', window.location.pathname + (remaining ? '?' + remaining : ''))
        // not a user, but the IdP lets them ask for access: the dialog takes it from here
        if (signup) {
            setSignupCode(signup)
            return
        }
        if (ssoerror) {
            // a back end newer than this front end may send an outcome it does not know yet
            const known = (Object.values(ESsoResult) as string[]).includes(ssoerror)
            const ssoMsg = known ? SSO_RESULT_MESSAGES[ssoerror as ESsoResult] : `Single Sign-On failed (${ssoerror}).`
            setMsgBox(MsgBoxOkError('Login', ssoMsg, setMsgBox))
            return
        }
        (async () => {
            try {
                const resp = await fetch(`${props.backendUrl}/core/auth/exchange`, addPostAuthorization('', JSON.stringify({ code: sso })))
                if (resp.status !== 200) {
                    setSsoExchangePending(false)
                    setMsgBox(MsgBoxOkError('Login', 'Single Sign-On session could not be established.', setMsgBox))
                    return
                }
                const login = await resp.json() as ILoginResponse
                const ssoUser:IUser = { id: login.id, name: login.name, password: '', accessKey: login.accessKey, resources: '', startChannel: login.startChannel, exitFullScreen: login.exitFullScreen, enabledChannels: login.enabledChannels }
                if (loginExt) {
                    try {
                        const cfgResp = await fetch(`${props.backendUrl}/core/logins/${loginExt}/config`)
                        if (cfgResp.ok) {
                            const cfg = await cfgResp.json()
                            const requiredChannel = cfg.startChannel as string | undefined
                            const isAdmin = parseResources(ssoUser.accessKey.resources).some(r => r.scopes.split(',').includes('admin'))
                            if (requiredChannel && !isAdmin && ssoUser.enabledChannels != null && ssoUser.enabledChannels.length > 0 && !ssoUser.enabledChannels.includes(requiredChannel)) {
                                setSsoExchangePending(false)
                                setLoginExtError(`Your account does not have access to the '${requiredChannel}' channel.`)
                                return
                            }
                            if (requiredChannel) ssoUser.startChannel = requiredChannel
                        }
                    }
                    catch {}
                }
                setSsoExchangePending(false)
                onLoginClosed(ssoUser, false)
            }
            catch {
                setSsoExchangePending(false)
                setMsgBox(MsgBoxOkError('Login', 'Error contacting Kwirth backend for SSO.', setMsgBox))
            }
        })()
    }, [])

    const onContextSelectorLocal = async (name:string, accessKey: AccessKey) => {
        setCurrentWorkspaceName('untitled')
        setCurrentWorkspaceDescription('No description yet')
        clearTabs()
        let userId = localStorage.getItem('electronUser')
        if (!userId) {
            userId = uuid()
            localStorage.setItem('electronUser', userId)
        }
        let user:IUser = {
            id: userId,
            name: 'Kwirth Electron',
            password: '',
            accessKey: accessKey,
            resources: '',
        }
        let asStr = user.accessKey.id + '|' + user.accessKey.type + '|' + user.accessKey.resources
        setAccessString(asStr)
        setUser(user)
        await readLoggedUserSettings()

        let srcCluster = await loadSourceCluster(backendUrl, asStr)
        if (!srcCluster) {
            setMsgBox(MsgBoxOkError('KwirthDesktop start', 'Could not get source cluster info, so you will back to login page trying to be more lucky.', setMsgBox,  (b:MsgBoxButtons) => {
                setLogged(false)
            }))
            return
        }

        /*
            The tab the desktop opens: the channel its launcher names (props.startChannel), as the user's
            startup channel. The startup-channel effect opens it once its plugin's front has loaded, and
            opens nothing if it is not installed. It used to open Magnify here, by name.
        */
        /*
            🔴 The guard the start-up effect reads, cleared HERE because the desktop never logs in: it
            comes in through the cluster selector, so `onLoginClosed` —the only other place that clears
            it— does not run. Without this the FIRST context opened Magnify and every one after it landed
            on the home page, because the ref was still true from the first.
        */
        autoStartedRef.current = false
        if (props.startChannel) setAutoStartPending(true)
        if (props.startChannel) setUser({ ...user, startChannel: props.startChannel, startView: EInstanceConfigView.CLUSTER })
        setFirstLogin(false)
        setLogged(true)
    }

    /*
        Enters ANOTHER Kwirth with a credential of its own and no login: the desktop's 'remote (Kwirth)' contexts and
        the remote tabs. Returns false when that Kwirth could not be read.
    */
    const enterKwirth = async (url:string, accessString:string, user:IUser): Promise<boolean> => {
        setBackendUrl(url)
        setAccessString(accessString)
        setCurrentWorkspaceName('untitled')
        setCurrentWorkspaceDescription('No description yet')
        clearTabs()
        setUser(user)
        await readLoggedUserSettings()
        return await loadSourceCluster(url, accessString) !== undefined
    }

    // A remote tab: what the window that holds this one sends, at first and every time it changes
    const applyRemoteConnection = (connection: IRemoteFrontConnection) => {
        const home = clustersRef.current.find(c => c.home)
        const previousKey = home?.accessString
        setBackendUrl(connection.backendUrl)
        setAccessString(connection.accessString)
        setUser(previous => previous && { ...previous, accessKey: accessKeyDeserialize(connection.accessString) })
        if (!home) return
        // the tabs read the url from their cluster's entry (bindClusterUrl); the key, each has its own copy
        home.url = connection.backendUrl
        home.accessString = connection.accessString
        for (const tab of tabs.current) {
            if (tab.channelObject.accessString === previousKey) tab.channelObject.accessString = connection.accessString
        }
    }

    useEffect(() => {
        if (!props.remote) return
        let mode = props.remote.connection.mode
        let entered = false
        props.remote.onChange(connection => {
            if (connection.mode !== mode) {
                mode = connection.mode
                setMode(mode)
            }
            if (entered) {
                applyRemoteConnection(connection)
                return
            }
            entered = true
            const user: IUser = {
                id: connection.userName,
                name: connection.userName,
                password: '',
                accessKey: accessKeyDeserialize(connection.accessString),
                resources: ''
            }
            enterKwirth(connection.backendUrl, connection.accessString, user)
                .then(ok => { if (ok) setLogged(true); else setRemoteError('This Kwirth could not be read.') })
                .catch(err => setRemoteError(`This Kwirth could not be read: ${err}`))
        })
    }, [])

    const onContextSelectorRemote = async (name:string, url:string, accessString:string) => {
        let userId = localStorage.getItem('electronUser')
        if (!userId) {
            userId = uuid()
            localStorage.setItem('electronUser', userId)
        }
        let user:IUser = {
            id: userId,
            name: 'Kwirth Electron',
            password: '',
            accessKey: accessKeyDeserialize(accessString),
            resources: '',
        }
        if (!await enterKwirth(url, accessString, user)) {
            setMsgBox(MsgBoxOkError('KwirthDesktop start', 'Could not get source cluster info, so you will back to login page trying to be more lucky.', setMsgBox,  (b:MsgBoxButtons) => {
                setLogged(false)
            }))
            return
        }

        // The same reset as the local path, and for the same reason: the selector is the desktop's way in.
        autoStartedRef.current = false
        if (props.startChannel) setAutoStartPending(true)
        /*
            🔴 CLUSTER, the same as onContextSelectorLocal — not the 'default' namespace this used to ask
            for.

            The core accepts a CLUSTER channel, which is what Magnify is, ONLY when the view is CLUSTER
            (index.ts, the branch that hands it '*all'). Anything else falls through to the branch that
            matches pods, and a channel declaring `resourced: false` has none to match, so the answer was
            'Access denied: there are no filters that match requested instance config' — with a
            `cluster,admin::::` key, which grants everything.

            The mismatch had been here all along and never ran: this path did not clear the start-up
            guard, so the remote desktop never got as far as opening its channel. Clearing it on
            2026-10-19 is what made the line reachable, and the bug visible.
        */
        if (props.startChannel) setUser({ ...user, startChannel: props.startChannel, startView: EInstanceConfigView.CLUSTER })
        setFirstLogin(false)
        setLogged(true)
    }
    
    // Settings, export and import are always this Kwirth's, whatever cluster the resource selector is on (plans/remote, D5)
    const homeCluster = clusters.find(c => c.home)

    if (!logged && props.remote) {
        return (
            <ThemeProvider theme={theme}>
                <CssBaseline />
                <Box sx={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    { remoteError ? <Typography color='error' data-testid='remote-error'>{remoteError}</Typography> : <CircularProgress /> }
                </Box>
            </ThemeProvider>
        )
    }

    if (!logged) {
        //if (props.isDesktop) {
        if (props.auth === 'kubeconfig') {
            return <div style={{ backgroundImage:`url('./turbo-pascal.png')`, backgroundPosition: 'center', backgroundSize: 'cover', backgroundRepeat: 'no-repeat', width: '100vw', height: '100vh' }} >
                <SessionContext.Provider value={{ user, accessString: accessString, logged, backendUrl }}>
                    <ContextSelector onContextSelectorLocal={onContextSelectorLocal} onContextSelectorRemote={onContextSelectorRemote} isDesktop={props.isDesktop}/>
                </SessionContext.Provider>
            </div>
        }
        else {
            if (ssoExchangePending) {
                return (
                    <Box sx={{ position: 'fixed', inset: 0, bgcolor: 'background.default', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <CircularProgress />
                    </Box>
                )
            }
            return (
                <div style={{ backgroundImage:`url('./turbo-pascal.png')`, backgroundPosition: 'center', backgroundSize: 'cover', backgroundRepeat: 'no-repeat', width: '100vw', height: '100vh' }} >
                    <SessionContext.Provider value={{ user, accessString: accessString, logged, backendUrl }}>
                        {loginExtSlug
                            ? <LoginExtensionPage slug={loginExtSlug} backendUrl={backendUrl} methods={props.authMethods} initialError={loginExtError} onClose={onLoginClosed} onNotFound={() => { const p = new URLSearchParams(window.location.search); p.delete('loginExt'); window.history.replaceState({}, '', window.location.pathname + (p.toString() ? '?' + p.toString() : '')); setLoginExtSlug(undefined) }} />
                            : <Login methods={props.authMethods} onClose={onLoginClosed} key={refresh} />
                        }
                        { signupCode &&
                            <SignupDialog backendUrl={backendUrl} code={signupCode}
                                onSent={() => { setSignupCode(undefined); setMsgBox(MsgBoxOk('Request access', 'Your request has been sent. An administrator will review it; until then you will not be able to sign in.', setMsgBox)) }}
                                onRefused={(result) => { setSignupCode(undefined); setMsgBox(MsgBoxOkError('Request access', result ? SSO_RESULT_MESSAGES[result] : 'Your request could not be accepted. Try signing in again.', setMsgBox)) }}
                                onExpired={() => { setSignupCode(undefined); setMsgBox(MsgBoxOkError('Request access', 'The request expired. Sign in again to ask for access.', setMsgBox)) }}
                                onCancel={() => setSignupCode(undefined)} />
                        }
                        { msgBox }
                    </SessionContext.Provider>
                </div>
            )
        }
    }

    return (
        <ThemeProvider theme={theme}>
            <CssBaseline />
            {logged && (!themeReady || autoStartPending) && (
                <Box sx={{ position: 'fixed', inset: 0, zIndex: 9999, bgcolor: mode === 'dark' ? '#121212' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <CircularProgress />
                </Box>
            )}
            <SessionContext.Provider value={{ user, accessString: accessString, logged, backendUrl }}>
                { !fullscreenTab &&
                    <AppBar position='sticky' elevation={0} sx={{ zIndex: 1300, height:'64px', ...(props.remote ? { borderLeft: `6px solid ${clusterColor(props.remote.connection.clusterName, mode).dot}` } : {}) }}>
                    <Toolbar>
                        <IconButton size='large' edge='start' color='inherit' aria-label='menu' sx={{ mr: 1 }} onClick={() => setMenuDrawerOpen(prev => !prev)}><Menu /></IconButton>
                        <Typography component='div' sx={{ ml:1, flexGrow: 1 }}>
                            Kwirth - {clusters.find(c => c.name === selectedClusterName)?.clusterInfo?.name}
                            {(() => {
                                // Show the cluster of the selected tab next to the home cluster, so it is always
                                // obvious which cluster the active tab talks to. Highlight it when it differs from home.
                                const tabClusterName = selectedTab.current?.channelObject?.clusterName
                                if (!tabClusterName) return null
                                const tabCluster = clusters.find(c => c.name === tabClusterName)
                                const tabLabel = tabCluster?.clusterInfo?.name ?? tabClusterName
                                const differsFromHome = tabClusterName !== selectedClusterName
                                return <Typography component='span' sx={{ ml: 1, ...(differsFromHome ? { fontWeight: 700, color: 'warning.light' } : { opacity: 0.75 }) }}>({tabLabel})</Typography>
                            })()}
                        </Typography>
                        {/* <Tooltip title={<div style={{textAlign:'center'}}>{currentWorkspaceName}<br/><br/>{currentWorkspaceDescription}</div>} sx={{ mr:2}} slotProps={{popper: {modifiers: [{name: 'offset', options: {offset: [0, -12]}}]}}}>
                            <Typography variant='h6' component='div' sx={{mr:2, cursor:'default'}}>{currentWorkspaceName}</Typography>
                        </Tooltip> */}
                        <Tooltip title={<>Notifications</>}>
                            {notifications.current.length>0? 
                                <IconButton onClick={showNotifications}>
                                    <NotificationsActive sx={{color:notifications.current.some(n => n.level === ENotifyLevel.ERROR)? 'red':notifications.current.some(n => n.level === ENotifyLevel.WARNING)?'orange':'lightgray'}}/>
                                </IconButton>
                                :
                                <IconButton onClick={showNotifications}>
                                    <Notifications sx={{color:'white'}}/>
                                </IconButton>
                            }
                        </Tooltip>
                        <FormControlLabel control={<Switch size='small' onClick={toggleColorMode} checked={mode==='dark'}/>} label={mode === 'light' ? 'light' : 'dark'} labelPlacement='bottom'/>
                        <Tooltip title={<div style={{textAlign:'center'}}>{user?.id}<br/>{user?.name}<br/>[{user && parseResources(user.accessKey.resources).map(r=>r.scopes).join(',')}]{licenseInfo && <><br/>customer: {licenseInfo.customerId}<br/>expires: {licenseInfo.expiry}</>}</div>} sx={{ mr:2 }} slotProps={{popper: {modifiers: [{name: 'offset', options: {offset: [0, -6]}}]}}}>
                            {licenseInfo ? <AccountCircle/> : <Person/>}
                        </Tooltip>
                    </Toolbar>
                    </AppBar>
                }

                { !fullscreenTab &&
                    <Drawer sx={{ flexShrink: 0, '& .MuiDrawer-paper': {mt: '64px'} }} anchor="left" open={menuDrawerOpen} onClose={() => setMenuDrawerOpen(false)}>
                        <Stack direction={'column'}>
                            <MenuDrawer optionSelected={menuDrawerOptionSelected} uploadSelected={handleUpload} selectedClusterName={homeCluster?.name} hasAdminScope={hasAdminScope()} remote={props.remote !== undefined}/>
                        </Stack>
                    </Drawer>
                }

                { !fullscreenTab && 
                    <ResourceSelector clusters={clusters.filter(c => c.inUse !== false)} backChannels={backChannels} onAdd={(res) => onResourceSelectorAdd(res, false, undefined)} onChangeCluster={onChangeCluster} sx={{ mt:1, ml:1 }} tabs={tabs.current} data-refresh={channelMessageAction} resourceSelected={resourceSelected} frontChannels={frontChannels} enabledChannels={user?.enabledChannels} onOpenClusters={recheckClusters} onClusterSignedIn={onClusterSignedIn} channelBlockedReason={channelBlockedReason}/>
                }
                
                <Stack
                    direction={'column'}
                    sx={{
                        display: 'flex',
                        flexDirection: 'column',
                        minHeight:0,
                        height:'100%',
                        flexGrow:1
                    }}>
                    { !fullscreenTab && 
                        <Stack
                            direction={'row'}
                            sx={{
                                alignItems: 'end',
                                borderBottom: 1,
                                borderColor: 'divider',
                                mt:1
                            }}>
                            <Tabs value={selectedTab.current? false : 0} sx={{minWidth:'100px', minHeight: '48px', height: '48px'}}>
                                <Tab key={'0'} label={<Home/>} value={0} onClick={onSelectHome}/>
                            </Tabs>
                            { tabs.current.length>0 &&
                                <Tabs value={selectedTab.current? tabs.current.indexOf(selectedTab.current) : false} onChange={onChangeTab} variant='scrollable' scrollButtons='auto' sx={{
                                    ml: "-16px",
                                    minHeight: '48px',
                                    height: '48px',
                                    '& .MuiTab-root': {
                                        minHeight: '48px', height: '48px', paddingTop: 0, paddingBottom: 0, borderRadius: '8px 8px 0 0', backgroundColor: 'background.paper', textTransform: 'none', paddingLeft: '12px',
                                    },
                                    '& .MuiTab-root .MuiTouchRipple-root': {
                                        borderTopLeftRadius: '8px',
                                        borderTopRightRadius: '8px'
                                    }
                                }} 
                                    slotProps={{
                                        indicator: { style: { display: 'none' } }
                                    }}
                                >
                                    {   tabs.current.map((tab:ITabObject, index) => {
                                            return <Tab component='span' ref={(el) => tab.headerEl === el} key={tab.id} label={formatTabName(tab)} value={index}
                                                style={{ borderLeft: `6px solid ${getTabColor(tab)}`, borderTop: '1px solid #888888', borderRight: '1px solid #888888', boxSizing: 'border-box', backgroundColor: clusterColor(tab.channelObject?.clusterName ?? '', mode).tabBg }}
                                                icon={
                                                    tab === selectedTab.current ? 
                                                        <IconButton onClick={(event) => setAnchorMenuTab(event.currentTarget)}>
                                                            <SettingsIcon fontSize='small' color='primary'/>
                                                        </IconButton>
                                                        :
                                                        <Box sx={{minWidth:'36px'}}/>
                                                } 
                                                iconPosition='end'
                                                sx={{
                                                    borderRadius: '10px 10px 0 0',
                                                    '& .MuiTouchRipple-root': {
                                                        borderTopLeftRadius: '8px',
                                                        borderTopRightRadius: '8px',
                                                    }}
                                                }
                                            />
                                        })
                                    }
                                </Tabs>
                            }
                            <Typography sx={{ flexGrow: 1 }}></Typography>
                        </Stack>
                    }
                    { selectedTab.current &&
                        <Box sx={isKeptMounted(selectedTab.current) ? {} : { display: 'flex', flexDirection: 'column', flexGrow:1, height:'100%', minHeight:0 }}>
                            { anchorMenuTab && <MenuTab onClose={() => setAnchorMenuTab(null)} optionSelected={menuTabOptionSelected} anchorMenuTab={anchorMenuTab} tabs={tabs.current} selectedTab={selectedTab.current} selectedTabIndex={selectedTab.current? tabs.current.indexOf(selectedTab.current) : -1} backChannels={backChannels}/>}
                            {(() => {
                                // Mutate isFullscreen onto the LIVE channelObject and pass that reference (do NOT spread
                                // into a copy): webSocket is assigned later on the original object (on socket connect), and
                                // channels that wire handlers once — e.g. magnify's create/edit/delete — would otherwise
                                // capture a stale copy whose webSocket is undefined.
                                // A tab in its own window is painted THERE (plans/completed/tab-popout): here, where it is and the way back
                                const outTab = selectedTab.current
                                if (outTab && isPoppedOut(outTab)) return (
                                    <Stack spacing={2} sx={{ alignItems: 'center', mt: '20vh' }} data-testid='popout-placeholder'>
                                        <Launch fontSize='large' color='disabled' />
                                        <Typography>This tab is in its own window.</Typography>
                                        <Stack direction='row' spacing={1}>
                                            <Button variant='outlined' size='small' onClick={() => focusPopout(outTab)}>Show window</Button>
                                            <Button variant='outlined' size='small' onClick={() => popIn(outTab)}>Bring it back</Button>
                                        </Stack>
                                    </Stack>
                                )
                                if (isKeptMounted(selectedTab.current)) return null      // painted below, with the hidden ones
                                const co = selectedTab.current?.channelObject
                                const tabForFullscreen = selectedTab.current
                                if (co) {
                                    co.isFullscreen = fullscreenTab !== undefined
                                    // the same as the tab menu's 'Full screen', for a channel that draws its own control for it
                                    co.enterFullscreen = () => setFullscreenTab(tabForFullscreen)
                                    co.exitFullscreen = () => setFullscreenTab(undefined)
                                }
                                // by its id, not its name: two tabs with the same name must not share the content's state
                                const content = <TabContent key={selectedTab.current?.id} channel={selectedTab.current?.channel} channelObject={co} />
                                const assignedId = themeAssignments[selectedTab.current?.channel.channelId ?? '']
                                // read themeScriptsVersion so this IIFE re-runs each time a theme script finishes loading
                                const assignedThemeFactory = assignedId && themeScriptsVersion >= 0 ? window.__kwirth_themes__?.[assignedId] : undefined
                                if (!assignedThemeFactory) return content
                                // strip cssVariables so the inner ThemeProvider works via React context only,
                                // avoiding conflicts with the outer theme's CSS variables on :root
                                const { cssVariables: _cv, ...pluginThemeOpts } = assignedThemeFactory.getThemeOptions(mode)
                                return <ThemeProvider theme={createTheme(pluginThemeOpts)}>{content}</ThemeProvider>
                            })()}
                        </Box>
                    }
                    {/*
                        The tabs whose content stays mounted (requirements.keepMounted): shown or hidden, never unmounted.
                        In the order of their id and not of the tabs: an iframe that moves in the document loads again.
                    */}
                    { tabs.current.filter(isKeptMounted).sort((a, b) => a.id.localeCompare(b.id)).map(tab =>
                        <Box key={tab.id} data-testid='kept-tab' sx={{ display: tab === selectedTab.current ? 'flex' : 'none', flexDirection: 'column', flexGrow: 1, height: '100%', minHeight: 0 }}>
                            <TabContent channel={tab.channel} channelObject={tab.channelObject} />
                        </Box>
                    )}
                    { !selectedTab.current &&
                        <Box sx={{ display: 'flex', flexDirection: 'column', height:'100%', minHeight:0 }}>
                            {(() => {
                                const isExtensionLicensed = (type: string, id: string) => licenseInfo ? (licenseInfo.extensions[type]?.includes(id) ?? false) : true
                                const getClusterEvents = async (clusterName: string, limit = 25) => {
                                    const cluster = clusters.find(c => c.name === clusterName)
                                    if (!cluster) return []
                                    try {
                                        const res = await fetchProvider(cluster, 'events', `?limit=${limit}`)
                                        if (!res.ok) return []
                                        const items = await res.json() as IRawKubeEvent[]
                                        // project raw kube events to the summary shape consumed by homepages (IClusterEvent)
                                        return items.map(e => ({
                                            time: String(e.lastTimestamp ?? e.eventTime ?? e.firstTimestamp ?? ''),
                                            type: e.type ?? '',
                                            reason: e.reason ?? '',
                                            namespace: e.involvedObject?.namespace,
                                            object: `${e.involvedObject?.kind ?? ''}/${e.involvedObject?.name ?? ''}`,
                                            message: e.message ?? '',
                                        }))
                                    } catch { return [] }
                                }
                                const getClusterMetrics = async (clusterName: string) => {
                                    const cluster = clusters.find(c => c.name === clusterName)
                                    if (!cluster) return null
                                    // Same reason as the poll above: outside Kubernetes there is no metrics
                                    // provider to ask. null is what a homepage extension already handles.
                                    if (cluster.kwirthData?.clusterType === EClusterType.NONE) return null
                                    try {
                                        const res = await fetchProvider(cluster, 'metrics', '/usage/cluster')
                                        if (!res.ok) return null
                                        const data = await res.json()
                                        return { cpu: data.cpuUsage as number, memory: data.memoryUsage as number, vcpus: data.vcpus as number, totalMemoryBytes: data.memory as number, pods: data.pods as number, maxPods: data.maxPods as number }
                                    } catch { return null }
                                }
                                const homepageProps = { lastTabs, favTabs, lastWorkspaces, favWorkspaces, onHomepageSelectTab, onRestoreTabParameters: onHomepageRestoreParameters, onSelectWorkspace: onHomepageSelectWorkspace, onRestoreWorkspace: onHomepageRestoreWorkspace, frontChannels, onUpdateTabs: onHomepageUpdateTabs, cluster: clusters.find(c => c.name === selectedClusterName), clusters, onUpdateWorkspaces: onHomepageUpdateWorkspaces, dataCpu: dataCpu.current, dataMemory: dataMemory.current, dataNetwork: dataNetwork.current, isExtensionLicensed, getClusterEvents, getClusterMetrics, config: homepageConfig }
                                const ext: IHomepageExtension | undefined = activeHomepageId ? window.__kwirth_homepages__?.[activeHomepageId] : undefined
                                const pendingSaved = !activeHomepageId && !!localStorage.getItem('kwirth.homepage')
                                return ext ? <ext.Component {...homepageProps} /> : pendingSaved ? null : <Homepage {...homepageProps} />
                            })()}
                        </Box>
                    }

                </Stack>

                { showRenameTab && <RenameTab onClose={onRenameTabClosed} tabs={tabs.current} oldname={selectedTab.current?.name}/> }
                { showSaveWorkspace && <SaveWorkspace onClose={onSaveWorkspaceClosed} name={currentWorkspaceName} description={currentWorkspaceDescription} values={workspaces} /> }
                { showSelectWorkspace && <SelectWorkspace onSelect={onSelectWorkspaceClosed} values={workspaces} action={selectWorkspaceAction}/> }
                { workspacePickerMode && <WorkspacePickerDialog title={workspacePickerMode === 'export' ? 'Select workspaces to export' : 'Select workspaces to import'} workspaceNames={workspacePickerNames} onConfirm={onWorkspacePickerConfirm} onCancel={() => setWorkspacePickerMode(null)} /> }
                { showManageClusters && <ManageClusters onClose={onManageClustersClosed} clusters={clusters} notify={notify}/> }
                { remoteSignIn && <ClusterLoginDialog cluster={remoteSignIn.cluster} reason={remoteSignIn.cluster.accessString ? EClusterLoginReason.EXPIRED : EClusterLoginReason.NO_SESSION}
                    onSignedIn={signedIn => { setRemoteSignIn(undefined); void onClusterSignedIn(signedIn).finally(() => remoteSignIn.done(true)) }}
                    onCancel={() => { setRemoteSignIn(undefined); remoteSignIn.done(false) }} /> }
                { showApiSecurity && <ManageApiSecurity onClose={() => setShowApiSecurity(false)} /> }
                { showUserSecurity && <ManageUserSecurity onClose={() => setShowUserSecurity(false)} /> }
                { showPluginManagerDialog && <ExtensionManagerDialog
                    descriptor={makePluginDescriptor({ onPluginLoaded: loadPluginFront, onPluginUnloaded: unloadPluginFront })}
                    onClose={() => setShowPluginManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showProviderManagerDialog && <ExtensionManagerDialog descriptor={providerDescriptor} onClose={() => setShowProviderManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showIdpManagerDialog && <ExtensionManagerDialog descriptor={makeIdpDescriptor({ loadInstances: loadIdpInstances })} onClose={() => setShowIdpManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showSenderManagerDialog && <ExtensionManagerDialog descriptor={senderDescriptor} onClose={() => setShowSenderManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showWebhookManagerDialog && <ExtensionManagerDialog descriptor={webhookDescriptor} onClose={() => setShowWebhookManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showThemeManagerDialog && <ExtensionManagerDialog
                    descriptor={makeThemeDescriptor({ activeThemeName, assignments: themeAssignments, onAssignmentsChange: setThemeAssignments, onThemeLoad: onThemeInstalled, onThemeUnload: onThemeUninstalled, saveAssignments: saveThemeAssignments })}
                    onClose={() => setShowThemeManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showHomepageManagerDialog && <ExtensionManagerDialog
                    descriptor={makeHomepageDescriptor({ activeHomepageId, onActivate: onHomepageActivate, onHomepageLoad: onHomepageInstalled, onHomepageUnload: onHomepageUninstalled })}
                    onClose={() => setShowHomepageManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showDocsManagerDialog && <ExtensionManagerDialog descriptor={makeDocsDescriptor(backendUrl)} onClose={() => setShowDocsManagerDialog(false)} /> }
                { showAiToolsetManagerDialog && <ExtensionManagerDialog descriptor={makeAiToolsetDescriptor()} onClose={() => setShowAiToolsetManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                {/*
                    Installing or removing a DCE invalidates the loader's cache, so the next consumer
                    re-reads what is installed. What it does NOT do is replace the instance whoever is
                    already running holds — hence the reload notice (plan: plans/completed/dce/PRD.md, RNF4).
                */}
                { showDceManagerDialog && <ExtensionManagerDialog descriptor={makeDceDescriptor()} onClose={() => { resetDceCache(); setShowDceManagerDialog(false) }} onRestartRequired={onDceReloadRequired} /> }
                {/* Routers come and go without a restart; closing re-reads the home, so the cluster list sees the routers that are up now */}
                { showRouterManagerDialog && <ExtensionManagerDialog descriptor={makeRouterDescriptor()} onClose={() => { setShowRouterManagerDialog(false); void refreshHomeRouting() }} onRestartRequired={onExtensionRestartRequired} /> }
                { showLoginManagerDialog && <ExtensionManagerDialog descriptor={loginDescriptor} onClose={() => setShowLoginManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showPackManagerDialog && <ExtensionManagerDialog
                    descriptor={makePackDescriptor({ onPluginLoad: loadPluginFront, onPluginUnload: unloadPluginFront, onThemeLoad: onThemeInstalled, onThemeUnload: onThemeUninstalled, onHomepageLoad: onHomepageInstalled, onHomepageUnload: onHomepageUninstalled })}
                    onClose={() => setShowPackManagerDialog(false)} onRestartRequired={onExtensionRestartRequired} /> }
                { showChannelSetup() }
                { showSettingsUser && <SettingsUser onClose={onSettingsUserClosed} settings={userSettingsRef.current} activeThemeName={activeThemeName} onThemeChange={setActiveThemeName} installedThemes={installedThemes} activeHomepageId={activeHomepageId} onHomepageChange={onHomepageChangeFromSettings} installedHomepages={installedHomepages} /> }
                { homepageSetupId && (() => {
                    const ext = (window as any).__kwirth_homepages__?.[homepageSetupId]
                    if (!ext?.SetupDialog) return null
                    const SetupComp = ext.SetupDialog
                    return <SetupComp config={homepageSetupConfig} onSave={(cfg: Record<string, any>) => { onHomepageActivate(homepageSetupId, cfg); setHomepageSetupId(undefined) }} onClose={() => setHomepageSetupId(undefined)} />
                })() }
                { showSettingsKwirth && clusters && <SettingsKwirth onClose={onSettingsKwirthClosed} clusterName={homeCluster?.name} clusterUrl={homeCluster ? clusterBaseUrl(homeCluster) : ''} accessString={homeCluster?.accessString ?? ''} /> }
                { showSettingsExport && clusters && <SettingsExport onClose={() => setShowSettingsExport(false)} clusterName={homeCluster?.name} clusterUrl={homeCluster ? clusterBaseUrl(homeCluster) : ''} accessString={homeCluster?.accessString ?? ''} /> }
                { showSettingsImport && clusters && <SettingsImport onClose={() => setShowSettingsImport(false)} clusterName={homeCluster?.name} clusterUrl={homeCluster ? clusterBaseUrl(homeCluster) : ''} accessString={homeCluster?.accessString ?? ''} /> }
                
                { initialMessage !== '' && MsgBoxOk('Kwirth',initialMessage, () => setInitialMessage(''))}
                { firstLogin && <FirstTimeLogin onClose={onFirstTimeLoginClose}/> }
                <Snackbar open={notifySnackbarOpen} autoHideDuration={3000} anchorOrigin={{vertical: 'bottom', horizontal:'center'}} onClose={onNotifySnackbarClose}>
                    <Alert severity={notifySnackbarLevel} variant="filled" onClose={onNotifySnackbarClose} sx={{ width: '100%' }}>{notifySnackbarMessage}</Alert>
                </Snackbar>
                { notificationMenuAnchorParent && <MenuNotification anchorParent={notificationMenuAnchorParent} notifications={notifications.current} onRefresh={() => setRefresh(Math.random())} onClose={() => setNotificationMenuAnchorParent(null)} renderIcon={(channelId) => channelId ? getChannelIconSafe(frontChannels.get(channelId), channelId) : getIconFromKind('IconK8s', 20)} />}
                { msgBox }
                { showAiProviders && <AiConfigProvider
                    providersAvailable={PROVIDERS_AVAILABLE}
                    providers={aiProviders}
                    usage={aiUsage.providers}
                    usageDurable={aiUsage.durable}
                    onLoadModels={async (provider) => {
                        const r = await fetch(`${backendUrl}/core/aiconfig/loadmodels`, addPostAuthorization(accessString, JSON.stringify(provider)))
                        return r.ok ? await r.json() : []
                    }}
                    onClose={(updated) => {
                        setShowAiProviders(false)
                        if (updated) fetch(`${backendUrl}/core/aiconfig/providers`, addPostAuthorization(accessString, JSON.stringify(updated))).catch(console.error)
                    }}
                /> }
                { showAiModels && <AiConfigLlm
                    providers={aiProviders}
                    llms={aiLlms}
                    usage={aiUsage.llms}
                    usageDurable={aiUsage.durable}
                    // the back makes the call: the front has neither the providers' keys nor their network
                    onTest={async (llm) => {
                        const r = await fetch(`${backendUrl}/core/aiconfig/testllm`, addPostAuthorization(accessString, JSON.stringify(llm)))
                        if (!r.ok) return { ok: false, ms: 0, error: `Kwirth answered ${r.status}` }
                        return await r.json()
                    }}
                    onClose={(updated) => {
                        setShowAiModels(false)
                        if (updated) fetch(`${backendUrl}/core/aiconfig/llms`, addPostAuthorization(accessString, JSON.stringify(updated))).catch(console.error)
                    }}
                /> }
                { showAbout && <About onClose={() => setShowAbout(false)}/>}
            </SessionContext.Provider>
        </ThemeProvider>
    );
}

export default App