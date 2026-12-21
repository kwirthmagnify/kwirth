import 'dotenv/config';
// LogBuffer monkey-patches console.log/error to capture stdout in a ring buffer. Must be imported BEFORE
// any log line is written so nothing is lost. The buffer is always capturing; the CoreLogProvider exposes
// it only when Kwirth is not running as a pod.
import './tools/LogBuffer'
import { ApisApi, CoreV1Api, AppsV1Api, KubeConfig, KubernetesObjectApi, Log, Watch, Exec, V1Pod, CustomObjectsApi, RbacAuthorizationV1Api, ApiextensionsV1Api, VersionApi, NetworkingV1Api, StorageV1Api, BatchV1Api, AutoscalingV2Api, NodeV1Api, SchedulingV1Api, CoordinationV1Api, AdmissionregistrationV1Api, PolicyV1Api, V1ConfigMap } from '@kubernetes/client-node'
import { ConfigApi } from './api/ConfigApi'
import { KubernetesSecrets } from './tools/KubernetesSecrets'
import { KubernetesConfigMaps } from './tools/KubernetesConfigMaps'
import { socketsToCloseOnReload } from './tools/ChannelReload'
import { VERSION } from './version'
import { getLastKwirthVersion, showLogo } from './tools/branding/Branding'

// HTTP server for serving front, api and websockets
import { StoreApi } from './api/StoreApi'
import { ChannelStorageApi } from './api/ChannelStorageApi'
import { UserApi } from './api/UserApi'
import { SignupApi } from './api/SignupApi'
import { ApiKeyApi } from './api/ApiKeyApi'
import { SettingsApi } from './api/SettingsApi'
import { MarketplaceApi } from './api/MarketplaceApi'
import { MarketplaceManager, seedBuiltInMarketplaces } from './tools/MarketplaceManager'
import { routeRegistry } from './tools/RouteRegistry'
import { userStoreName } from './tools/UserStoreName'
import { wsUpgradeAllowed } from './tools/WsPathGuard'
import { LiveKeyConnections } from './tools/LiveKeyConnections'
import { WsCallerAddresses } from './tools/WsCallerAddress'
import { addressesOf, loginIpFilterOf, trustedProxiesOf } from './tools/LoginIpFilter'
import { configurePackageRegistries } from './tools/PackageRegistries'
import { buildPreviousContainerMessage, logPreviousContainerBanner, readPreviousContainerLog } from './tools/PreviousContainerLog'
import { buildSignupMessage, signupSenderOf } from './tools/auth/SignupNotice'
import { createUsageService } from './tools/AiUsage'
import { setUsageService, setAiLogger } from '@kwirthmagnify/kwirth-common-ai/back'
import { failureOrigin } from './tools/FailureOrigin'
import { LoginApi } from './api/LoginApi'

// HTTP server & websockets
import { WebSocketServer, WebSocket as WsSocket } from 'ws'
import { ManageKwirthApi } from './api/ManageKwirthApi'
import { AiConfigApi } from './api/AiConfigApi'
import { AiToolsetManager } from './tools/AiToolsetManager'
import { AiToolsetApi } from './api/AiToolsetApi'
import { DceManager } from './tools/DceManager'
import { buildPluginStatuses } from './tools/PluginStatus'
import { buildExtensionAccess } from './tools/ExtensionAccess'
import { DceApi } from './api/DceApi'
import { RouterManager } from './tools/RouterManager'
import { ExtensionConfigStore } from './tools/ExtensionConfigStore'
import { IRouter } from '@kwirthmagnify/kwirth-common-back'
import { RouterApi } from './api/RouterApi'
import { IExtensionScope, ROUTER_PATH_SEGMENT } from '@kwirthmagnify/kwirth-common'
import { findConsumers, IRequirer, setInstalledExtensionsSource, emptyInstalledIndex, normalizeRequires } from './tools/ExtensionDeps'
import { accessKeyDeserialize, accessKeySerialize, parseResources, ResourceIdentifier, IInstanceConfig, ISignalMessage, IInstanceConfigResponse, IInstanceMessage, KwirthData, IRouteMessage, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, ESignalMessageLevel, ESignalMessageEvent, ESignalMessageReason, EInstanceConfigView, EClusterType, BackChannelData, EChannelMode, ApiKey, AccessKey, accessKeyBuild } from '@kwirthmagnify/kwirth-common'
import { ManageClusterApi } from './api/ManageClusterApi'
import { AuthorizationManagement } from './tools/AuthorizationManagement'
import { buildScopeCatalog, validScopeSet } from './tools/ScopeCatalog'

import * as https from 'https'
import express from 'express'
import type { NextFunction, Request, Response, Router } from 'express'
import cookieParser from 'cookie-parser'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { ClusterInfo } from './model/ClusterInfo'
import { ServiceAccountToken } from './tools/ServiceAccountToken'
import { v4 as uuid } from 'uuid'
import { ISecrets } from './tools/ISecrets'
import { IConfigMaps } from './tools/IConfigMap'
import { DockerSecrets } from './tools/DockerSecrets'
import { DockerConfigMaps } from './tools/DockerConfigMaps'
import { NodeConfigMaps } from './tools/NodeConfigMaps'
import { NodeSecrets } from './tools/NodeSecrets'

import { IUserInfo, IKwirthSettings, EExecutionEnvironment, EExtensionType, ERouteOwnerKind, IExtensionRequirement, ISignupRequest, ICallerAddress } from '@kwirthmagnify/kwirth-common'
import { userInfoOf } from './tools/auth/UserInfo'
import { EStoreKind, IEnvironmentCapabilities, detectExecutionEnvironment, resolveEnvironmentCapabilities, resolveClusterType, servesCoreLogFromMemory } from './tools/ExecutionEnvironment'
import { resolveInstallationIdentity, defaultProbes } from './tools/InstallationIdentity'

// Where a generated installation identity (no Kubernetes, no platform source) is kept in Kwirth's store.
const INSTALLATION_IDENTITY_KEY = 'kwirth-installation-identity'
import { resolveMasterKey } from './tools/MasterKey'
import { IBackChannelObject } from '@kwirthmagnify/kwirth-common-back'
import * as _kwirthCommon from '@kwirthmagnify/kwirth-common'
import { IdentityService } from './tools/auth/IdentityService'
import * as _kwirthCommonBack from '@kwirthmagnify/kwirth-common-back'
import * as _kwirthCommonAi from '@kwirthmagnify/kwirth-common-ai'
import * as _kwirthCommonAiBack from '@kwirthmagnify/kwirth-common-ai/back'
import * as _kwirthCommonSql from '@kwirthmagnify/kwirth-common-sql/back'
import { ISqlServer } from '@kwirthmagnify/kwirth-common-sql'
import { IChannel, createChannelInstance, TChannelConstructor } from './channels/IChannel'
import { resolveChannelMode } from './tools/ChannelPlacement'
// NewsChannel, PinocchioChannel, FilemanChannel and MetricsChannel removed — now loaded as plugins

import { IncomingMessage } from 'http'
import { normalizeIp } from '@kwirthmagnify/kwirth-common-back'

import fileUpload from 'express-fileupload'
import v8 from 'node:v8'
import http from 'http'
import os from 'os'
import path from 'path'
import bodyParser from 'body-parser'
import cors from 'cors'
import { Application } from 'express-serve-static-core'
import * as crypto from 'crypto'
import bcrypt from 'bcryptjs'

import { createProviderInstance, IProvider, IProviderStorage, TProviderConstructor } from './providers/IProvider'
import { findMissingSubscriptionTargets, isPluvider, pluviderId, rebindPluvider, startPluviders, warnNameCollisions } from './providers/Pluvider'
import { resolveConsumedProviders, wireProviderConsumers, wireExtensionConsumers, IExtensionWiringDeps } from './providers/Consumer'
import { buildProviderStorage } from './tools/ProviderStorage'
import { CoreLogProvider } from './providers/corelog/CoreLogProvider'

import { applyLogSettings, componentLogger, ELogComponent, logError, logInfo, logTrace, logWarning, providerLogger, setLogConfig } from './tools/Logging'
import { PluginManager } from './tools/PluginManager'
import { LicenseManager } from './tools/LicenseManager'
import { PluginApi } from './api/PluginApi'
import { ProviderManager, liveConfigSchema } from './tools/ProviderManager'
import { ProviderApi } from './api/ProviderApi'
import { SenderApi } from './api/SenderApi'
import { WebhookApi } from './api/WebhookApi'
import { SenderManager } from './tools/SenderManager'
import { WebhookManager } from './tools/WebhookManager'
import { handleInbound } from './tools/WebhookReceiver'
import { openRemoteChannel } from './tools/RemoteChannel'
import { announcedLocalChannelData, announcedRemoteChannelData, channelRouterOf, mountChannelRouter, mountedRouterAlias, resolveRemoteEndpoint, swapChannelRouter, unmountChannelRouters, unresolvableRemoteChannel } from './tools/ClusterRouting'
import { userStoreValueForExtensions } from './tools/ClusterListFilter'
import { RouteKeySockets, RouteTickets, authenticateRoute, routerPathOf } from './tools/RouteGate'
import { AuthApi } from './api/AuthApi'
import { IdpApi } from './api/IdpApi'
import { IdpManager } from './tools/IdpManager'
import { TIdpConnectorConstructor } from '@kwirthmagnify/kwirth-common-back'
import { ThemeManager } from './tools/ThemeManager'
import { ThemeApi } from './api/ThemeApi'
import { HomepageManager } from './tools/HomepageManager'
import { HomepageApi } from './api/HomepageApi'
import { LoginManager } from './tools/LoginManager'
import { LoginExtensionApi } from './api/LoginExtensionApi'
import { DocsManager } from './tools/DocsManager'
import { DocsApi } from './api/DocsApi'
import { PackManager } from './tools/PackManager'
import { PackApi } from './api/PackApi'
import { ILlm, ILlmProvider, STORAGE_KEY_LLMS, STORAGE_KEY_PROVIDERS } from '@kwirthmagnify/kwirth-common-ai'
import { ConfigBundleApi } from './api/ConfigBundleApi'
import { ConfigBundleManager } from './tools/ConfigBundleManager'
import { redactSharedAi } from './tools/SharedAiPortability'
import { usersSecretNamespaces, resolveUsersNamespace, USERS_SECRET_NAME } from './tools/UsersSecret'
import { buildExtensionRefs } from './tools/ExtensionRefs'
const fs = require('fs')

// const originalFetch = require('node-fetch');
// global.fetch = (...args) => {
//     logInfo(ELogComponent.CORE, `🚀 Petición iniciada a: ${args[0]}`);
//     return originalFetch(...args);
// }

// Expose shared packages as Node globals so plugins can use them without bundling
;(global as any).__kwirth_back__ = { kwirthCommon: _kwirthCommon, kwirthCommonBack: _kwirthCommonBack, kwirthCommonAi: _kwirthCommonAi, kwirthCommonAiBack: _kwirthCommonAiBack, kwirthCommonSql: _kwirthCommonSql, express }

/*
    KubernetesTools wrote with console.log, so its lines came out raw —no timestamp, no component— and,
    worse, could NOT be filtered: the filter works by component and they carried none. It now logs
    through kwirth, under 'core:k8stools', so it can be silenced or raised like anything else.

    It is installed HERE, right after the globals, because plugins do not bundle common-back: they
    resolve it from that same global, so there is one module instance and this one call covers the core
    and every plugin at once.
*/
{
    const k8sToolsLog = componentLogger(ELogComponent.CORE, 'k8stools')
    const join = (args: unknown[]) => args.map(a => a instanceof Error ? (a.stack ?? a.message) : typeof a === 'object' && a !== null ? JSON.stringify(a) : String(a)).join(' ')
    _kwirthCommonBack.setKubernetesToolsLogger({
        info: (...args: unknown[]) => k8sToolsLog.info(join(args)),
        error: (...args: unknown[]) => k8sToolsLog.error(join(args))
    })
}

/*
    common-sql: the relational storage service. The connection is pinned at startup from the KWIRTH_SQL_*
    env (an override through secret/front end -> a later phase). It is lazy: nothing connects until a
    consumer calls ensureDb(), so startup does not fail when SQL is there but not up yet.

    Its output goes through OUR logger, with the 'stor' component, so it carries a time, a level and a
    name like everything else. Left alone, knex writes to the console on its own account and a failed
    connection comes out as a bare stack in the middle of the log.
*/
_kwirthCommonSql.setSqlLogger({
    info: (message: unknown) => logInfo(ELogComponent.STORAGE, String(message)),
    /*
        knex files a pool timeout as a WARNING. It is not: whatever wanted that connection failed, and
        so did everything behind it. It goes out as an error.
    */
    warning: (message: unknown) => /acquir\w* (a )?connection|pool is probably full/i.test(String(message))
        ? logError(ELogComponent.STORAGE, String(message))
        : logWarning(ELogComponent.STORAGE, String(message)),
    error: (message: unknown) => logError(ELogComponent.STORAGE, String(message))
})

/*
    🔴 No KWIRTH_SQL_HOST, no SQL. It used to default to 'localhost', which meant there was no such
    thing as "not configured": a Kwirth with no database still had one pinned at localhost:5432, and the
    first consumer to ask for a store — the AI usage control does, at startup — got an ECONNREFUSED and
    a stack, on every boot, for a server nobody had ever mentioned. Now the consumer is told there is no
    SQL, which is the truth and is one line.

    The rest keep their defaults: once a host is given, the usual port, user and maintenance database are
    a convenience. It is the HOST that says whether an administrator meant any of this.
*/
if (process.env.KWIRTH_SQL_HOST) {
    const _sqlServer: ISqlServer = {
        id: 'default',
        name: 'default',
        client: process.env.KWIRTH_SQL_CLIENT || 'pg',
        host: process.env.KWIRTH_SQL_HOST,
        port: Number(process.env.KWIRTH_SQL_PORT || 5432),
        user: process.env.KWIRTH_SQL_USER || 'postgres',
        password: process.env.KWIRTH_SQL_PASSWORD || '',
        ssl: process.env.KWIRTH_SQL_SSL === 'true',
        maintenanceDb: process.env.KWIRTH_SQL_MAINTDB || 'postgres',
        /*  KWIRTH_SQL_DATABASE_PREFIX: this installation's databases on a server another Kwirth shares — the DEV
            back next to its PRE ('kwirthdev_'). Absent, 'kwirth_' (common-sql's default). */
        ...(process.env.KWIRTH_SQL_DATABASE_PREFIX?.trim() ? { databasePrefix: process.env.KWIRTH_SQL_DATABASE_PREFIX.trim() } : {})
    }
    _kwirthCommonSql.configure(_sqlServer)
    logInfo(ELogComponent.STORAGE, `SQL server ${_sqlServer.user}@${_sqlServer.host}:${_sqlServer.port} (${_sqlServer.client})${_sqlServer.databasePrefix ? `, databases '${_sqlServer.databasePrefix}*'` : ''}`)
    /*  Recoge lo que un arranque anterior dejó colgado: transacciones abiertas que nadie cerró en bases
        `kwirth_*`. Tras un reinicio sucio el servidor no sabe que el proceso que las abrió ya no está, así
        que siguen reteniendo su conexión y sus bloqueos. Solo toca las que llevan minutos `idle in
        transaction` — nunca trabajo en curso, y nunca bases ajenas al producto: el mismo Postgres puede
        estar sirviendo a OTRO Kwirth vivo. Es best-effort y no bloquea el arranque.  */
    void _kwirthCommonSql.reapStaleSessions((m) => logInfo(ELogComponent.STORAGE, m))
}
else {
    logInfo(ELogComponent.STORAGE, 'No SQL server configured (KWIRTH_SQL_HOST is not set). Extensions that need one will say so and carry on')
}

const runningEnv = {
  isDesktop: process.env.FORCE==='desktop' || !!(process.versions && (process.versions as any).electron) || !!(globalThis as any).__TAURI__,
  isDocker: process.env.FORCE==='docker' || fs.existsSync('/.dockerenv'),
  isK8s: process.env.FORCE==='k8s' || !!process.env.KUBERNETES_SERVICE_HOST,
  isTTY: !!process.stdout.isTTY
}

/*
    What this Kwirth has at hand: the Kubernetes API, the CRI socket and where it persists. It is resolved
    ONCE, at startup, as soon as we know where we are running, and from then on this is what rules.

    'runningEnv' is still there because there are places that ask about the runtime itself (isTTY for the
    log, isDesktop for the FORWARD), but it is no longer what decides what can be done: this object says that.
*/
let capabilities:IEnvironmentCapabilities

const app : Application = express()

interface IRunningInstance {
    id: string
    desktopContext?: string
    clusterInfo: ClusterInfo
    kwirthData: KwirthData
    secrets: ISecrets
    configMaps: IConfigMaps
    masterKey: string   // resolved once at store construction: env MASTERKEY, or generated and persisted
    channels: Map<string,IChannel>
    remoteChannels: BackChannelData[]   // single channels not hosted here (announced as remote)
    backChannelObject: IBackChannelObject
    providerStorage?: IProviderStorage   // persistencia inyectada a los providers (equivalente al backChannelObject de los canales)
    active: boolean
    /**
     * startRunningInstance() finished: keys, routes and channels are up. 'active' is set BEFORE that (the instance is
     * chosen first and started afterwards), so a WS message must wait for both — see createHttpServers.
     */
    ready: boolean
    router: any
    apiKeyApi: ApiKeyApi|undefined
}

let rootPath = process.env.ROOTPATH
if (rootPath && !rootPath.startsWith('/')) rootPath = '/'+ rootPath
//rootPath='/kwirth' //+++
const envRootPath = rootPath || ''
const envCommand = process.env.COMMAND
const envContext = process.env.CONTEXT || undefined
/*
    The namespace to adopt when Kwirth runs OUTSIDE the cluster with Kubernetes forced (FORCE=k8s), which
    in practice means the development back end. There it cannot know which namespace is its own —it is
    not a pod— and it works it out from the users Secret; with two Kwirths installed in the same cluster
    that search cannot decide, and rather than taking over somebody else's store it refuses to start.
    This names the one wanted and settles it.

    ⚠️ It is NOT read inside the cluster: there the pod knows its own namespace and that is the one that
    rules. Letting a variable override it would be a way of pointing a production Kwirth at another
    installation's store by editing a manifest.
*/
const envNamespace = process.env.KWIRTH_NAMESPACE || undefined
const envAuth = process.env.AUTH || 'kwirth'  // kwirth | kubeconfig | b2c | entraid | cognito | keycloak | ...
// No default: a hardcoded, public master key (the old 'Kwirth4Ever') let anyone forge an admin bearer
// key offline. When it is unset the core generates one and persists it in the store (resolveMasterKey).
const envMasterKey = process.env.MASTERKEY
const envForward = (process.env.FORWARD || 'true').toLowerCase() === 'true'
const envPort = +(process?.env?.PORT || '3883')
// Ceiling on a request's body. Configurable because whoever ingests logs knows how much their collector
// batches, and 8 MB is a reasonable starting point, not a truth.
const envBodyLimit = process.env.BODYLIMIT || '8mb'
// How long an idle connection is kept open, in milliseconds (see createHttpServers)
const envKeepAliveMs = +(process.env.KEEPALIVE || '65000')
// WS messages that arrive before the running instance is active are held, checked every POLL, for at most MAX (see createHttpServers)
const WS_HOLD_POLL_MS = 250
const WS_HOLD_MAX_MS = 60000

/*
    Provider routes that want the body RAW (the ones declaring 'rawBody').

    It is filled in when their routers are mounted, which happens after express has started; that is why
    the middleware that consults it looks at this list ON EVERY REQUEST instead of deciding at startup.
*/
const rawBodyProviderPaths: string[] = []
const envFront = process.env.FRONT !== undefined ? process.env.FRONT === 'true' : true
const envAnsiLog = process.env.ANSILOG !== undefined ? process.env.ANSILOG === 'true' : true
const envExitLog = process.env.EXITLOG !== undefined ? process.env.EXITLOG === 'true' : true
const envConfigMapPath = process.env.CONFIGMAPPATH !== undefined ? process.env.CONFIGMAPPATH : '.'
const envSecretPath = process.env.SECRETPATH !== undefined ? process.env.SECRETPATH : '.'

const runningInstances:IRunningInstance[] = []
let pluginManager: PluginManager | undefined
let providerManager: ProviderManager | undefined
let senderManager: SenderManager | undefined
let webhookManager: WebhookManager | undefined
let themeManager: ThemeManager | undefined
let homepageManager: HomepageManager | undefined
let loginManager: LoginManager | undefined
let packManager: PackManager | undefined
let docsManager: DocsManager | undefined
let aiToolsetManager: AiToolsetManager | undefined
let dceManager: DceManager | undefined
let routerManager: RouterManager | undefined
// The scopes the live routers declare: they join the channels' in the security editor and in key validation
const routerScopes = (): IExtensionScope[] => routerManager?.scopeCatalog() ?? []
const licenseManager = new LicenseManager()
licenseManager.load()

const registeredProviders = new Map<string, TProviderConstructor>()
// 'events' and 'metrics' are installable providers now (providers/events, providers/metrics), loaded by the
// ProviderManager
// 'corelog' is instantiated conditionally at startup: only when Kwirth is not running as a pod. In a pod
// the kubelet keeps the log and the REST endpoint serves it; everywhere else this provider takes that
// role through the Status plugin's WebSocket.

// registry of IdP connectors (bundled ones are registered in code; dev ones through loadDevIdps; installable ones in EPIC G)
const registeredIdps = new Map<string, TIdpConnectorConstructor>()
let idpManager: IdpManager | undefined

// providers instantiated at startup for router-only access (config endpoints), not yet fully started
const routerOnlyProviders = new Set<string>()

// Every channel is a plugin, loaded by PluginManager: the core carries none of its own (Magnify, the
// last one, became a plugin too).
const registeredChannels = new Map<string, TChannelConstructor>()

if (envCommand!==undefined) {
    switch(envCommand) {
        case 'APIKEY': // Bearer Api Key
            // This offline generator cannot read the store (it runs before any instance exists), so it can
            // only sign with an explicit MASTERKEY. When the key was auto-generated into the store there is
            // nothing to sign with here, and the operator must read it from the store instead.
            if (!envMasterKey) {
                logError(ELogComponent.CORE, 'APIKEY needs MASTERKEY to be set. Without it the master key was generated into the store, and this offline tool cannot read it.')
                process.exit(1)
            }
            let expire= Date.now() + 86400000
            let hash = AuthorizationManagement.signBearer(envMasterKey, 'cluster::::', expire)
            let apiKey:ApiKey={ accessKey:accessKeyBuild(hash, 'bearer:'+expire, 'cluster::::'), description:'ApiKey created with Kwirth External', expire, days:1}
            logInfo(ELogComponent.CORE, apiKey)
            process.exit(0)
        default:
            process.exit(1)
    }
}

/*
    Where we run, and —what really matters— what we have at hand. The detection and the derivation live in
    ExecutionEnvironment.ts so that they are one single thing: until now this function's result was lost as
    soon as the startup switch ended, and every place that needed to know something about the environment
    went and asked runningEnv again on its own account.
*/
const getExecutionEnvironment = async ():Promise<EExecutionEnvironment|undefined> => {
    logInfo(ELogComponent.CORE, 'Detecting execution environment...')
    let executionEnvironment = await detectExecutionEnvironment()
    if (executionEnvironment)
        logInfo(ELogComponent.CORE, `Execution environment: '${executionEnvironment}'`)
    else
        logError(ELogComponent.CORE, 'Execution environment could not be detected')
    return executionEnvironment
}


const getKubernetesKwirthData = async (context:string|undefined):Promise<KwirthData|undefined> => {
    for (let counter=0; counter<3;counter++) {
        try {
            let podName=process.env.HOSTNAME
            let kubeConfig = new KubeConfig()
            kubeConfig.loadFromDefault()
            if (context) kubeConfig.setCurrentContext(context)
            let coreApi = kubeConfig.makeApiClient(CoreV1Api)
            let appsApi = kubeConfig.makeApiClient(AppsV1Api)

            const pods = await coreApi.listPodForAllNamespaces()
            const pod = pods.items.find(p => p.metadata?.name === podName)  
            if (pod && pod.metadata?.namespace) {
                // Inside the cluster the pod's own namespace rules, and KWIRTH_NAMESPACE is not read. It
                // is said out loud rather than ignored in silence: setting it here and seeing nothing
                // happen looks like the variable not working.
                if (envNamespace) logWarning(ELogComponent.CORE, `KWIRTH_NAMESPACE ('${envNamespace}') is IGNORED while running as a pod: the namespace of this pod ('${pod.metadata.namespace}') is the one that rules`)
                let depName = (await AuthorizationManagement.getPodControllerName(appsApi, pod, true)) || ''
                return { clusterName: 'inCluster', namespace: pod.metadata.namespace, deployment:depName, inCluster:true, isDesktop:false, version:VERSION, lastVersion: VERSION, clusterType: EClusterType.KUBERNETES, executionEnvironment: EExecutionEnvironment.KUBERNETES, metricsInterval:15, channels: [] }
            }
            else {
                // kwirth is supposed to be running outside of cluster, so we look for kwirth users config in order to detect namespace
                let allSecrets = (await coreApi.listSecretForAllNamespaces()).items
                /*
                    🔴 MORE THAN ONE ANSWER IS A STOP, NOT A PICK.

                    Running outside the cluster there is no namespace of our own to read —this process is
                    not a pod— so the users Secret is what names it. With a single Kwirth installed in the
                    cluster that is unambiguous. With two, taking 'the first one found' silently adopts
                    somebody else's store: their users, their settings, their extensions. And the symptom
                    does not point here at all — it shows up as the OTHER Kwirth no longer recognising its
                    own admin, because this one is now writing over its Secret.

                    So when several answer, it says which ones and refuses to start. Guessing is what
                    caused the damage; the fix belongs to whoever launches this — either by pointing it
                    at a cluster with a single installation, or by naming the one wanted in
                    KWIRTH_NAMESPACE, which wins over the search.
                */
                const candidates = resolveUsersNamespace(envNamespace, allSecrets)

                if (envNamespace) {
                    /*
                        What was taken, and whether anything was there. The variable is deliberately not
                        checked against the cluster —it exists precisely for when the search cannot
                        decide— so a typo would otherwise show up much later as an empty store and a
                        freshly seeded admin. This turns that into one line at startup.
                    */
                    const holdsSecret = usersSecretNamespaces(allSecrets).includes(envNamespace.trim())
                    logInfo(ELogComponent.CORE, `Using namespace '${envNamespace.trim()}' from KWIRTH_NAMESPACE`)
                    if (!holdsSecret) logWarning(ELogComponent.CORE, `There is no users secret in '${envNamespace.trim()}': if this is not a first start, check the name — an admin will be seeded there`)
                }

                if (candidates.length > 1) {
                    const namespaces = [...candidates].sort().join(', ')
                    logError(ELogComponent.CORE, `Found ${candidates.length} users secrets (${USERS_SECRET_NAME}) in this cluster, in namespaces: ${namespaces}`)
                    logError(ELogComponent.CORE, 'Running outside the cluster, that secret is what tells Kwirth which namespace is its own, and there is more than one candidate')
                    logError(ELogComponent.CORE, 'Refusing to start: set KWIRTH_NAMESPACE to the one wanted, or point this Kwirth at a cluster with a single installation. Picking one would take over another installation store')
                    process.exit(1)
                }

                if (candidates.length === 1) {
                    // this namespace will be used to access secrets and configmaps
                    return { clusterName: 'inCluster', namespace:candidates[0], deployment:'', inCluster:false, isDesktop:runningEnv.isDesktop, version:VERSION, lastVersion: VERSION, clusterType: EClusterType.KUBERNETES, executionEnvironment: EExecutionEnvironment.KUBERNETES, metricsInterval:15, channels: [] }
                }
                else {
                    // kwirth is running outside, but wants to use kubernetes secrets for storing creds, and they don't exsit
                    logInfo(ELogComponent.CORE, 'Cannot determine namespace while running outside cluster (trying to read users secret)')
                    //+++ try to create users secret
                    process.exit(1)
                }
            }
        }
        catch (err) {
            logError(ELogComponent.CORE, 'Error obatining KwirthData')
            logError(ELogComponent.CORE, err)
        }
    }
    return undefined
}

const activateRunningInstance = (ri:IRunningInstance) => {
    runningInstances.forEach( r => r.active = false)
    ri.active = true
    logInfo(ELogComponent.CORE, `Activated RI: ${ri.id} ${ri.clusterInfo.name}` )
}

/*
    A file storage starts out empty, so the first startup has to leave somebody inside to be able to log in
    with. On Kubernetes it is not needed, because the users secret is put there by the deployment itself.
*/
/*
    The bootstrap admin, seeded when there is no users store yet.

    🔴 The password goes in HASHED, never in clear text. It used to be a base64 blob with
    "password":"password" inside, and the login had a branch that accepted a plain stored value to make
    it work. That branch is gone (LoginApi, verifyPassword), so anything that seeds a user has to hash
    the same way the login compares: bcrypt over the SHA-256 the front end sends, not over the clear
    text, because the clear text never leaves the browser.

    The password itself is still the well known 'password'. It is not a secret and is not meant to be:
    the login answers 201 instead of letting anyone in while the admin is still on it, which is a
    better guarantee than a value nobody would be able to look up.
*/
const createAdminUserIfMissing = async (secrets:ISecrets) => {
    let users:{ [username:string]:string } = await secrets.read('kwirth-users')
    if (users) return
    logInfo(ELogComponent.CORE, 'Admin user will be created, since there is no users secret')
    const sha = crypto.createHash('sha256').update('password').digest('hex')
    const admin = { id: 'admin', name: 'Nicklaus Wirth', password: await bcrypt.hash(sha, 10), resources: 'cluster,admin::::' }
    users = { admin: Buffer.from(JSON.stringify(admin)).toString('base64') }
    await secrets.write('kwirth-users', users)
}

const createRunningInstance = async (context:string|undefined, kwirthData:KwirthData):Promise<IRunningInstance|undefined> => {
    try {
        /*
            Loading the kubeconfig also goes inside the 'if there is Kubernetes'. It is not decoration:
            where there is none —a Fargate task, with no ~/.kube/config and without the pod's variables—
            loadFromDefault() may complain that there is no current context, and that exception would end
            up in this function's catch, which is exactly the path that left Kwirth unable to start.

            The empty object IS assigned: there is code that consults clusterInfo.kubeConfig without
            asking first, and it would rather find a kubeconfig with no clusters than an undefined.
        */
        let kubeConfig = new KubeConfig()

        if (capabilities.kubernetes) {
            kubeConfig.loadFromDefault()
            if (context) kubeConfig.setCurrentContext(context)

            const currentContextName = kubeConfig.getCurrentContext()
            logInfo(ELogComponent.CORE, `Will use '${currentContextName}' context`)
            const currentContext = kubeConfig.contexts.find(c => c.name === currentContextName)

            if (currentContext) {
                kubeConfig.clusters = kubeConfig.clusters.map(cluster => {
                    if (cluster.name === currentContext.cluster) {
                        return {
                            ...cluster,
                            skipTLSVerify: true
                        }
                    }
                    return cluster
                })
            }
        }


        let clusterInfo = new ClusterInfo()
        clusterInfo.kubeConfig = kubeConfig

        /*
            The Kubernetes clients are built ONLY if there is an API behind them. They used to be built
            always and, right afterwards, the kube-system namespace was asked for its uid: with no
            reachable cluster that threw, this function's catch swallowed it and startup ended with no
            instance at all. That was the real reason why Kwirth could not run somewhere without Kubernetes.

            It is an explicit branch and not a wider catch on purpose: a catch turns 'there is no cluster
            here, and that is fine' and 'the cluster does not answer, and that is a problem' into the same
            silence.
        */
        if (!capabilities.kubernetes) {
            logInfo(ELogComponent.CORE, 'No Kubernetes API available: cluster clients will not be created')
        }
        else {
        clusterInfo.coreApi = kubeConfig.makeApiClient(CoreV1Api)
            clusterInfo.versionApi = kubeConfig.makeApiClient(VersionApi)
            clusterInfo.appsApi= kubeConfig.makeApiClient(AppsV1Api)
            clusterInfo.networkApi= kubeConfig.makeApiClient(NetworkingV1Api)
            clusterInfo.crdApi= kubeConfig.makeApiClient(CustomObjectsApi)
            clusterInfo.rbacApi= kubeConfig.makeApiClient(RbacAuthorizationV1Api)
            clusterInfo.extensionApi= kubeConfig.makeApiClient(ApiextensionsV1Api)
            clusterInfo.storageApi= kubeConfig.makeApiClient(StorageV1Api)
            clusterInfo.batchApi= kubeConfig.makeApiClient(BatchV1Api)
            clusterInfo.autoscalingApi= kubeConfig.makeApiClient(AutoscalingV2Api)
            clusterInfo.schedulingApi= kubeConfig.makeApiClient(SchedulingV1Api)
            clusterInfo.coordinationApi= kubeConfig.makeApiClient(CoordinationV1Api)
            clusterInfo.admissionApi= kubeConfig.makeApiClient(AdmissionregistrationV1Api)
            clusterInfo.policyApi= kubeConfig.makeApiClient(PolicyV1Api)
            clusterInfo.nodeApi = kubeConfig.makeApiClient(NodeV1Api)
            clusterInfo.objectsApi = KubernetesObjectApi.makeApiClient(kubeConfig)
            clusterInfo.execApi = new Exec(clusterInfo.kubeConfig)
            clusterInfo.logApi = new Log(clusterInfo.kubeConfig)
            clusterInfo.apisApi = kubeConfig.makeApiClient(ApisApi)

            clusterInfo.id = await (await clusterInfo.coreApi.readNamespace({ name:'kube-system'})).metadata?.uid || ''

            /*
                The SA Token only makes sense when Kwirth IS a cluster workload. Outside it —desktop, a
                container with a kubeconfig, an ECS task— the credentials are the kubeconfig's and asking
                for a service account token leads nowhere.
            */
            if (kwirthData.executionEnvironment !== EExecutionEnvironment.KUBERNETES) {
                logInfo(ELogComponent.CORE, `SA Token will not be created outside Kubernetes (running on '${kwirthData.executionEnvironment}', using kubeconfig credentials)`)
            }
            else {
                /*
                    saToken is assigned BEFORE obtaining anything: clusterInfo.token reads through it,
                    so it has to be in place for the getter to answer at all.
                */
                clusterInfo.saToken = new ServiceAccountToken(clusterInfo.coreApi, kwirthData.namespace)
                let token = await clusterInfo.saToken.obtain('kwirth-sa', kwirthData.namespace)
                if (token) {
                    logInfo(ELogComponent.CORE, 'Got token...')
                }
                else {
                    logWarning(ELogComponent.CORE, 'There is no SA Token, no metrics will be available.')
                }
            }

            await clusterInfo.setKubernetesClusterName()
            clusterInfo.nodes = await clusterInfo.getNodes()
        }


        /*
            Where things are persisted is said by the capabilities, not by the environment. It is the same
            decision as always —files outside Kubernetes, Secrets and ConfigMaps inside— only written in
            one place instead of spread across three branches that each asked on their own account.
        */
        let configMaps
        let secrets
        let masterKey = ''

        // A durable store survives a restart: etcd (Kubernetes) always, a FILE store only when it is a
        // mounted volume (KWIRTH_STORE) or a platform whose default path persists (desktop/docker). On an
        // ephemeral store the generated master key rotates on restart —harmless, since the encrypted store
        // dies with it— but the warning has to say so.
        const serverlessPlatform = [EExecutionEnvironment.ECS, EExecutionEnvironment.CLOUD_RUN, EExecutionEnvironment.ACI, EExecutionEnvironment.CONTAINER].includes(kwirthData.executionEnvironment)
        const storeDurable = capabilities.store === EStoreKind.KUBERNETES || !serverlessPlatform || capabilities.storePath !== undefined

        switch (capabilities.store) {
            case EStoreKind.FILE:
                logInfo(ELogComponent.CORE, `Using filesystem storage at ${capabilities.storePath || 'the default path'}`)
                configMaps = new NodeConfigMaps(capabilities.storePath)
                masterKey = await resolveMasterKey(envMasterKey, configMaps, storeDurable)
                secrets = new NodeSecrets(capabilities.storePath, masterKey)
                await createAdminUserIfMissing(secrets)
                break

            case EStoreKind.FILE_PLAIN:
                logInfo(ELogComponent.CORE, `Configuration paths:  ${envConfigMapPath} ${envSecretPath}`)
                configMaps = new DockerConfigMaps(clusterInfo.coreApi, envConfigMapPath)
                masterKey = await resolveMasterKey(envMasterKey, configMaps, storeDurable)
                secrets = new DockerSecrets(clusterInfo.coreApi, envSecretPath)
                await createAdminUserIfMissing(secrets)
                break

            case EStoreKind.KUBERNETES:
                logInfo(ELogComponent.CORE, `Using cluster storage on namespace '${kwirthData.namespace}'`)
                secrets = new KubernetesSecrets(clusterInfo.coreApi, kwirthData.namespace)
                configMaps = new KubernetesConfigMaps(clusterInfo.coreApi, kwirthData.namespace)
                // Here the master key only signs bearer keys: the store is real Secrets, not encrypted files.
                masterKey = await resolveMasterKey(envMasterKey, configMaps, storeDurable)
                break
        }

        /*
            Without Kubernetes there is no kube-system uid, and clusterInfo.id would stay EMPTY: every
            extension that persists, stamps or federates "per cluster" would do it under the same blank key,
            and two installations sharing a database would overwrite each other without an error. The id is
            taken from the platform (ECS task metadata, GCP metadata server, Azure managed identity) or, as a
            last resort, generated once and kept in the store — never configured.

            Only the serverless platforms lose their disk with the task, so only there a generated id
            without KWIRTH_STORE is a warning: on desktop and docker the default store survives a restart.
        */
        if (!capabilities.kubernetes && configMaps) {
            const store = configMaps
            // CONTAINER belongs here with the other three: a container whose volume is not mounted
            // loses its generated identity on the next restart, whatever platform it runs on.
            const serverless = [EExecutionEnvironment.ECS, EExecutionEnvironment.CLOUD_RUN, EExecutionEnvironment.ACI, EExecutionEnvironment.CONTAINER].includes(kwirthData.executionEnvironment)
            const identity = await resolveInstallationIdentity(
                kwirthData.executionEnvironment,
                !serverless || capabilities.storePath !== undefined,
                defaultProbes(
                    async () => (await store.read(INSTALLATION_IDENTITY_KEY))?.id,
                    async id => { await store.write(INSTALLATION_IDENTITY_KEY, { id }) },
                    message => logInfo(ELogComponent.CORE, message)
                )
            )
            clusterInfo.id = identity.id
            clusterInfo.name = identity.name
            logInfo(ELogComponent.CORE, `Installation identity: '${identity.id}' (name '${identity.name}', from ${identity.source})`)
        }

        /*
            KWIRTH_INSTALLATION_ID: WHO this Kwirth says it is, over the kube-system uid or the platform's identity.
            For a second Kwirth on the same cluster — the dev back, run outside k3d, next to the `kwirth` pod
            inside it. With the same uid they were ONE Kwirth twice: the bridge's sibling and the Ianus hub
            kept one and threw the other out every 30 s (taking every routed session with it), and the plugins
            wrote their per-cluster rows over each other's (QA 2026-12-01). Not for production: an
            installation's identity is what its data and its federation hang on — changing it orphans them.
        */
        const installationIdOverride = (process.env.KWIRTH_INSTALLATION_ID ?? '').trim()
        if (installationIdOverride !== '') {
            logWarning(ELogComponent.CORE, `Installation identity '${installationIdOverride}' from KWIRTH_INSTALLATION_ID (instead of '${clusterInfo.id}'): this Kwirth is ANOTHER installation for the routers, the federation and the data of its plugins`)
            clusterInfo.id = installationIdOverride
        }

        // The download credentials are registered HERE, as soon as there is storage, and not when the
        // routes are mounted. Startup is prepareRunningInstance() -> startRunningInstance() ->
        // setUpRoutes(), and it is prepareRunningInstance that rehydrates the installed extensions: if
        // this is configured in setUpRoutes, packageHeaders() leaves through its `if (!deps) return {}`
        // and those downloads go ANONYMOUS. Against a private registry that is a 401 at startup, while
        // installing the same thing from the UI — with the routes already mounted — works. It really
        // happened with service-flow's docs on the Nexus.
        configurePackageRegistries(configMaps, secrets)

        let runningInstance:IRunningInstance = {
            id: uuid(),
            kwirthData: kwirthData,
            clusterInfo: clusterInfo,
            secrets,
            configMaps,
            masterKey,
            channels: new Map(),
            remoteChannels: [],
            backChannelObject: {},
            active: false,
            ready: false,
            router: undefined,
            apiKeyApi: undefined
        }
        return runningInstance
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error creating running instance')
        logError(ELogComponent.CORE, err)
    }
}

/*
    🔴 This used to send ONLY when the channel was registered here, and write `Unsupported channel '<x>'
    for sending signals` to our own log otherwise. The guard was backwards with respect to what most of its
    callers are: several of them exist precisely BECAUSE the channel is not there — `Unsupported channel in
    this Kwirth deployment`, `Channel not found for adding object`, `is unsupported sending asset info`.
    Every one of those errors was swallowed, and the caller on the other end of the socket got silence.

    What it cost (QA 2026-10-14): uninstall a federated plugin on a member and the socket stays open, so
    the home keeps a valid instance and goes on sending. With no answer it never learns the channel is
    gone, reports every delivery as done, and they are all lost — no queue, no warning, and the only trace
    on the wrong machine. An assign made from the home produced no ticket, no owner and no error anywhere.

    Silence is not a valid answer to "I cannot serve you": whoever is asking has to be able to tell "it is
    not there" from "it is taking a while". So the signal always goes out, and a channel we do not have is
    logged as well — it is worth knowing, it just must not replace the answer.
*/
const sendChannelSignal = (webSocket: WebSocket, level: ESignalMessageLevel, text: string, instanceMessage: IInstanceMessage, localChannels:Map<string,IChannel>, reason?: ESignalMessageReason) => {
    if (!localChannels.has(instanceMessage.channel)) logError(ELogComponent.CORE, `Unsupported channel '${instanceMessage.channel}': answering '${text}' to the requester`)
    let signalMessage:ISignalMessage = {
        ...(reason ? { reason } : {}),
        action: instanceMessage.action,
        flow: EInstanceMessageFlow.RESPONSE,
        level,
        channel: instanceMessage.channel,
        instance: instanceMessage.instance,
        type: EInstanceMessageType.SIGNAL,
        text
    }
    try { webSocket.send(JSON.stringify(signalMessage)) }
    catch (err) { logError(ELogComponent.CORE, `Could not send channel signal '${text}': ${err}`) }
}

// The address of each WebSocket's client, for the channels (K2). Created with the WebSocket server.
let wsCallers: WsCallerAddresses | undefined

// Which live instances were started with which access key, so deleting a key cuts them (K1, tools/LiveKeyConnections)
const liveKeyConnections = new LiveKeyConnections()

const liveKeyIdOf = (serializedAccessKey: string | undefined): string | undefined => {
    if (!serializedAccessKey) return undefined
    try { return accessKeyDeserialize(serializedAccessKey).id || undefined }
    catch { return undefined }
}

// DELETE /key/:key: whoever is connected with that key is told and cut now, not at their next start
const cutDeletedKey = (ri: IRunningInstance, keyId: string): void => {
    const cut = liveKeyConnections.revoke(keyId, ri.channels, use => {
        const instanceMessage: IInstanceMessage = { action: EInstanceMessageAction.NONE, flow: EInstanceMessageFlow.UNSOLICITED, type: EInstanceMessageType.SIGNAL, channel: use.channelId, instance: use.instanceId }
        sendChannelSignal(use.ws, ESignalMessageLevel.ERROR, 'Access key revoked: this instance has been stopped', instanceMessage, ri.channels)
    })
    if (cut > 0) logWarning(ELogComponent.AUTH, `Access key ${keyId.substring(0, 8)}... deleted: ${cut} live instance(s) started with it have been cut`)
    // the routers' traffic too: the WebSockets a router took with that key (its route tickets check the key on every use)
    const routed = routeKeySockets.revoke(keyId)
    if (routed > 0) logWarning(ELogComponent.AUTH, `Access key ${keyId.substring(0, 8)}... deleted: ${routed} router connection(s) made with it have been cut`)
}

// ── Routers: the core's door (plans/router-extension, S3) ─────────────────────────────────────────────
// encrypted with the active instance's masterKey: a restart (or another replica) still knows them
const routeTickets = new RouteTickets(() => activeApiKeyApi()?.masterKey)
const routeKeySockets = new RouteKeySockets()

const activeApiKeyApi = (): ApiKeyApi | undefined => runningInstances.find(r => r.active)?.apiKeyApi

const routeKeyOf = async (authorization: string | undefined): Promise<AccessKey | undefined> => {
    const apiKeyApi = activeApiKeyApi()
    return apiKeyApi ? AuthorizationManagement.accessKeyOfHeader(authorization, apiKeyApi) : undefined
}

/*
    An HTTP request under <rootPath>/router/<id>/...: authenticated here, then handed to the LIVE router
    (looked up now, so installing or removing one needs no restart). Mounted before the body parser: a router
    gets the request stream untouched.
*/
const dispatchRouterHttp = async (req: Request, res: Response): Promise<void> => {
    const routed = routerPathOf(req.originalUrl, envRootPath)
    const router = routed ? routerManager?.router(routed.id) : undefined
    if (!routed || !router || !router.routerRequest) {
        res.status(404).json({ error: routed ? `No router '${routed.id}' is installed and started here` : 'Not a router path' })
        return
    }
    const auth = await authenticateRoute(router.getRouterData(), routed.rest, req.socket.remoteAddress, req.headers.authorization, routeTickets, routeKeyOf)
    if (!auth) {
        res.status(401).json({ error: 'A route ticket or an access key of this Kwirth is required' })
        return
    }
    req.url = auth.path
    try {
        router.routerRequest(req, res, auth.caller)
    }
    catch (err) {
        logError(ELogComponent.ROUTER, `Router '${routed.id}' failed on '${auth.path.split('?')[0]}': ${err instanceof Error ? err.message : String(err)}`)
        if (!res.headersSent) res.status(500).json({ error: 'The router failed' })
    }
}

/*
    A WebSocket under <rootPath>/router/<id>/...: what arrives while it is being authenticated is held and
    replayed once the router has it, so nothing is lost to the await.
*/
const handleRouterWebsocket = async (webSocket: WsSocket, req: IncomingMessage, id: string, rest: string): Promise<void> => {
    const held: [unknown, boolean][] = []
    const hold = (data: unknown, isBinary: boolean) => { held.push([data, isBinary]) }
    webSocket.on('message', hold)
    const refuse = (code: number, reason: string) => {
        logWarning(ELogComponent.ROUTER, `WebSocket for router '${id}' refused: ${reason}`)
        try { webSocket.close(code, reason) } catch { /* already gone */ }
    }
    const router = routerManager?.router(id)
    if (!router || !router.routerWebsocket) return refuse(4404, `no router '${id}' takes WebSockets here`)
    const auth = await authenticateRoute(router.getRouterData(), rest, req.socket.remoteAddress, req.headers.authorization, routeTickets, routeKeyOf)
    if (!auth) return refuse(4401, 'a route ticket or an access key of this Kwirth is required')
    req.url = auth.path
    if (auth.caller.accessKey) routeKeySockets.remember(auth.caller.accessKey.id, webSocket as unknown as globalThis.WebSocket)
    try {
        router.routerWebsocket(webSocket as unknown as globalThis.WebSocket, req, auth.caller)
    }
    catch (err) {
        logError(ELogComponent.ROUTER, `Router '${id}' failed to take the WebSocket: ${err instanceof Error ? err.message : String(err)}`)
        try { webSocket.close() } catch { /* already gone */ }
        return
    }
    webSocket.off('message', hold)
    for (const [data, isBinary] of held) webSocket.emit('message', data, isBinary)
}

const sendChannelSignalAsset = (webSocket: WebSocket, level: ESignalMessageLevel, event: ESignalMessageEvent, text: string, instanceMessage: IInstanceMessage, ri:IRunningInstance, namespace:string, pod:string, container?:string) => {
    if (ri.channels.has(instanceMessage.channel)) {
        let signalMessage:ISignalMessage = {
            action: EInstanceMessageAction.NONE,
            flow: EInstanceMessageFlow.UNSOLICITED,
            level,
            channel: instanceMessage.channel,
            instance: instanceMessage.instance,
            type: EInstanceMessageType.SIGNAL,
            namespace,
            pod,
            ...(container? {container}: {}),
            event,
            text
        }
        webSocket.send(JSON.stringify(signalMessage))
    }
    else {
        logError(ELogComponent.CORE, `Channel '${instanceMessage.channel}' is unsupported sneding asset info`)
        sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel '${instanceMessage.channel}' is unsupported sending asset info`, instanceMessage, ri.channels)
    }
}

/*
    🔴 Al desinstalar un canal se AVISA a quien lo estaba usando, en el acto.

    Quien sabe que el canal se ha ido es quien lo desinstala. Si se calla, cada cliente tiene que
    descubrirlo por su cuenta —y solo lo descubre cuando intenta algo—, así que el primer mensaje que le
    manden se pierde: sale creyendo que hay alguien al otro lado y el rechazo llega un viaje después, con
    el emisor ya convencido de haberlo entregado. Eso costó una tarde entera el 2026-10-14: un assign
    sobre un finding de un miembro desaparecía con el log diciendo `delivered`, y la pestaña abierta
    seguía contando a ese cluster como si reportara.

    NO se cierra el socket, y es a propósito: una misma conexión puede llevar varios canales —el core
    enruta cada mensaje por su campo `channel`—, así que cerrarla se llevaría por delante a los demás.
    Se manda la negativa, que es lo que el cliente necesita para reaccionar; él decide si cierra.

    Y solo a las conexiones de ESE canal: `containsConnection` lo sabe y está en el contrato `IChannel`,
    así que vale para cualquier plugin sin pedirle nada nuevo.
*/
const announceChannelGone = (channelId: string, channel: IChannel): void => {
    let told = 0
    wsServer?.clients.forEach(client => {
        try {
            if (client.readyState !== 1) return
            if (!channel.containsConnection(client as unknown as WebSocket)) return
            const msg: ISignalMessage = {
                action: EInstanceMessageAction.NONE,
                flow: EInstanceMessageFlow.UNSOLICITED,
                type: EInstanceMessageType.SIGNAL,
                channel: channelId,
                instance: '',
                level: ESignalMessageLevel.ERROR,
                reason: ESignalMessageReason.CHANNEL_UNSUPPORTED,
                text: 'Unsupported channel in this Kwirth deployment'
            }
            client.send(JSON.stringify(msg))
            told++
        }
        catch { /* una conexión que falla al avisar no puede frenar la desinstalación */ }
    })
    if (told > 0) logInfo(ELogComponent.CORE, `Channel '${channelId}' uninstalled: told ${told} connection(s) that it is gone`)
}

/*
    Los sockets que servía un canal que va a ser REEMPLAZADO (hot-reload de un plugin).

    🔴 Por qué cerrarlos, y por qué no basta con reemplazar el canal y ya. La instancia nueva nace sin
    conexiones: `addObject()` solo se llama en un START, y ningún navegador va a mandar otro porque su
    socket NO se ha caído. El resultado es un canal que recibe comandos de instancias que no conoce y un
    front convencido de que todo sigue bien: los botones giran para siempre, no llega ni un dato nuevo
    —todos los broadcast recorren las conexiones del canal, que están vacías— y en el log no aparece nada.
    Costó una tarde de diagnóstico con Excubitor, que es el que más lo sufre por tener el watch puesto,
    pero le pasa a CUALQUIER plugin que se recargue en caliente.

    Cerrar el socket es lo que enciende la maquinaria que YA existe y ya funciona: el navegador recibe su
    `onclose`, avisa, y rehace el `RECONNECT` —que el canal nuevo atiende con `updateConnection`— o un START
    limpio. No hace falta un camino nuevo ni que el front aprenda nada.

    ⚠️ Un socket que ADEMÁS esté sirviendo a otro canal no se toca: cerrarlo tiraría de paso una pestaña que
    no tiene nada que ver con el plugin recargado, y eso sería un efecto colateral invisible.
*/
const socketsOfChannel = (channel: IChannel): WebSocket[] =>
    [...(wsServer?.clients ?? [])]
        .filter(client => { try { return client.readyState === 1 && channel.containsConnection(client as unknown as WebSocket) } catch { return false } })
        .map(client => client as unknown as WebSocket)

/*
    Stops a channel instance that is going away (uninstalled, reloaded in dev, or UPDATED from the marketplace):
    its cleanup() drops what it holds — timers, provider subscriptions, its own outgoing connections. Optional in
    the channel contract, hence the probe. A channel that throws on its way out must not stop what replaces it.
*/
const stopChannelInstance = (channelId: string, channel: IChannel, why: string): void => {
    const cleanup = (channel as unknown as Record<string, unknown>).cleanup
    if (typeof cleanup !== 'function') return
    try { cleanup.call(channel) }
    catch (err) { logError(ELogComponent.CORE, `Plugin '${channelId}' cleanup on ${why} failed: ${err}`) }
}

const closeOrphanSockets = (channelId: string, sockets: WebSocket[], stillServed: (ws: WebSocket) => boolean): void => {
    // La DECISIÓN (cuáles, y sobre todo cuáles no) vive en `tools/ChannelReload`, con sus tests: aquí solo
    // se cierra. Lo que no puede romperse es la segunda regla —no tocar un socket que sirve a otro canal—,
    // y eso no se asegura con cuidado al escribirlo sino con una prueba.
    const victims = socketsToCloseOnReload(sockets, stillServed)
    let closed = 0
    for (const ws of victims) {
        try {
            ;(ws as unknown as { close: () => void }).close()
            closed++
        }
        catch { /* un socket que falla al cerrarse no puede frenar la recarga */ }
    }
    if (closed > 0) logInfo(ELogComponent.CORE, `Channel '${channelId}' reloaded: closed ${closed} socket(s) so they re-handshake with the new instance`)
}

const sendInstanceConfigSignalMessage = (ws:WebSocket, action:EInstanceMessageAction, flow: EInstanceMessageFlow, channel: string, instanceMessage:IInstanceMessage, text:string, data?:any, reason?: ESignalMessageReason) => {
    let resp:IInstanceConfigResponse = {
        ...(reason ? { reason } : {}),
        action,
        flow,
        channel,
        instance: instanceMessage.instance,
        ...(data!==undefined? {data}: {}),
        type: EInstanceMessageType.SIGNAL,
        text
    }
    ws.send(JSON.stringify(resp))
}

const addObject = async (webSocket:WebSocket, instanceConfig:IInstanceConfig, podNamespace:string, podName:string, containerName:string, ri:IRunningInstance) => {
    try {
        logInfo(ELogComponent.CORE, `Object review '${instanceConfig.channel}': ${podNamespace}/${podName}/${containerName} (view: ${instanceConfig.view}) (instance: ${instanceConfig.instance})`)

        let valid = AuthorizationManagement.checkAkr(ri.channels, instanceConfig, podNamespace, podName, containerName)
        if (!valid) {
            logError(ELogComponent.CORE, `No AKR found for object : ${podNamespace}/${podName}/${containerName} (view: ${instanceConfig.view}) (instance: ${instanceConfig.instance})`)
            return
        }

        logInfo(ELogComponent.CORE, `Level is enough for adding object: ${podNamespace}/${podName}/${containerName} (view: ${instanceConfig.view}) (instance: ${instanceConfig.instance})`)

        if(ri.channels.has(instanceConfig.channel)) {
            let channel = ri.channels.get(instanceConfig.channel)!
            if (channel?.containsAsset(webSocket, podNamespace, podName, containerName)) {
                logInfo(ELogComponent.CORE, `Existing asset '${instanceConfig.channel}': ${podNamespace}/${podName}/${containerName} (view: ${instanceConfig.view}) (instance: ${instanceConfig.instance})`)
            }
            else {
                logInfo(ELogComponent.CORE, `addObject on channel '${instanceConfig.channel}': ${podNamespace}/${podName}/${containerName} (view: ${instanceConfig.view}) (instance: ${instanceConfig.instance})`)
                await channel.addObject(webSocket, instanceConfig, podNamespace, podName, containerName)
                sendChannelSignalAsset(webSocket, ESignalMessageLevel.INFO, ESignalMessageEvent.ADD, `Container ADDED: ${podNamespace}/${podName}/${containerName}`, instanceConfig, ri, podNamespace, podName, containerName)
            }
        }
        else {
            logError(ELogComponent.CORE, `Invalid channel ${instanceConfig.channel}`)
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error adding object')
        logError(ELogComponent.CORE, err)
    }
}

const deleteObject = async (webSocket:WebSocket, _eventType:string, podNamespace:string, podName:string, containerName:string, instanceConfig:IInstanceConfig, ri:IRunningInstance) => {
    if(ri.channels.has(instanceConfig.channel)) {
        ri.channels.get(instanceConfig.channel)?.deleteObject(webSocket, instanceConfig, podNamespace, podName, containerName)
        sendChannelSignalAsset(webSocket, ESignalMessageLevel.INFO, ESignalMessageEvent.DELETE, `Container DELETED: ${podNamespace}/${podName}/${containerName}`, instanceConfig, ri, podNamespace, podName, containerName)
    }
    else {
        logError(ELogComponent.CORE, `Invalid channel ${instanceConfig.channel}`)
    }
}

const processEvent = async (eventType:string, obj: any, webSocket:WebSocket, instanceConfig:IInstanceConfig, podNamespace:string, podName:string, containers:string[], ri:IRunningInstance) => {
    try {
        if (eventType === 'ADDED') {
            logInfo(ELogComponent.CORE, `eventype: ${eventType}, ${podNamespace}, ${podName}, ${obj.status.phase}`)
            for (let container of containers) {
                let containerName = container
                switch (instanceConfig.view) {
                    case EInstanceConfigView.NAMESPACE:
                        logInfo(ELogComponent.CORE, 'Namespace event')
                        logInfo(ELogComponent.CORE, `Pod ADDED: ${podNamespace}/${podName}/${containerName} on namespace`)
                        await addObject(webSocket, instanceConfig, podNamespace, podName, containerName, ri)
                        break
                    case EInstanceConfigView.GROUP:
                        logInfo(ELogComponent.CORE, 'Group event')
                        let [_groupType, groupName] = instanceConfig.group.split('+')
                        // we rely on kubernetes naming conventions here (we could query k8 api to discover group the pod belongs to)
                        if (podName.startsWith(groupName)) {  
                            logInfo(ELogComponent.CORE, `Pod ADDED: ${podNamespace}/${podName}/${containerName} on group`)
                            await addObject(webSocket, instanceConfig, podNamespace, podName, containerName, ri)
                            break
                        }
                        logInfo(ELogComponent.CORE, `Excluded group: ${groupName}`)
                        break
                    case EInstanceConfigView.POD:
                        logInfo(ELogComponent.CORE, 'Pod event')
                        if ((instanceConfig.namespace==='' || (instanceConfig.namespace!=='' && instanceConfig.namespace.split(',').includes(podNamespace))) && instanceConfig.pod.split(',').includes(podName)) {
                            if (instanceConfig.pod.split(',').includes(podName)) {
                                logInfo(ELogComponent.CORE, `Pod ADDED: ${podNamespace}/${podName}/${containerName} on pod`)
                                await addObject(webSocket, instanceConfig, podNamespace, podName, containerName, ri)
                                break
                            }
                        }
                        logInfo(ELogComponent.CORE, `Excluded pod: ${podName}`)
                        break
                    case EInstanceConfigView.CONTAINER:
                        logInfo(ELogComponent.CORE, 'Container event')
                        // container has the form: podname+containername (includes a plus sign as separating char)
                        let instanceContainers = Array.from (new Set (instanceConfig.container.split(',').map (c => c.split('+')[1])))
                        let instancePods = Array.from (new  Set (instanceConfig.container.split(',').map (c => c.split('+')[0])))
                        if (instanceContainers.includes(containerName) && instancePods.includes(podName)) {
                            if (instanceConfig.container.split(',').includes(podName+'+'+containerName)) {
                                logInfo(ELogComponent.CORE, `Pod ADDED: ${podNamespace}/${podName}/${containerName} on container`)
                                await addObject(webSocket, instanceConfig, podNamespace, podName, containerName, ri)
                                break
                            }
                        }
                        logInfo(ELogComponent.CORE, `Excluded container: ${containerName}`)
                        break
                    default:
                        logError(ELogComponent.CORE, 'Invalid instanceConfig view')
                        break
                }
            }
        }
        else if (eventType === 'MODIFIED') {
            logInfo(ELogComponent.CORE, `eventype ${eventType}, ${podNamespace}, ${podName}, ${obj.status.phase.toLowerCase()}`)
            let containerNames = obj.spec.containers.map( (c: any) => c.name)
            if (obj.status.phase.toLowerCase()==='running') {
                processEvent('ADDED', obj, webSocket, instanceConfig, podNamespace, podName, containerNames, ri)
            }
            else {
                // modifyObject(webSocket, eventType, podNamespace, podName, '', instanceConfig)
                // sendChannelSignalAsset(webSocket, SignalMessageLevelEnum.INFO, SignalMessageEventEnum.OTHER, `Pod MODIFIED: ${podNamespace}/${podName}`, instanceConfig, podNamespace, podName, '')
            }
        }
        else if (eventType === 'DELETED') {
            logInfo(ELogComponent.CORE, `eventype ${eventType}, ${podNamespace}, ${podName}, ${obj.status.phase}`)
            deleteObject(webSocket, eventType, podNamespace, podName, '', instanceConfig, ri)
        }
        else {
            logError(ELogComponent.CORE, `Pod ${eventType} is unmanaged`)
            sendChannelSignalAsset(webSocket, ESignalMessageLevel.INFO, ESignalMessageEvent.OTHER, `Received unmanaged event (${eventType}): ${podNamespace}/${podName}`, instanceConfig, ri, podNamespace, podName)
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error preceossing event')
        logError(ELogComponent.CORE, err)
    }
}

const watchKubernetesPods = async (ri:IRunningInstance, apiPath:string, queryParams:any, webSocket:WebSocket, instanceConfig:IInstanceConfig) => {
    while (true) {
        const wsState = (webSocket as any).readyState
        if (wsState !== undefined && wsState !== 1) break
        let serverTimeout = false
        try {
            const watch = new Watch(ri.clusterInfo.kubeConfig)
            const params = { ...queryParams, timeoutSeconds: 900 }
            await watch.watch(apiPath, params, (eventType:string, obj:any) => {
                let podName:string = obj.metadata.name
                let podNamespace:string = obj.metadata.namespace
                let containerNames:string[] = obj.spec.containers.map( (c: any) => c.name)
                processEvent(eventType, obj, webSocket, instanceConfig, podNamespace, podName, containerNames, ri)
            },
            (err) => {
                if (err !== null) {
                    logError(ELogComponent.CORE, 'Generic error starting watchPods')
                    logError(ELogComponent.CORE, err)
                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, JSON.stringify(err), instanceConfig, ri.channels)
                }
                else {
                    serverTimeout = true
                }
            })
        }
        catch (err) {
            logError(ELogComponent.CORE, 'Error watching kubernetes pods')
            logError(ELogComponent.CORE, err)
        }
        if (!serverTimeout) break
    }
}

const watchPods = async (ri:IRunningInstance, apiPath:string, queryParams:any, webSocket:WebSocket, instanceConfig:IInstanceConfig) => {
    try {
        await watchKubernetesPods(ri, apiPath, queryParams, webSocket, instanceConfig)
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error in generic watch pods')
        logError(ELogComponent.CORE, err)
    }
}

const getRequestedValidatedScopedPods = async (ri:IRunningInstance, instanceConfig:IInstanceConfig, accessKeyResources:ResourceIdentifier[], validNamespaces:string[], validPodNames:string[], validContainers:string[], ) => {
    let selectedPods:V1Pod[] = []
    let allPods:V1Pod[] = []
    try {

        for (let ns of validNamespaces) {
            allPods.push(...(await ri.clusterInfo.coreApi.listNamespacedPod({namespace: ns})).items)
        }

        for (let pod of allPods) {
            let podName = pod.metadata?.name!
            let podNamespace = pod.metadata?.namespace!
            let containerNames = pod.spec?.containers.map(c => c.name) || []

            let existClusterScope = accessKeyResources.some(resource => resource.scopes === 'cluster')
            if (!existClusterScope) {
                logInfo(ELogComponent.CORE, 'validPodNames: ' + validPodNames + '  podName: ' + podName)
                if (validPodNames.length>0 && !validPodNames.includes(podName)) continue

                if (instanceConfig.namespace!=='' && instanceConfig.namespace.split(',').includes(podNamespace)) {
                    if (!validNamespaces.includes(podNamespace)) continue
                }

                if (instanceConfig.pod!=='' && instanceConfig.pod.split(',').includes(podName)) {
                    if (!validPodNames.includes(podName)) continue
                }

                let foundKeyResource = false
                for (let c of containerNames) {
                    if (AuthorizationManagement.checkAkr(ri.channels, instanceConfig, podNamespace, podName, c)) {
                        foundKeyResource = true
                        break
                    }
                }
                if (!foundKeyResource) continue
            }
            selectedPods.push(pod)
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error getting requested validated scoped pods')
        logError(ELogComponent.CORE, err)
    }
    return selectedPods
}

// Returns the id of the channel the instance was reattached in, or undefined if it was not
const processReconnect = async (webSocket: WebSocket, instanceMessage: IInstanceMessage, localChannels:Map<string,IChannel>): Promise<string | undefined> => {
    logInfo(ELogComponent.CORE, `Trying to reconnect instance '${instanceMessage.instance}' on channel ${instanceMessage.channel}`)
    for (let channel of localChannels.values()) {
        logInfo(ELogComponent.CORE, 'Review channel for reconnect: ' + channel.getChannelData().id)
        if (channel.containsInstance(instanceMessage.instance)) {
            logInfo(ELogComponent.CORE, 'Found channel ' + channel.getChannelData().id)
            let updated = channel.updateConnection(webSocket, instanceMessage.instance)
            if (updated) {
                sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.RECONNECT, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Reconnect successful on channel: '+channel.channelId)
                return channel.getChannelData().id
            }
            else {
                sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.RECONNECT, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'An error has occurred while updating connection to channel '+channel.channelId)
                return undefined
            }
        }
        else {
            logInfo(ELogComponent.CORE, `Instance '${instanceMessage.instance}' not found for reconnect on channel ${channel.getChannelData().id}`)
        }
    }
    logInfo(ELogComponent.CORE, `Instance '${instanceMessage.instance}' not found for reconnect in any channels`)
    sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.RECONNECT, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Instance has not been found for reconnect', false)
    return undefined
}

/*
    A START is accepted: the instance gets its id and the requester is told, BEFORE the channel is handed
    the objects (the client needs the id to follow what comes). From this very moment the instance runs
    under the START's key (K1): registering it later, when addObject finishes, left a gap —as long as the
    channel took to send its first data— in which deleting the key did not reach it.
*/
const acceptStart = (webSocket: WebSocket, instanceConfig: IInstanceConfig): void => {
    instanceConfig.instance = uuid()
    const keyId = liveKeyIdOf(instanceConfig.accessKey)
    if (keyId) liveKeyConnections.register(keyId, { ws: webSocket, channelId: instanceConfig.channel, instanceId: instanceConfig.instance })
    sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.START, EInstanceMessageFlow.RESPONSE, instanceConfig.channel, instanceConfig, 'Instance Config accepted')
}

const processStartInstanceConfig = async (ri:IRunningInstance, webSocket: WebSocket, instanceConfig: IInstanceConfig, accessKeyResources: ResourceIdentifier[], validNamespaces: string[], validPodNames: string[], validContainers: string[]) => {
    try {
        logInfo(ELogComponent.CORE, `Trying to perform instance config for channel '${instanceConfig.channel}' with view '${instanceConfig.view}'`)

        /*
            Autonomous channel: it needs NOTHING from the cluster (cluster:false and resourced:false in
            its getChannelData). It is invoked once and with the three selectors EMPTY.

            It has a branch of its own so as not to go through the 'cluster' view's path, which registers
            the instance as a "cluster-wide access key" and calls addObject with '*all'. Asking for
            cluster scope for a channel that is not going to look at a single pod is unjustified
            privilege and noise in the audit. Empty strings and not '*all' are passed because the meaning
            is not "every resource" but "no resource".

            THE CHOSEN VIEW DOES NOT MATTER, which is why it is not validated. This path is entered
            because of what the channel declares, not because of what the user selects, and empty
            selectors are handed over in every case: choosing 'cluster' instead of 'none' does not give
            the channel a single extra permission. Rejecting the other views was gratuitous, and
            incoherent too —'cluster' is MORE permissive than 'none', so whoever could do more could not
            do less— and the symptom was awful: the core answered the START with an error SIGNAL the
            channels did not look at, the channel kept an empty instance as if it had started, and the
            failure reappeared much later disguised as something else (in asteroids, when trying to save
            a score).
        */
        const channelData = ri.channels.get(instanceConfig.channel)?.getChannelData()
        if (channelData && !channelData.cluster && !channelData.resourced) {
            const channel = ri.channels.get(instanceConfig.channel)
            if (!channel) {
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel not found for adding object`, instanceConfig, ri.channels)
                return
            }
            if (instanceConfig.view !== EInstanceConfigView.NONE) {
                logInfo(ELogComponent.CORE, `Autonomous channel '${instanceConfig.channel}' started with view '${instanceConfig.view}': the view is ignored and no resources are granted`)
            }
            acceptStart(webSocket, instanceConfig)
            await channel.addObject(webSocket, instanceConfig, '', '', '')
            return
        }

        if (ri.channels.get(instanceConfig.channel) && ri.channels.get(instanceConfig.channel)?.getChannelData().cluster && instanceConfig.view === EInstanceConfigView.CLUSTER) {
            logWarning(ELogComponent.CORE, `A cluster-wide access key has been received for starting instance on channel ${instanceConfig.channel} (${instanceConfig.accessKey.substring(0,8)}...)`)
            let channel = ri.channels.get(instanceConfig.channel)
            if (channel) {
                acceptStart(webSocket, instanceConfig)
                await channel.addObject(webSocket, instanceConfig, '*all', '*all', '*all')
            }
            else {
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel not found for adding object`, instanceConfig, ri.channels)
            }
        }
        else {
            let requestedValidatedPods = await getRequestedValidatedScopedPods(ri, instanceConfig, accessKeyResources, validNamespaces, validPodNames, validContainers)
            if (requestedValidatedPods.length === 0) {
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Access denied: there are no filters that match requested instance config`, instanceConfig, ri.channels)
                return
            }
            
            // we confirm startInstance is ok prior to launching watchPods (because client needs to know instanceId)
            acceptStart(webSocket, instanceConfig)

            switch (instanceConfig.view) {
                case EInstanceConfigView.NAMESPACE:
                    for (let ns of validNamespaces) {
                        await watchPods(ri, `/api/v1/namespaces/${ns}/${instanceConfig.objects}`, {}, webSocket, instanceConfig)
                    }
                    break
                case EInstanceConfigView.GROUP:
                    for (let namespace of validNamespaces) {
                        for (let gTypeName of instanceConfig.group.split(',')) {
                            let groupPods = await AuthorizationManagement.getPodLabelSelectorsFromController(ri.clusterInfo.coreApi, ri.clusterInfo.appsApi, ri.clusterInfo.batchApi, namespace, gTypeName)
                            if (groupPods.pods.length > 0) {
                                let specificInstanceConfig = JSON.parse(JSON.stringify(instanceConfig))
                                specificInstanceConfig.group = gTypeName
                                await watchPods(ri, `/api/v1/namespaces/${namespace}/${instanceConfig.objects}`, { labelSelector: groupPods.labelSelector }, webSocket, specificInstanceConfig)
                            }
                            else
                                logInfo(ELogComponent.CORE, `No pods on namespace ${namespace}`)
                        }
                    }
                    break
                case EInstanceConfigView.POD:
                    for (let podName of instanceConfig.pod.split(',')) {
                        let validPod = requestedValidatedPods.find(p => p.metadata?.name === podName)
                        if (validPod) {
                            let metadataLabels = validPod.metadata?.labels
                            if (metadataLabels) {
                                let labelSelector = Object.entries(metadataLabels).map(([key, value]) => `${key}=${value}`).join(',')
                                let specificInstanceConfig: IInstanceConfig = JSON.parse(JSON.stringify(instanceConfig))
                                specificInstanceConfig.pod = podName
                                await watchPods(ri, `/api/v1/${instanceConfig.objects}`, { labelSelector }, webSocket, specificInstanceConfig)
                            }
                            else {
                                try {
                                    let fieldSelector = `metadata.name=${podName}`
                                    let specificInstanceConfig: IInstanceConfig = JSON.parse(JSON.stringify(instanceConfig))
                                    // we listen for pods path, so when watch starts kube will look after all pods included
                                    await watchPods(ri, `/api/v1/namespaces/${validPod.metadata?.namespace}/pods`, { fieldSelector, watch: true }, webSocket, specificInstanceConfig)
                                }
                                catch (err) {
                                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Access denied: cannot get metadata labels for pod '${podName}'`, instanceConfig, ri.channels)
                                }
                            }
                        }
                        else {
                            sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Access denied: your accesskey has no access to pod '${podName}' (or pod does not exsist) for pod access`, instanceConfig, ri.channels)
                        }
                    }
                    break
                case EInstanceConfigView.CONTAINER:
                    for (let container of instanceConfig.container.split(',')) {
                        let [podName, containerName] = container.split('+')
                        let validPod = requestedValidatedPods.find(p => p.metadata?.name === podName)
                        if (validPod) {
                            let metadataLabels = validPod.metadata?.labels

                            if (metadataLabels) {
                                let labelSelector = Object.entries(metadataLabels).map(([key, value]) => `${key}=${value}`).join(',')
                                let specificInstanceConfig: IInstanceConfig = JSON.parse(JSON.stringify(instanceConfig))
                                specificInstanceConfig.container = container
                                await watchPods(ri, `/api/v1/${instanceConfig.objects}`, { labelSelector }, webSocket, specificInstanceConfig)
                            }
                            else {
                                // we have no labels, so we use pod name
                                try {
                                    let fieldSelector = `metadata.name=${podName}`
                                    let specificInstanceConfig: IInstanceConfig = JSON.parse(JSON.stringify(instanceConfig))
                                    specificInstanceConfig.container = container
                                    // we listen for pods path, so when watch starts kube will look after all pods included
                                    await watchPods(ri, `/api/v1/namespaces/${validPod.metadata?.namespace}/pods`, { fieldSelector, watch: true }, webSocket, specificInstanceConfig)
                                }
                                catch (err) {
                                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Access denied: cannot get metadata labels for container '${podName}/${containerName}'`, instanceConfig, ri.channels)
                                }
                            }
                        }
                        else {
                            sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Access denied: your accesskey has no access to container '${podName}' (or pod does not exsist) for container access`, instanceConfig, ri.channels)
                        }
                    }
                    break
                default:
                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Access denied: invalid view '${instanceConfig.view}'`, instanceConfig, ri.channels)
                    break
            }
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error starting instance')
        logError(ELogComponent.CORE, err)
    }
}

const processStopInstanceConfig = async (webSocket: WebSocket, instanceConfig: IInstanceConfig, localChannels:Map<string,IChannel>) => {
    if (localChannels.has(instanceConfig.channel)) {
        localChannels.get(instanceConfig.channel)?.stopInstance(webSocket, instanceConfig)
    }
    else {
        logError(ELogComponent.CORE, 'Invalid channel on instance stop')
    }
}

const processPauseContinueInstanceConfig = async (instanceConfig: IInstanceConfig, webSocket: WebSocket, _action:EInstanceMessageAction, localChannels:Map<string,IChannel>) => {
    if (localChannels.has(instanceConfig.channel)) {
        localChannels.get(instanceConfig.channel)?.pauseContinueInstance(webSocket, instanceConfig, instanceConfig.action)
    }
    else {
        sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Instance ${instanceConfig.channel} does not exist`, instanceConfig, localChannels)
    }
}

const processPing = (webSocket:WebSocket, instanceMessage:IInstanceMessage, localChannels:Map<string,IChannel>): void => {
    if (!localChannels.has(instanceMessage.channel)) {
        /*  🔴 Con el CÓDIGO, y es el sitio que más importa: el keepalive es lo ÚNICO que un cliente manda
            por su cuenta, así que es su única oportunidad de descubrir que el canal ya no está sin tener
            que intentar una operación primero.

            Esta rama contestaba 'Channel not found for ping' — un tercer texto para el mismo hecho, junto
            a 'Unsupported channel in this Kwirth deployment' y 'has not been found for command'. El
            navegador lo recibía cada 30 s, no lo reconocía, y seguía creyendo que el miembro reportaba:
            la pestaña abierta se quedaba con los datos viejos y no volvía a suscribirse al reinstalar el
            plugin (QA 2026-10-14). Tres frases para una condición es exactamente por qué esto necesita un
            código y no una cadena. */
        sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.PING, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Channel not found for ping', undefined, ESignalMessageReason.CHANNEL_UNSUPPORTED)
        return
    }
    let channel = localChannels.get(instanceMessage.channel)!
    if (channel.containsConnection(webSocket)) {
        let refreshed = channel.refreshConnection(webSocket)
        if (refreshed) {
            sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.PING, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'OK')
            return
        }
        else {
            sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.PING, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'An error has ocurred while refreshing connection')
            return
        }
    }
    else {
        logInfo(ELogComponent.CORE, `Ping socket not found on channel ${instanceMessage.channel}`)
    }
    sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.PING, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Socket has not been found')
}

const processChannelCommand = async (webSocket: WebSocket, instanceMessage: IInstanceMessage,  localChannels:Map<string,IChannel>, podNamespace?:string, podName?:string, containerName?:string): Promise<void> => {
    try {
        let channel = localChannels.get(instanceMessage.channel)
        if (channel) {
            let instance = channel.containsInstance(instanceMessage.instance)
            if (instance) {
                channel.processCommand(webSocket, instanceMessage, podNamespace, podName, containerName)
            }
            else {
                // we have no instance, may be an IMMED command
                if (instanceMessage.flow === EInstanceMessageFlow.IMMEDIATE) {
                    logInfo(ELogComponent.CORE, `Process IMMEDIATE command`)
                    channel.processCommand(webSocket, instanceMessage, podNamespace, podName, containerName)
                }
                else {
                    // Only what identifies the message, never its content: a federation command can carry a whole
                    // catalog (~1 MB), and every message a lost instance refuses would be dumped into the log.
                    const { command, msgtype } = instanceMessage as IInstanceMessage & { command?: unknown, msgtype?: unknown }
                    logInfo(ELogComponent.CORE, `Instance '${instanceMessage.instance}' and flow ${instanceMessage.flow} not found for command '${command ?? ''}' (channel ${instanceMessage.channel}, msgtype ${msgtype ?? ''}, ${JSON.stringify(instanceMessage).length} bytes)`)
                    sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, `Instance '${instanceMessage.instance}' has not been found for command`, undefined, ESignalMessageReason.INSTANCE_UNKNOWN)
                }
            }   
        }
        else {
            logError(ELogComponent.CORE, `Channel not found`)
            sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Socket has not been found')
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error on processCommand')
        logError(ELogComponent.CORE, err)
    }
}

const processChannelRoute = async (ri:IRunningInstance, webSocket: WebSocket, instanceMessage: IInstanceMessage): Promise<void> => {
    let channel = ri.channels.get(instanceMessage.channel)
    if (channel) {
        let instance = channel.containsInstance(instanceMessage.instance)
        if (instance) {
            let routeMessage = instanceMessage as IRouteMessage
            if (ri.channels.has(routeMessage.destChannel)) {
                if (ri.channels.get(routeMessage.destChannel)?.getChannelData().routable) {
                    logInfo(ELogComponent.CORE, `Routing message to channel ${routeMessage.destChannel}`)
                    processClientMessage (webSocket, JSON.stringify(routeMessage.data), ri)
                }
                else {
                    logError(ELogComponent.CORE, `Destination channel (${routeMessage.destChannel}) for 'route' command doesn't support routing`)
                }
            }
            else {
                logError(ELogComponent.CORE, `Destination channel '${routeMessage.destChannel}' does not exist for instance '${instanceMessage.instance}'`)
                sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, `Dest channel ${routeMessage.destChannel} does not exist`)
            }
        }
        else {
            logError(ELogComponent.CORE, `Instance '${instanceMessage.instance}' not found for route on channel ${channel.getChannelData().id}`)
            sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Instance has not been found for routing')
        }   
    }
    else {
        logError(ELogComponent.CORE, `Socket not found for routing`)
        sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Socket has not been found')
    }
}

const processChannelWebsocket = async (ri:IRunningInstance, webSocket: WebSocket, instanceConfig: IInstanceConfig): Promise<void> => {
    let channel = ri.channels.get(instanceConfig.channel)
    if (channel) {
        let instance = channel.containsInstance(instanceConfig.instance)
        if (instance) {
            let response: IInstanceConfigResponse = {
                text: 'WebSocket accepted',
                action: EInstanceMessageAction.WEBSOCKET,
                flow: EInstanceMessageFlow.RESPONSE,
                type: EInstanceMessageType.DATA,
                channel: channel.getChannelData().id,
                data: uuid(),
                instance: instanceConfig.instance
            }
            ri.clusterInfo.pendingWebsocket.push({
                channel: channel.getChannelData().id,
                instance: instanceConfig.instance,
                challenge: response.data,
                data: instanceConfig.data,
                instanceConfig: instanceConfig
            })
            webSocket.send(JSON.stringify(response))
        }
        else {
            logError(ELogComponent.CORE, `Instance '${instanceConfig.instance}' not found for WebSocket on channel ${channel.getChannelData().id}`)
            sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceConfig.channel, instanceConfig, 'Instance has not been found for WEBSOCKET request')
        }   
    }
    else {
        logError(ELogComponent.CORE, `Socket not found for routing`)
        sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.COMMAND, EInstanceMessageFlow.RESPONSE, instanceConfig.channel, instanceConfig, 'Socket has not been found')
    }
}

// Whether a WebSocket message carries a valid access key (bearer signed with the master key, or a known
// stored api key). Mirrors the START validation, reused by RECONNECT so a reconnect cannot attach to an
// instance without a valid session — until now RECONNECT was processed knowing only the instance UUID.
const validWsAccessKey = (ri:IRunningInstance, accessKeyStr:string|undefined): boolean => {
    if (!accessKeyStr) return false
    try {
        const ak = accessKeyDeserialize(accessKeyStr)
        if (ak.type.toLowerCase().startsWith('bearer:')) return AuthorizationManagement.validBearerKey(ri.masterKey, ak)
        return !!ri.apiKeyApi && ri.apiKeyApi.apiKeys.some(apiKey => accessKeySerialize(apiKey.accessKey) === accessKeyStr)
    }
    catch (err) {
        return false
    }
}

const processClientMessage = async (webSocket:WebSocket, message:string, ri:IRunningInstance) => {
    try {
        const instanceMessage = JSON.parse(message) as IInstanceMessage

        if (instanceMessage.flow !== EInstanceMessageFlow.REQUEST && instanceMessage.flow !== EInstanceMessageFlow.IMMEDIATE) {
            sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, 'Invalid flow received', instanceMessage, ri.channels)
            return
        }

        if (instanceMessage.action === EInstanceMessageAction.PING) {
            processPing(webSocket, instanceMessage, ri.channels)
            return
        }

        if (instanceMessage.action === EInstanceMessageAction.RI) {
            sendInstanceConfigSignalMessage(webSocket, EInstanceMessageAction.RI, EInstanceMessageFlow.RESPONSE, instanceMessage.channel, instanceMessage, 'Sending RI', ri.id)
            return
        }

        if (!ri.channels.has(instanceMessage.channel)) {
            // Reaches the requester now: see the note on sendChannelSignal, whose guard used to swallow
            // exactly the errors that exist because the channel is NOT here.
            sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, 'Unsupported channel in this Kwirth deployment', instanceMessage, ri.channels, ESignalMessageReason.CHANNEL_UNSUPPORTED)
            return
        }

        if (instanceMessage.action=== EInstanceMessageAction.COMMAND && (instanceMessage as any).command) 
            logInfo(ELogComponent.CORE, `Received request: ${instanceMessage.channel}, ${instanceMessage.flow}, ${instanceMessage.action}: ${(instanceMessage as any). command}`)
        else
            logInfo(ELogComponent.CORE, `Received request: ${instanceMessage.channel}, ${instanceMessage.flow}, ${instanceMessage.action}`)
        if (instanceMessage.action === EInstanceMessageAction.RECONNECT) {
            logInfo(ELogComponent.CORE, 'Reconnect received')
            // A reconnect used to be accepted on the instance UUID alone. Require a valid access key, so a
            // leaked UUID is not enough to reattach to someone else's stream. (Binding the key to that
            // specific instance's resources is a deeper follow-up — see plans/auth-hardening A4.)
            if (!validWsAccessKey(ri, (instanceMessage as any).accessKey)) {
                logWarning(ELogComponent.AUTH, `Reconnect rejected: invalid or missing access key for instance ${instanceMessage.instance} on channel ${instanceMessage.channel}`)
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, 'Invalid or missing access key for reconnect', instanceMessage, ri.channels)
                return
            }
            if (!ri.channels.get(instanceMessage.channel)?.getChannelData().reconnectable) {
                logError(ELogComponent.CORE, `Reconnect capability not enabled for channel ${instanceMessage.channel} and instance ${instanceMessage.instance}`)
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel ${instanceMessage.channel} does not support reconnect`, instanceMessage, ri.channels)
                return
            }
            const reconnectKey = (instanceMessage as IInstanceConfig).accessKey
            const reattachedIn = await processReconnect (webSocket, instanceMessage, ri.channels)
            // the instance now lives on this socket, and under the key it was reattached with (K1)
            const reconnectKeyId = liveKeyIdOf(reconnectKey)
            if (reattachedIn && reconnectKeyId) liveKeyConnections.register(reconnectKeyId, { ws: webSocket, channelId: reattachedIn, instanceId: instanceMessage.instance })
            return
        }

        if (instanceMessage.action === EInstanceMessageAction.ROUTE) {
            let routeMessage = instanceMessage as IRouteMessage
            logInfo(ELogComponent.CORE, `Route received from channel ${instanceMessage.channel} to ${routeMessage.destChannel}`)
            processChannelRoute (ri, webSocket, instanceMessage)
            return
        }

        const instanceConfig = JSON.parse(message) as IInstanceConfig
        if (!instanceConfig.accessKey) {
            sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, 'No access key received', instanceConfig, ri.channels)
            return
        }

        let accessKey = accessKeyDeserialize(instanceConfig.accessKey)
        /*  A refusal names the key by the start of its id, never the key: the text travels to the requester and ends in
            ITS log — a federation home logs it as an ERROR — and the id of an API key is the secret part of it (the rest,
            type and resources, can be guessed). The same 8 characters the cluster-wide warning shows. */
        const refusedKey = `${(accessKey.id ?? '').substring(0, 8)}...`
        if (accessKey.type.toLowerCase().startsWith('bearer:')) {
            if (!AuthorizationManagement.validBearerKey(ri.masterKey, accessKey)) {
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Invalid bearer access key: ${refusedKey}`, instanceConfig, ri.channels)
                return
            }       
        }
        else {
            if (!ri.apiKeyApi || !ri.apiKeyApi.apiKeys.some(apiKey => accessKeySerialize(apiKey.accessKey)===instanceConfig.accessKey)) {
                sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Invalid API key or no API key: ${refusedKey}`, instanceConfig, ri.channels)
                return
            }
        }

        let accessKeyResources = parseResources(accessKeyDeserialize(instanceConfig.accessKey).resources)

        let validNamespaces:string[] = []
        if (instanceConfig.namespace && ri.clusterInfo.coreApi) validNamespaces = await AuthorizationManagement.getValidNamespaces(ri.clusterInfo.coreApi, accessKey, instanceConfig.namespace.split(','))
        /*
            These four are TRACE and not info: they dump internal lists on every instance start, which is
            detail for debugging permissions, not something to tell. As info they could not be silenced
            without losing the rest of 'auth' along with them.
        */
        logTrace(ELogComponent.AUTH, 'validNamespaces: ' + validNamespaces)

        let validControllers:string[] = []
        if (instanceConfig.group && ri.clusterInfo.coreApi) validControllers = await AuthorizationManagement.getValidControllers(ri.clusterInfo.coreApi,ri.clusterInfo.appsApi, ri.clusterInfo.batchApi, accessKey, validNamespaces, instanceConfig.group.split(','))
        logTrace(ELogComponent.AUTH, 'validControllers:' + validControllers)

        let validPodNames:string[] = []
        if (instanceConfig.pod && ri.clusterInfo.coreApi) validPodNames = await AuthorizationManagement.getValidPods(ri.clusterInfo.coreApi, ri.clusterInfo.appsApi, validNamespaces, accessKey, instanceConfig.pod.split(','))
        logTrace(ELogComponent.AUTH, 'validPods:' + validPodNames)

        let validContainers:string[] = []
        if (instanceConfig.container && ri.clusterInfo.coreApi) validContainers = await  AuthorizationManagement.getValidContainers(ri.clusterInfo.coreApi, accessKey, validNamespaces, validPodNames, instanceConfig.container.split(','))
        logTrace(ELogComponent.AUTH, 'validContainers:' + validContainers)
        
        switch (instanceConfig.action) {
            case EInstanceMessageAction.COMMAND:
                if (instanceMessage.flow === EInstanceMessageFlow.IMMEDIATE) {
                    logInfo(ELogComponent.CORE, 'Processing immediate request')
                    if (validNamespaces.includes(instanceConfig.namespace)) {
                        if (validPodNames.includes(instanceConfig.pod)) {
                            if (instanceConfig.container !== '' && instanceConfig.container) {
                                let containerAuthorized = accessKeyResources.some (r => r.namespaces === instanceConfig.namespace && r.pods === instanceConfig.pod && r.containers === instanceConfig.container)
                                if (containerAuthorized) {
                                    processChannelCommand(webSocket, instanceConfig, ri.channels, instanceConfig.namespace, instanceConfig.pod, instanceConfig.container)
                                }
                                else {
                                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Not authorized send immediate command to container ${instanceConfig.namespace}/${instanceConfig.pod}/${instanceConfig.container}`, instanceConfig, ri.channels)
                                }
                            }
                            else {
                                processChannelCommand(webSocket, instanceConfig, ri.channels, instanceConfig.namespace, instanceConfig.pod)
                            }
                        }
                        else {
                            sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Not authorized send immediate command to pod ${instanceConfig.namespace}/${instanceConfig.pod}`, instanceConfig, ri.channels)
                        }
                    }
                    else {
                        sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Not authorized send immediate command to namespace  ${instanceConfig.namespace}`, instanceConfig, ri.channels)
                    }
                }
                else {
                    processChannelCommand(webSocket, instanceConfig, ri.channels)
                }
                break
            case EInstanceMessageAction.WEBSOCKET:
                processChannelWebsocket (ri, webSocket, instanceConfig)
                break

            case EInstanceMessageAction.START: {
                const loginKey = ri.apiKeyApi?.apiKeys.find(k => accessKeySerialize(k.accessKey) === instanceConfig.accessKey)
                if (loginKey?.enabledChannels?.length && !loginKey.enabledChannels.includes(instanceConfig.channel)) {
                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel '${instanceConfig.channel}' is not allowed for this user`, instanceConfig, ri.channels)
                    break
                }
                // registered under its key as soon as it is accepted (acceptStart, K1)
                processStartInstanceConfig(ri, webSocket, instanceConfig, accessKeyResources, validNamespaces, validPodNames, validContainers)
                break
            }
            case EInstanceMessageAction.STOP:
                processStopInstanceConfig(webSocket, instanceConfig, ri.channels)
                liveKeyConnections.unregister(instanceConfig.channel, instanceConfig.instance)
                break
            case EInstanceMessageAction.MODIFY:
                if (ri.channels.get(instanceConfig.channel)?.getChannelData().modifiable) {
                    ri.channels.get(instanceConfig.channel)?.modifyInstance(webSocket, instanceConfig)
                }
                else {
                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel ${instanceConfig.channel} does not support MODIFY`, instanceConfig, ri.channels)
                }
                break
            case EInstanceMessageAction.PAUSE:
            case EInstanceMessageAction.CONTINUE:   
                if (ri.channels.get(instanceConfig.channel)?.getChannelData().pauseable) {
                    processPauseContinueInstanceConfig(instanceConfig, webSocket, instanceConfig.action, ri.channels)
                }
                else {
                    sendChannelSignal(webSocket, ESignalMessageLevel.ERROR, `Channel ${instanceConfig.channel} does not support PAUSE/CONTINUE`, instanceConfig, ri.channels)
                }
                break
            default:
                logError(ELogComponent.CORE, `Invalid action in instance config: '${instanceConfig.action}'`)
                break
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error processing clietn message')
        logError(ELogComponent.CORE, err)
    }
}

/*
    Mounts a provider's management router (its own configuration) at '/core/providerconfig/<id>', ALWAYS
    behind accessKey validation. It is the providers' counterpart of what the core already does with a
    channel's endpoints: authentication is put there by the core, not by the extension.

    'provider.router' cannot be protected instead: that one is public and receives external traffic (OTLP
    exporters, third-party POSTs), which carries no Kwirth accessKey.
*/
const mountProviderConfigRouter = (riRouter:Router, provider:IProvider, apiKeyApi:ApiKeyApi|undefined) : void => {
    if (!provider.configRouter || provider.configRouterStarted) return
    if (!apiKeyApi) {
        logError(ELogComponent.CORE, `Provider '${provider.id}' exposes a config router but there is no apiKeyApi to protect it — not mounted`)
        return
    }
    const path = `/core/providerconfig/${provider.id}`
    riRouter.use(path,
        async (req:Request, res:Response, next:NextFunction) => {
            if (!(await AuthorizationManagement.validKey(req, res, apiKeyApi))) return
            next()
        },
        provider.configRouter)
    provider.configRouterStarted = true
    recordRoute(`${envRootPath}${path}`, ERouteOwnerKind.PROVIDER, provider.id, provider.configRouter)
    logInfo(ELogComponent.CORE, `Provider '${provider.id}' config router registered at '${path}'`)
}

/*
    Records a mount in the route registry, for the Status channel's Routes tab. It RECORDS, it does not
    validate or reject: the mount itself is done by the caller, as always. 'path' is the FULL path — the
    instance router lives at the root path, so its relative mounts are recorded as envRootPath + path.
*/
const recordRoute = (path: string, ownerKind: ERouteOwnerKind, ownerId: string, router?: unknown, methods?: string[]): void => {
    routeRegistry.record({ path, ownerKind, ownerId, ...(router ? { router } : {}), ...(methods ? { methods } : {}) })
}

const setUpRoutes = async (ri:IRunningInstance, expressApp:Application) : Promise<boolean> => {
    try {
        const riRouter = express.Router()

        let result = await ApiKeyApi.create(ri.configMaps, ri.masterKey, runningEnv.isDesktop, () => validScopeSet(registeredChannels, routerScopes), (keyId: string) => cutDeletedKey(ri, keyId))
        if (!result) {
            logError(ELogComponent.CORE, 'Could not get apikeyapi setting up routes')
            return false
        }
        let apiKeyApi = result
        riRouter.use(`/key`, apiKeyApi.router)
        recordRoute(`${envRootPath}/key`, ERouteOwnerKind.CORE, 'key', apiKeyApi.router)
        ri.apiKeyApi = apiKeyApi
        for (let provider of ri.clusterInfo.providers) {
            if (provider.requiresApiKeyApi) provider.apiKeyApi = result
        }
        let configApi:ConfigApi = new ConfigApi(apiKeyApi, ri.kwirthData, ri.clusterInfo)
        riRouter.use(`/config`, configApi.router)
        recordRoute(`${envRootPath}/config`, ERouteOwnerKind.CORE, 'config', configApi.router)
        let storeApi:StoreApi = new StoreApi(ri.configMaps, apiKeyApi)
        riRouter.use(`/store`, storeApi.router)
        recordRoute(`${envRootPath}/store`, ERouteOwnerKind.CORE, 'store', storeApi.router)
        let channelStorageApi = new ChannelStorageApi(ri.configMaps, ri.secrets, apiKeyApi)
        riRouter.use(`/core/storage/channel`, channelStorageApi.router)
        recordRoute(`${envRootPath}/core/storage/channel`, ERouteOwnerKind.CORE, 'channel storage', channelStorageApi.router)
        let userApi:UserApi = new UserApi(ri.secrets, apiKeyApi, () => validScopeSet(registeredChannels, routerScopes))
        riRouter.use(`/user`, userApi.router)
        recordRoute(`${envRootPath}/user`, ERouteOwnerKind.CORE, 'user', userApi.router)
        let signupApi:SignupApi = new SignupApi(ri.secrets, apiKeyApi, () => validScopeSet(registeredChannels, routerScopes))
        riRouter.use(`/core/signups`, signupApi.router)
        recordRoute(`${envRootPath}/core/signups`, ERouteOwnerKind.CORE, 'signup', signupApi.router)

        // Kwirth's own persisted configuration. It reflects the metrics interval in kwirthData, which is
        // what /config/info serves to the front end AND the very object the providers were handed: the
        // installable 'metrics' provider reads it on every tick and reschedules itself, so the core needs
        // to know nothing about it.
        const applyKwirthSettings = (settings: IKwirthSettings) => {
            // The log first: what comes after this may write, and it has to do so with what the admin
            // configured rather than with the defaults.
            applyLogSettings(settings.log)
            ri.kwirthData.metricsInterval = SettingsApi.resolveMetricsInterval(settings)
        }
        applyKwirthSettings(await SettingsApi.read(ri.configMaps))
        let settingsResult = await SettingsApi.create(ri.configMaps, ri.secrets, apiKeyApi, applyKwirthSettings)
        if (!settingsResult) {
            logError(ELogComponent.CORE, 'Could not get settingsapi setting up routes')
            return false
        }
        riRouter.use(`/core/settings`, settingsResult.router)
        recordRoute(`${envRootPath}/core/settings`, ERouteOwnerKind.CORE, 'settings', settingsResult.router)

        // Marketplace resolution: the back end downloads the manifests (the public one + the configured
        // ones), filters by type and applies the precedence, so the rule exists in a single place.
        let marketplaceManager = new MarketplaceManager(ri.configMaps, ri.secrets)
        /*
            Offers the built-in marketplaces, once each. They are written as ordinary entries in the
            settings, so whoever does not want one deletes it from the dialog and it does NOT come back:
            what has been offered is remembered apart.
        */
        await seedBuiltInMarketplaces(ri.configMaps)
        /*
            Warms up the catalogue in the background, AFTER seeding (so the built-in sources are already
            there to be read). Nothing waits for this: the marketplace is decoupled from the UI, so the
            first read returns whatever is cached — and this is what makes sure something IS cached by the
            time a browser asks, instead of the user paying for the first download.
        */
        marketplaceManager.warmUp()
        // configurePackageRegistries() has already been called in createRunningInstance(): it has to be in
        // place before prepareRunningInstance() rehydrates anything, and this runs afterwards.
        let marketplaceApi = new MarketplaceApi(marketplaceManager, apiKeyApi)
        riRouter.use(`/core/marketplace`, marketplaceApi.router)
        recordRoute(`${envRootPath}/core/marketplace`, ERouteOwnerKind.CORE, 'marketplace', marketplaceApi.router)
        // The global catalogue of RBAC scopes (the core's built-ins + those the channels declare): the
        // security editor consumes it. Admin-gated. It lives under /core because it is cross-cutting
        // vocabulary (it belongs to neither user nor key).
        /*
            A route ticket for this session (plans/router-extension, S3): what the front puts in the url of a
            proxied cluster, so the router knows who uses the route. Any valid key of this core gets one; the
            front asks for a fresh one before it expires.
        */
        riRouter.post(`/core/routes/ticket`, async (req: Request, res: Response) => {
            const accessKey = await AuthorizationManagement.getKey(req, res, apiKeyApi)
            if (!accessKey) return
            const ticket = routeTickets.issue(accessKey)
            if (!ticket) {
                res.status(503).json({ error: 'This Kwirth is still starting: no route ticket yet' })
                return
            }
            res.json(ticket)
        })
        recordRoute(`${envRootPath}/core/routes/ticket`, ERouteOwnerKind.CORE, 'routes', undefined, ['POST'])
        riRouter.get(`/core/scopes`, (req: Request, res: Response) => {
            if (!AuthorizationManagement.hasScope(req, 'admin')) { res.status(403).json({ error: 'admin scope required' }); return }
            res.json(buildScopeCatalog(registeredChannels, routerScopes()))
        })
        recordRoute(`${envRootPath}/core/scopes`, ERouteOwnerKind.CORE, 'scopes', undefined, ['GET'])
        let loginApi:LoginApi = new LoginApi(ri.secrets, ri.configMaps, ri.apiKeyApi)
        riRouter.use(`/login`, loginApi.router)
        recordRoute(`${envRootPath}/login`, ERouteOwnerKind.CORE, 'login', loginApi.router)
        // The DCE manager is created in prepareRunningInstance(), first of all the managers; here only its API.
        if (dceManager) {
            let dceApi = new DceApi(dceManager, apiKeyApi)
            riRouter.use(`/core/dces`, dceApi.router)
            recordRoute(`${envRootPath}/core/dces`, ERouteOwnerKind.CORE, 'dce', dceApi.router)
        }
        // The router manager is created in prepareRunningInstance(); here only its API
        if (routerManager) {
            const routerApi = new RouterApi(routerManager, apiKeyApi, () => announceRouters(ri))
            riRouter.use(`/core/routers`, routerApi.router)
            recordRoute(`${envRootPath}/core/routers`, ERouteOwnerKind.CORE, 'routers', routerApi.router)
        }
        if (!idpManager) {
            idpManager = new IdpManager(new ExtensionConfigStore(ri.secrets), ri.configMaps, registeredIdps)
            await idpManager.init()
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await idpManager.installBundled(bundledExtensionsPath)
            await idpManager.loadAll()   // conectores instalados en runtime
            idpManager.loadDevIdps()     // conectores en dev (kwirth-dev.json)
            // instances seeded from kwirth-dev.json → idpConfigs, only those not configured yet: after the
            // connectors, because saving one validates it against its connector's schema
            await idpManager.loadDevIdpConfigs()
        }
        let idpApi:IdpApi = new IdpApi(idpManager, apiKeyApi)
        riRouter.use(`/core/idps`, idpApi.router)
        recordRoute(`${envRootPath}/core/idps`, ERouteOwnerKind.CORE, 'idp', idpApi.router)
        let manageKwirthApi:ManageKwirthApi = new ManageKwirthApi(ri.clusterInfo.coreApi, ri.clusterInfo.appsApi, ri.clusterInfo.batchApi, apiKeyApi, ri.kwirthData)
        riRouter.use(`/managekwirth`, manageKwirthApi.router)
        recordRoute(`${envRootPath}/managekwirth`, ERouteOwnerKind.CORE, 'managekwirth', manageKwirthApi.router)
        let aiConfigApi:AiConfigApi = new AiConfigApi(ri.secrets, ri.configMaps, apiKeyApi)
        riRouter.use(`/core/aiconfig`, aiConfigApi.router)
        recordRoute(`${envRootPath}/core/aiconfig`, ERouteOwnerKind.CORE, 'aiconfig', aiConfigApi.router)
        let manageCluster:ManageClusterApi = new ManageClusterApi(ri.clusterInfo.coreApi, ri.clusterInfo.appsApi, apiKeyApi)
        riRouter.use(`/managecluster`, manageCluster.router)
        recordRoute(`${envRootPath}/managecluster`, ERouteOwnerKind.CORE, 'managecluster', manageCluster.router)
        if (pluginManager) {
            const onPluginInstalled = async (id: string) => {
                const activeRI = runningInstances.find(r => r.active)
                if (!activeRI) return
                const ChannelClass = registeredChannels.get(id)
                if (!ChannelClass) return
                try {
                    const channelInstance = createChannelInstance(ChannelClass, activeRI.clusterInfo, activeRI.backChannelObject, id)
                    if (channelInstance) {
                        // 'instances' gate (same as startup in prepareRunningInstance): a 'single' channel is
                        // hosted only by the k8s-mode Kwirth home. On desktop/docker it is announced as REMOTE
                        // and NOT started here — avoids self-hosting (e.g. Agora, which needs in-cluster storage).
                        const installMode = resolveChannelMode(channelInstance.requirements, runningEnv.isK8s)
                        if (installMode === EChannelMode.REMOTE) {
                            const remoteData = announcedRemoteChannelData(channelInstance)
                            if (!activeRI.remoteChannels.some(c => c.id === id)) activeRI.remoteChannels.push(remoteData)
                            if (!activeRI.kwirthData.channels.some(c => c.id === id)) activeRI.kwirthData.channels.push(remoteData)
                            logInfo(ELogComponent.CORE, `Plugin channel '${id}' is 'single' and this is not its in-cluster home → announced as remote (not hosted here)`)
                            return
                        }
                        // Providers created by THIS install: they, and nobody else, still need wiring below.
                        const hotCreated: IProvider[] = []
                        const hotCreateProvider = async (provId: string, reason: string): Promise<IProvider | undefined> => {
                            const provConstructor = registeredProviders.get(provId)
                            if (!provConstructor) return undefined
                            const providerInstance = createProviderInstance(provConstructor, activeRI.clusterInfo, activeRI.kwirthData, activeRI.providerStorage) ?? undefined
                            if (!providerInstance) return undefined
                            if (providerInstance.configure && providerManager) {
                                // only what the admin saved (with its defaults): a provider nobody configured is not configured
                                const cfg = await providerManager.getSavedConfig(provId, liveConfigSchema(providerInstance))
                                if (cfg) providerInstance.configure(cfg)
                            }
                            // not awaited (as before): marked once it has come up, and only if it did
                            Promise.resolve(providerInstance.startProvider())
                                .then(() => { providerInstance.providerStarted = true })
                                .catch(err => logError(ELogComponent.CORE, `Provider '${provId}' failed to start: ${err}`))
                            activeRI.clusterInfo.providers.push(providerInstance)
                            hotCreated.push(providerInstance)
                            logInfo(ELogComponent.CORE, `Provider '${provId}' started ${reason}`)
                            return providerInstance
                        }
                        const hotMountProvider = (providerInstance: IProvider): void => {
                            if (providerInstance.providesRouter && providerInstance.router && !providerInstance.started) {
                                const provPath = providerInstance.routerAlias ? `/provider/${providerInstance.routerAlias}` : `/${activeRI.id}/provider/${providerInstance.id}`
                                riRouter.use(provPath, providerInstance.router)
                                recordRoute(`${envRootPath}${provPath}`, ERouteOwnerKind.PROVIDER, providerInstance.id, providerInstance.router)
                                providerInstance.started = true
                                logInfo(ELogComponent.CORE, `Provider '${providerInstance.id}' HTTP router registered at '${provPath}'`)
                            }
                            mountProviderConfigRouter(riRouter, providerInstance, activeRI.apiKeyApi)
                        }
                        /*  The required ones, and the ones it only USES (`optionalProviders`): both are started if they are
                            here. A missing required one is an error; a missing optional one is said quietly — the plugin
                            runs without it by design (Excubitor without `trivy` on a Kwirth with no Kubernetes), and an
                            ERROR there made every such install look broken. */
                        const optional = new Set(channelInstance.requirements.optionalProviders ?? [])
                        for (const provId of [...channelInstance.requirements.providers, ...optional]) {
                            let providerInstance = activeRI.clusterInfo.providers.find(p => p.id === provId)
                            if (!providerInstance) {
                                if (registeredProviders.has(provId)) {
                                    providerInstance = await hotCreateProvider(provId, `for plugin '${id}'`)
                                } else if (optional.has(provId)) {
                                    logInfo(ELogComponent.CORE, `Optional provider '${provId}' is not installed here — plugin '${id}' runs without it`)
                                } else {
                                    logError(ELogComponent.CORE, `Required provider '${provId}' not registered (needed by plugin '${id}')`)
                                }
                            }
                            if (providerInstance) hotMountProvider(providerInstance)
                        }
                        // What the providers just created consume, transitively (same phase as at startup).
                        const hotConsumed = await resolveConsumedProviders([...hotCreated],
                            provId => activeRI.clusterInfo.providers.some(p => p.id === provId),
                            provId => registeredProviders.has(provId),
                            (provId, consumerId) => hotCreateProvider(provId, `because provider '${consumerId}' consumes it`))
                        for (const added of hotConsumed.added) hotMountProvider(added)
                        for (const m of hotConsumed.missing) {
                            logWarning(ELogComponent.CORE, `Provider '${m.consumerId}' consumes '${m.providerId}', which is not installed`)
                        }
                        /*
                            🔴 An UPDATE installs over a channel that is RUNNING: the old instance has to stop here,
                            as on a dev reload. It used to be replaced in the map and left alive, with its timers,
                            its subscriptions and its connections — two of the same channel in one process. With
                            Ianus that meant two spokes with the same uid and key replacing each other at the hub
                            every few seconds, and every replacement cut the sessions in flight (EKS, 2026-11-27:
                            ~2000 federation drops in 40 min, until the pod was restarted). Its sockets are kept
                            to close once the new instance is in place, so they re-handshake with it.
                        */
                        const previous = activeRI.channels.get(id)
                        const orphans = previous ? socketsOfChannel(previous) : []
                        if (previous) stopChannelInstance(id, previous, 'update')
                        activeRI.channels.set(id, channelInstance)
                        syncPluter(id, channelInstance)
                        // Hot installation: if the freshly installed plugin also produces, it is
                        // registered as a pluvider before the channel is started.
                        if (isPluvider(channelInstance)) {
                            const pluvId = pluviderId(id)
                            activeRI.clusterInfo.pluviders.set(pluvId, channelInstance)
                            logInfo(ELogComponent.CORE, `Channel '${id}' is also a pluvider, registered as '${pluvId}': ${channelInstance.getPluviderData().description}`)
                            // The freshly installed plugin may have the same name as a provider that was
                            // already there. It is not rejected — they are addressable separately — but a
                            // warning is issued.
                            warnNameCollisions([pluvId], [...registeredProviders.keys()], `installing plugin '${id}'`)
                            // The same order as at startup: production is brought up before the channel.
                            try {
                                await channelInstance.startProvider()
                                logInfo(ELogComponent.CORE, `Pluvider '${pluvId}' started`)
                            }
                            catch (err) {
                                logError(ELogComponent.CORE, `Pluvider '${pluvId}' failed to start: ${err}`)
                            }
                        }
                        /*
                            At startup the wiring phase runs once for everyone; a provider created by a
                            hot install arrived after it and would never subscribe until a restart. It
                            goes here, with this plugin's pluvider already registered, for the same
                            reason as at startup: everything it may consume exists by now.
                        */
                        const hotWired = await wireProviderConsumers(hotCreated,
                            (provId, err) => providerLogger(provId).error(`Failed while wiring up to the providers it consumes: ${err}`))
                        if (hotWired > 0) logInfo(ELogComponent.CORE, `Wired ${hotWired} provider(s) that consume other providers (plugin '${id}')`)
                        // Mismo motivo que en startRunningInstance: sin el .catch, un canal que falle al
                        // arrancar deja un unhandledRejection que se lleva el proceso por delante.
                        channelInstance.startChannel()?.catch((err: unknown) =>
                            logError(ELogComponent.CORE, `Channel '${id}' failed to start after a hot install — it stays down, kwirth keeps running: ${err instanceof Error ? err.message : String(err)}`))
                        const hotRouter = channelRouterOf(channelInstance)
                        if (hotRouter) {
                            const alias = mountedRouterAlias(channelInstance)
                            const mountPath = alias ? `${envRootPath}/channel/${alias}` : `${envRootPath}/${activeRI.id}/channel/${id}`
                            // a reload swaps the router answering there: express cannot unmount the old instance's
                            const replaced = mountChannelRouter(expressApp, mountPath, id, hotRouter)
                            recordRoute(mountPath, ERouteOwnerKind.CHANNEL, id, hotRouter)
                            logInfo(ELogComponent.CORE, `Plugin '${id}' HTTP router ${replaced ? 'replaced' : 'mounted'} at '${mountPath}'`)
                        }
                        if (!activeRI.kwirthData.channels.some(c => c.id === id))
                            activeRI.kwirthData.channels.push(announcedLocalChannelData(channelInstance))
                        const channelData = channelInstance.getChannelData()
                        /*
                            ⚠️ The endpoint paths below embed activeRI.id, which is a NEW uuid on every
                            boot (see createRunningInstance). They are fine for one-shot, in-boot
                            consumers, but NEVER for anything a user or an external client persists —
                            a baseUrl pasted into a config would die with the next restart. For a
                            STABLE channel URL, a channel declares providesRouter + routerAlias and
                            gets mounted at ${envRootPath}/channel/<alias> instead (montag is the
                            reference: its agents connect to a fixed endpoint that way).
                        */
                        for (const endpoint of channelData.endpoints) {
                            const router = express.Router()
                            router.route('*')
                                .all(async (req: Request, res: Response, next) => {
                                    if (endpoint.requiresAccessKey) {
                                        if (!(await AuthorizationManagement.validKey(req, res, activeRI.apiKeyApi!))) return
                                    }
                                    next()
                                })
                                .get(async (req: Request, res: Response) => {
                                    if (endpoint.methods.includes('GET')) processHttpChannelRequest(activeRI.channels.get(id) ?? channelInstance, endpoint.name, activeRI.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                                    else res.status(405).send()
                                })
                                .post(async (req: Request, res: Response) => {
                                    if (endpoint.methods.includes('POST')) processHttpChannelRequest(activeRI.channels.get(id) ?? channelInstance, endpoint.name, activeRI.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                                    else res.status(405).send()
                                })
                                .put(async (req: Request, res: Response) => {
                                    if (endpoint.methods.includes('PUT')) processHttpChannelRequest(activeRI.channels.get(id) ?? channelInstance, endpoint.name, activeRI.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                                    else res.status(405).send()
                                })
                                .delete(async (req: Request, res: Response) => {
                                    if (endpoint.methods.includes('DELETE')) processHttpChannelRequest(activeRI.channels.get(id) ?? channelInstance, endpoint.name, activeRI.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                                    else res.status(405).send()
                                })
                            // the same as the router above: on a reload, the new instance answers the endpoint
                            mountChannelRouter(expressApp, `${envRootPath}/${activeRI.id}/channel/${channelData.id}/${endpoint.name}`, id, router)
                            // Its router is a catch-all ('*'): the endpoint is listed by its path and the methods it declares.
                            recordRoute(`${envRootPath}/${activeRI.id}/channel/${channelData.id}/${endpoint.name}`, ERouteOwnerKind.CHANNEL, id, undefined, endpoint.methods)
                            logInfo(ELogComponent.CORE, `Plugin '${id}' HTTP endpoint registered: ${channelData.id}/${endpoint.name}`)
                        }
                        if (previous) closeOrphanSockets(id, orphans, ws => [...activeRI.channels.values()].some(c => c !== channelInstance && c.containsConnection(ws)))
                        logInfo(ELogComponent.CORE, `Plugin channel '${id}' instantiated and started${previous ? ' (the previous instance stopped)' : ''}`)
                    }
                } catch (err) {
                    logError(ELogComponent.CORE, `Failed to instantiate plugin channel '${id}': ${err}`)
                }
            }
            const onPluginUninstalled = (id: string) => {
                const activeRI = runningInstances.find(r => r.active)
                if (activeRI) {
                    // Primero avisar, después soltar: una vez fuera del registro ya no se sabe qué
                    // conexiones eran suyas, y quedarían esperando a un canal que no va a contestar.
                    const gone = activeRI.channels.get(id)
                    if (gone) announceChannelGone(id, gone)
                    activeRI.channels.delete(id)
                    syncPluter(id, undefined)
                    // Its routes stop being listed, and stop answering: their dispatchers find nothing and go on to a 404
                    routeRegistry.forget(ERouteOwnerKind.CHANNEL, id)
                    unmountChannelRouters(id)
                    // Symmetric to registration: if the plugin was producing, its production is stopped
                    // before taking it out of the registry. Subscribers stop receiving, which is what
                    // should happen — their plugin is gone.
                    const pluvId = pluviderId(id)
                    const pluv = activeRI.clusterInfo.pluviders.get(pluvId)
                    if (pluv) {
                        void pluv.stopProvider().catch(err => logError(ELogComponent.CORE, `Pluvider '${pluvId}' failed to stop: ${err}`))
                        logInfo(ELogComponent.CORE, `Pluvider '${pluvId}' stopped`)
                    }
                    activeRI.clusterInfo.pluviders.delete(pluvId)
                    activeRI.kwirthData.channels = activeRI.kwirthData.channels.filter(c => c.id !== id)
                }
                logInfo(ELogComponent.CORE, `Plugin channel '${id}' removed from active instance`)
            }
            let pluginApi = new PluginApi(pluginManager, registeredChannels, apiKeyApi, { onPluginInstalled, onPluginUninstalled })
            riRouter.use(`/core/plugins`, pluginApi.router)
            recordRoute(`${envRootPath}/core/plugins`, ERouteOwnerKind.CORE, 'plugins', pluginApi.router)
        }
        if (providerManager) {
            // The getter is evaluated on every request (the array is not frozen): providers are started
            // and stopped hot when plugins are installed or uninstalled.
            let providerApi = new ProviderApi(providerManager, registeredProviders, apiKeyApi, {}, () => ri.clusterInfo.providers, () => ri.clusterInfo.pluviders,
                async (pluginId: string) => (await pluginManager?.listInstalled())?.find(p => p.id === pluginId))
            riRouter.use(`/core/providers`, providerApi.router)
            recordRoute(`${envRootPath}/core/providers`, ERouteOwnerKind.CORE, 'providers', providerApi.router)
        }
        if (senderManager) {
            let senderApi = new SenderApi(senderManager, apiKeyApi)
            riRouter.use(`/core/senders`, senderApi.router)
            recordRoute(`${envRootPath}/core/senders`, ERouteOwnerKind.CORE, 'senders', senderApi.router)
        }
        if (webhookManager) {
            let webhookApi = new WebhookApi(webhookManager, apiKeyApi)
            riRouter.use(`/core/webhooks`, webhookApi.router)
            recordRoute(`${envRootPath}/core/webhooks`, ERouteOwnerKind.CORE, 'webhooks', webhookApi.router)
        }
        if (aiToolsetManager) {
            let aiToolsetApi = new AiToolsetApi(aiToolsetManager, apiKeyApi)
            riRouter.use(`/core/aitoolsets`, aiToolsetApi.router)
            recordRoute(`${envRootPath}/core/aitoolsets`, ERouteOwnerKind.CORE, 'aitoolsets', aiToolsetApi.router)
        }
        if (themeManager) {
            let themeApi = new ThemeApi(themeManager, apiKeyApi)
            riRouter.use(`/core/themes`, themeApi.router)
            recordRoute(`${envRootPath}/core/themes`, ERouteOwnerKind.CORE, 'themes', themeApi.router)
        }
        if (homepageManager) {
            let homepageApi = new HomepageApi(homepageManager, apiKeyApi)
            riRouter.use(`/core/homepages`, homepageApi.router)
            recordRoute(`${envRootPath}/core/homepages`, ERouteOwnerKind.CORE, 'homepages', homepageApi.router)
        }
        if (loginManager) {
            let loginExtensionApi = new LoginExtensionApi(loginManager, apiKeyApi)
            riRouter.use(`/core/logins`, loginExtensionApi.router)
            recordRoute(`${envRootPath}/core/logins`, ERouteOwnerKind.CORE, 'logins', loginExtensionApi.router)
        }
        if (packManager && pluginManager && providerManager && senderManager && themeManager && homepageManager && idpManager && loginManager && docsManager && webhookManager && aiToolsetManager && dceManager && routerManager) {
            let packApi = new PackApi({ packManager, pluginManager, providerManager, senderManager, themeManager, homepageManager, idpManager, loginManager, docsManager, webhookManager, aiToolsetManager, dceManager, routerManager, apiKeyApi, registeredChannels, registeredProviders })
            riRouter.use(`/core/packs`, packApi.router)
            recordRoute(`${envRootPath}/core/packs`, ERouteOwnerKind.CORE, 'packs', packApi.router)
        }
        if (pluginManager && providerManager && senderManager && webhookManager && aiToolsetManager && idpManager) {
            /*
                Configuration portability. The core gathers its own and asks whoever can answer; what each
                extension considers its configuration is its own business, and it travels opaque.
                Ver `plans/config-portability/PRD.md`.
            */
            const configBundleManager = new ConfigBundleManager(
                async () => buildExtensionRefs({
                    pluginManager: pluginManager!,
                    providerManager: providerManager!,
                    senderManager: senderManager!,
                    webhookManager: webhookManager!,
                    aiToolsetManager: aiToolsetManager!,
                    idpManager: idpManager!,
                    routerManager: routerManager!,
                    loginManager: loginManager!,
                    channels: ri.channels,
                    providers: ri.clusterInfo.providers
                }),
                {
                    readSettings: async (includeCredentials: boolean) => {
                        const stored = await SettingsApi.read(ri.configMaps)
                        /*
                            The login filter travels READ, like the dialog gets it: a list stored before the
                            entries carried a comment (plain strings) would otherwise go out in a shape the
                            import refuses, and the whole import with it.
                        */
                        const settings: IKwirthSettings = {
                            ...stored,
                            ...(stored.loginIpFilter === undefined ? {} : { loginIpFilter: loginIpFilterOf(stored) }),
                            ...(stored.trustedProxies === undefined ? {} : { trustedProxies: trustedProxiesOf(stored) })
                        }
                        return includeCredentials ? settingsResult!.withSecrets(settings) : settings
                    },
                    /*
                        Imported settings are APPLIED, not just written. The log travels inside like any
                        other field, and writing it into the configmap alone would leave it stored but not
                        in force until the next restart — with the dialog showing one thing and the core
                        writing another, which is precisely the kind of lie this setting exists to avoid.
                    */
                    writeSettings: async (data: unknown, origin?: IncomingMessage) => {
                        await settingsResult!.writeWithSecrets(data as IKwirthSettings, origin)
                    },
                    // The common AI store: the models in a configmap and the providers in a secret,
                    // exactly as AiConfigApi stores them. BOTH are always read — what credentials decide
                    // is whether the keys come out filled or blank, never whether the entries travel.
                    // See `redactSharedAi`.
                    readSharedAi: async (includeCredentials: boolean) => {
                        const llmsRaw = await ri.configMaps.read('kwirth-store-common-' + STORAGE_KEY_LLMS)
                        const llms: ILlm[] = llmsRaw ? JSON.parse(llmsRaw as string) : []
                        const provRaw = await ri.secrets.read('kwirth-store-common-' + STORAGE_KEY_PROVIDERS)
                        const providers: ILlmProvider[] = provRaw && provRaw['data']
                            ? JSON.parse(Buffer.from(provRaw['data'], 'base64').toString('utf8'))
                            : []
                        return redactSharedAi({ llms, providers }, includeCredentials)
                    },
                    writeSharedAi: async (data: unknown) => {
                        const { llms, providers } = (data ?? {}) as { llms?: unknown, providers?: unknown }
                        if (llms !== undefined) await ri.configMaps.write('kwirth-store-common-' + STORAGE_KEY_LLMS, JSON.stringify(llms))
                        if (providers !== undefined) {
                            const base64Data = Buffer.from(JSON.stringify(providers), 'utf8').toString('base64')
                            await ri.secrets.write('kwirth-store-common-' + STORAGE_KEY_PROVIDERS, { data: base64Data })
                        }
                    }
                },
                VERSION
            )
            const configBundleRouter = new ConfigBundleApi(configBundleManager, apiKeyApi).router
            riRouter.use(`/core/config-bundle`, configBundleRouter)
            recordRoute(`${envRootPath}/core/config-bundle`, ERouteOwnerKind.CORE, 'config-bundle', configBundleRouter)
        }
        if (docsManager) {
            const docsifyPath = process.env.KWIRTH_DOCSIFY_PATH || path.join(process.cwd(), 'docsify')
            let docsApi = new DocsApi(docsManager, apiKeyApi, docsifyPath)
            riRouter.use(`/core/docs`, docsApi.router)
            recordRoute(`${envRootPath}/core/docs`, ERouteOwnerKind.CORE, 'docs', docsApi.router)
        }
        // let metricsApi:MetricsApi = new MetricsApi(ri.clusterInfo, apiKeyApi)
        // riRouter.use(`/metrics`, metricsApi.route)

        // NOTE: the events pull lives in the installable 'events' provider (its configRouter, at
        // /core/providerconfig/events; it was /provider/events while the provider was in the core).

        for (let provider of ri.clusterInfo.providers) {
            if (provider.providesRouter) {
                if (provider.router) {
                    let path
                    // if (provider.routerAlias)
                    //     path = `${envRootPath}/${provider.routerAlias}`
                    // else
                    //     path = `${envRootPath}/${ri.id}/provider/${provider.id}`
                    if (provider.routerAlias)
                        path = `/provider/${provider.routerAlias}`
                    else
                        path = `/${ri.id}/provider/${provider.id}`
                    riRouter.use(path, provider.router)
                    recordRoute(`${envRootPath}${path}`, ERouteOwnerKind.PROVIDER, provider.id, provider.router)
                    provider.started = true
                    /*
                        The raw body is decided here, not in the router: by the time the router runs, the
                        global bodyParser would already have eaten it.

                        It is read structurally and not through the type: 'rawBody' is new in
                        kwirth-common-back, and this way the core compiles just the same against the
                        previous version —which matters when the package has just been published and npm
                        does not serve it yet.
                    */
                    const quiereCrudo = (provider as { rawBody?: boolean }).rawBody === true
                    if (quiereCrudo && !rawBodyProviderPaths.includes(path)) rawBodyProviderPaths.push(path)
                    logInfo(ELogComponent.CORE, `Provider ${provider.id} will listen HTTP requests at '${path}'${quiereCrudo ? ' (raw body)' : ''}`)
                }
                else {
                    logError(ELogComponent.CORE, `Provider ${provider.id} provides router but ruter doen't exist`)
                }
            }
            mountProviderConfigRouter(riRouter, provider, apiKeyApi)
        }
            
        ri.router = riRouter
        return true
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error setting up routes')
        logError(ELogComponent.CORE, err)
    }
    return false
}

const processHttpChannelRequest = async (channel: IChannel, endpointName:string, aka:ApiKeyApi, req:Request, res:Response, requiresAccessKey:boolean) : Promise<void> => {
    try {
        // An endpoint declared ANONYMOUS cannot demand a header: it is loaded by things the browser asks
        // for by URL (an <iframe src>, an image, a direct download), and those cannot send an
        // Authorization. The key used to be demanded always, so 'requiresAccessKey: false' was good for
        // nothing: the router skipped its own validation and here it was rejected with a 403 all the same.
        if (!requiresAccessKey) {
            channel.endpointRequest(endpointName, req, res, undefined)
            return
        }

        let accessKey = await AuthorizationManagement.getKey(req, res, aka)
        if (accessKey) {
            channel.endpointRequest(endpointName, req, res, accessKey)
        }
        else {
            // getKey has ALREADY answered (403). Here it is only logged: answering again threw
            // ERR_HTTP_HEADERS_SENT, which ended up in the catch attempting a third send.
            logError(ELogComponent.CORE, 'Could not get accessKey processing an HTTP channel request')
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error on GET endpoint')
        logError(ELogComponent.CORE, err)
        res.status(400).send()
    }
}

const startChannelEndpoints = (ri:IRunningInstance, expressApp:Application) => {
    // Gathered and logged as ONE line at the end: this used to print a header per channel plus a full
    // path per endpoint, which is a dozen lines saying something that fits in one.
    const mountedEndpoints: string[] = []
    for (let channel of ri.channels.values()) {
        let channelData = channel.getChannelData()
        if (channelData.endpoints.length>0) {
            for (let endpoint of channelData.endpoints) {
                mountedEndpoints.push(`${channelData.id}/${endpoint.name}`)
                // each request goes to the channel's CURRENT instance: a hot reload replaces it in ri.channels
                const router = express.Router()
                router.route('*')
                    .all( async (req:Request,res:Response, next) => {
                        if (endpoint.requiresAccessKey) {
                            if (! (await AuthorizationManagement.validKey(req,res, ri.apiKeyApi!))) return
                        }
                        next()
                    })
                    .get( async (req:Request, res:Response) => {
                        if (endpoint.methods.includes('GET')) {
                            processHttpChannelRequest(ri.channels.get(channelData.id) ?? channel, endpoint.name, ri.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                        }
                        else
                            res.status(405).send()
                    })
                    .post( async (req:Request, res:Response) => {
                        if (endpoint.methods.includes('POST')) {
                            processHttpChannelRequest(ri.channels.get(channelData.id) ?? channel, endpoint.name, ri.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                        }
                        else
                            res.status(405).send()
                    })
                    .put( async (req:Request, res:Response) => {
                        if (endpoint.methods.includes('PUT'))
                            processHttpChannelRequest(ri.channels.get(channelData.id) ?? channel, endpoint.name, ri.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                        else
                            res.status(405).send()
                    })
                    .delete( async (req:Request, res:Response) => {
                        if (endpoint.methods.includes('DELETE'))
                            processHttpChannelRequest(ri.channels.get(channelData.id) ?? channel, endpoint.name, ri.apiKeyApi!, req, res, endpoint.requiresAccessKey)
                        else
                            res.status(405).send()
                    })
                mountChannelRouter(expressApp, `${envRootPath}/${ri.id}/channel/${channelData.id}/${endpoint.name}`, channelData.id, router)
                // Its router is a catch-all ('*'): the endpoint is listed by its path and the methods it declares.
                recordRoute(`${envRootPath}/${ri.id}/channel/${channelData.id}/${endpoint.name}`, ERouteOwnerKind.CHANNEL, channelData.id, undefined, endpoint.methods)
            }
        }
        const channelRouter = channelRouterOf(channel)
        if (channelRouter) {
            const alias = mountedRouterAlias(channel)
            const mountPath = alias ? `${envRootPath}/channel/${alias}` : `${envRootPath}/${ri.id}/channel/${channelData.id}`
            mountChannelRouter(expressApp, mountPath, channelData.id, channelRouter)
            recordRoute(mountPath, ERouteOwnerKind.CHANNEL, channelData.id, channelRouter)
            logInfo(ELogComponent.CORE, `Channel '${channelData.id}' HTTP router mounted at '${mountPath}'`)
        }
    }
    logInfo(ELogComponent.CORE, mountedEndpoints.length > 0
        ? `HTTP channel endpoints under '${envRootPath}/${ri.id}/channel' (${mountedEndpoints.length}): ${mountedEndpoints.join(', ')}`
        : 'No channel declares HTTP endpoints')
}

const startRunningInstance = async (ri:IRunningInstance, expressApp:Application) => {
    try {
        let lastVersion = await getLastKwirthVersion(ri.kwirthData)
        if (lastVersion) ri.kwirthData.lastVersion = lastVersion
    
        // show root contents for desktop debugging purposes
        fs.readdir('.', (err:any, currentFiles:any) => {
            if (err) {
                logError(ELogComponent.CORE, 'Error reading folder data:')
                logError(ELogComponent.CORE, err)
                return
            }
            logInfo(ELogComponent.CORE, 'File list at project root when starting instance: ' + currentFiles.join(', '))
        })

        if (! (await setUpRoutes(ri, expressApp))) {
            logError(ELogComponent.CORE, 'Could not set up HTTP routes. Exiting')
            process.exit(1)
        }

        startChannelEndpoints(ri, expressApp)
        
        /*
            One line, not one per channel. It is logged BEFORE starting them, so that if one of them
            blows up on the way in, the log still says what was about to be started.
        */
        const channelsToStart = [...ri.channels.values()]
        logInfo(ELogComponent.CORE, `Starting ${channelsToStart.length} channel(s): ${channelsToStart.map(c => c.getChannelData().id).join(', ')}`)
        for (let channel of channelsToStart) {
            /*
                🔴 El .catch NO es decorativo: `startChannel()` no se espera —arrancar un canal no debe
                bloquear a los demás— y el try/catch de esta función NO atrapa el rechazo de una promesa
                que nadie espera. Sin esto, un canal que falle al arrancar deja un unhandledRejection
                que, con --unhandled-rejections=strict, MATA EL PROCESO con todos los demás canales y
                todos sus usuarios dentro.

                Pasó el 2026-10-25: con Postgres todavía arrancando, el `startChannel` de llm-router (entonces vllm) —que
                provisiona su base— rechazó, y el core se cayó. En el log no aparecía ni el nombre del
                canal: la traza era de knex y tarn, así que `failureOrigin` tampoco podía atribuirlo a
                una extensión y el core lo trató como fallo propio. Ahora el canal se queda sin
                arrancar, se dice CUÁL y por qué, y Kwirth sigue en pie.
            */
            const channelId = channel.getChannelData().id
            channel.startChannel()?.catch((err: unknown) =>
                logError(ELogComponent.CORE, `Channel '${channelId}' failed to start — it stays down, kwirth keeps running: ${err instanceof Error ? err.message : String(err)}`))
        }
        // from here a WS message can be served: the ones held while starting are replayed (createHttpServers)
        ri.ready = true
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error in startRunningInstance')
        logError(ELogComponent.CORE, err)
    }
}

const setKubernetesClusterKwirthRequirements = async (runningInstance:IRunningInstance, localKwirthData: KwirthData, localClusterInfo:ClusterInfo, backChannelObject:IBackChannelObject) : Promise<void> => {
    try {
        logInfo(ELogComponent.CORE, 'Node info loaded')

        logInfo(ELogComponent.CORE, `Source info — name: ${localClusterInfo.name} · type: ${localClusterInfo.type} · flavour: ${localClusterInfo.flavour} · nodes: ${localClusterInfo.nodes.size}`)


        // Channel management
        let requiredChannels: string[] = []
        // plugin channels — all of them: load installed plugins and add their ids to requiredChannels
        if (!pluginManager) {
            pluginManager = new PluginManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets))
            await pluginManager.init()
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await pluginManager.installBundled(bundledExtensionsPath, registeredChannels, licenseManager)
            await pluginManager.loadAll(registeredChannels)
            pluginManager.loadDevPlugins(registeredChannels)
            /*
                A channel that is uninstalled has to STOP. Removing the constructor only prevents new
                instances; the live ones keep their timers, their provider subscriptions and their database
                connections. The symptom is a channel "started but no longer installed": it goes on working
                for nobody, and every signal addressed to it fails with "Unsupported channel", because the
                running instance no longer lists it. Same walk as the dev hot-reload below, but removing
                instead of replacing.
            */
            pluginManager.onPluginUninstalled = (id) => {
                for (const ri of runningInstances) {
                    const instance = ri.channels.get(id)
                    if (!instance) continue
                    // Avisar ANTES del cleanup: después, el canal ya ha soltado sus conexiones y no hay
                    // forma de saber cuáles eran suyas.
                    announceChannelGone(id, instance)
                    // A channel that throws on the way out must not stop the uninstall: it is already being
                    // removed, and leaving it half-registered would be worse than the failed cleanup.
                    stopChannelInstance(id, instance, 'uninstall')
                    ri.channels.delete(id)
                    syncPluter(id, undefined)
                    logInfo(ELogComponent.CORE, `Plugin '${id}' channel instance stopped and removed on uninstall`)
                }
            }
            pluginManager.onDevPluginReloaded = (id, ChannelClass) => {
                for (const ri of runningInstances) {
                    if (!ri.channels.has(id)) continue
                    const oldInstance = ri.channels.get(id)
                    /*  Los sockets que servía el canal que se va, ANTES de tirarlo: después ya ha soltado
                        sus conexiones y no hay forma de saber cuáles eran suyas (misma razón por la que el
                        uninstall avisa antes del cleanup). Se cierran al final, cuando el canal nuevo ya
                        está en su sitio y puede atender el handshake que vendrá a continuación. */
                    const orphans = oldInstance ? socketsOfChannel(oldInstance) : []
                    if (oldInstance) stopChannelInstance(id, oldInstance, 'dev reload')
                    const newInstance = createChannelInstance(ChannelClass, ri.clusterInfo, ri.backChannelObject, id)
                    if (newInstance) {
                        ri.channels.set(id, newInstance)
                        // the router table must point at the NEW instance (or drop it, if the new code is not a router)
                        syncPluter(id, newInstance)
                        // The instance has just been replaced, so the pluvider registry points at the old
                        // one: it has to be redone BEFORE startChannel, or the core would go on serving
                        // what the previous code said. The why is in providers/Pluvider.ts.
                        void rebindPluvider(ri.clusterInfo.pluviders, pluviderId(id), newInstance)
                        // Re-run startChannel so the fresh instance re-subscribes to providers (events/metrics),
                        // re-arms its timers and reloads its config — otherwise a hot-reload leaves the new
                        // instance handling sockets but deaf to cluster events until a full core restart. Safe
                        // now that channels implement cleanup() to drop the OLD subscription first (no dupes).
                        newInstance.startChannel().catch(err => logError(ELogComponent.CORE, `[dev] Plugin '${id}' startChannel after reload failed: ${err}`))
                        logInfo(ELogComponent.CORE, `[dev] Plugin '${id}' channel instance replaced in running instance`)
                        /*  Its HTTP router too: the one mounted at boot is the OLD instance's, and it went on
                            answering —montag's agents posted their counts to the dead channel, and its views
                            stopped counting with nothing in the log—. Its endpoints need nothing: they look the
                            instance up in ri.channels on every request. */
                        const newRouter = channelRouterOf(newInstance)
                        if (newRouter) {
                            const alias = mountedRouterAlias(newInstance)
                            const mountPath = alias ? `${envRootPath}/channel/${alias}` : `${envRootPath}/${ri.id}/channel/${id}`
                            if (swapChannelRouter(mountPath, id, newRouter)) {
                                recordRoute(mountPath, ERouteOwnerKind.CHANNEL, id, newRouter)
                                logInfo(ELogComponent.CORE, `[dev] Plugin '${id}' HTTP router replaced at '${mountPath}'`)
                            }
                            else logWarning(ELogComponent.CORE, `[dev] Plugin '${id}' HTTP router not mounted at '${mountPath}' (it had none at boot): restart the back to mount it`)
                        }
                        /*  🔴 Y ahora los sockets huérfanos. El canal nuevo ya está en `ri.channels`, así
                            que el RECONNECT o el START que llegue a continuación lo atiende él.

                            Sin esto, el navegador se queda hablando con una instancia que ya no existe sin
                            enterarse: su socket nunca se cayó, así que no dispara su lógica de reconexión;
                            los comandos llegan a un canal que no los reconoce y los broadcast no salen
                            —recorren unas conexiones vacías—. Desde fuera parece que el back no responde,
                            y en el log no aparece nada. */
                        closeOrphanSockets(id, orphans, ws => [...ri.channels.values()].some(c => c !== newInstance && c.containsConnection(ws)))
                    }
                }
            }
        }
        for (const pluginId of [...pluginManager.getInstalledIds(), ...pluginManager.getDevIds()]) {
            if (!requiredChannels.includes(pluginId)) requiredChannels.push(pluginId)
        }

        // provider plugins: load installed providers and register them
        if (!providerManager) {
            providerManager = new ProviderManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets))
            await providerManager.init()
            // the ones the image or the desktop brings (they were fetched and never installed)
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await providerManager.installBundled(bundledExtensionsPath, registeredProviders)
            await providerManager.loadAll(registeredProviders)
            providerManager.loadDevProviders(registeredProviders)
        }


        const registered = [...registeredChannels.keys()]
        const notRequired = registered.filter(chanId => !requiredChannels.includes(chanId))
        logInfo(ELogComponent.CORE, `Channels registered (${registered.length}) — required: ${registered.filter(c => requiredChannels.includes(c)).join(', ') || 'none'}`
            + ` · not required: ${notRequired.join(', ') || 'none'}`)


        // we create and instantiate channels, but we don't start them, because we need to start the providers first
        localClusterInfo.pluviders.clear()
        for(let channelId of requiredChannels) {
            let channelConstructor = registeredChannels.get(channelId)
            if (channelConstructor) {
                let channelInstance = createChannelInstance(registeredChannels.get(channelId), localClusterInfo, backChannelObject, channelId)
                if (channelInstance) {
                    // 'instances' gate: a 'single' channel is hosted only by the k8s-mode Kwirth home
                    // (runningEnv.isK8s = FORCE==='k8s' or running inside a pod). On desktop/docker it is
                    // announced as remote and NOT started here (avoids split-brain).
                    if (resolveChannelMode(channelInstance.requirements, runningEnv.isK8s) === EChannelMode.REMOTE) {
                        runningInstance.remoteChannels.push(announcedRemoteChannelData(channelInstance))
                        logInfo(ELogComponent.CORE, `Channel '${channelId}' is 'single' and this is not its in-cluster home → announced as remote (not hosted here)`)
                    }
                    else {
                        runningInstance.channels.set(channelId, channelInstance!)
                        syncPluter(channelId, channelInstance!)
                        // A channel that also produces (a pluvider) is registered here, so any other
                        // channel can subscribe to it by its composed id. A channel announced as REMOTE
                        // does not come through here: it is not instantiated in this Kwirth, so there is
                        // no pluvider to subscribe to either.
                        if (isPluvider(channelInstance)) {
                            const pluvId = pluviderId(channelId)
                            localClusterInfo.pluviders.set(pluvId, channelInstance)
                            logInfo(ELogComponent.CORE, `Channel '${channelId}' is also a pluvider, registered as '${pluvId}': ${channelInstance.getPluviderData().description}`)
                        }
                    }
                }
                else
                    logError(ELogComponent.CORE, `Couldn't create a channel instance for '${channelId}'`)
            }
            else {
                logError(ELogComponent.CORE, `Required channel '${channelId}' is not registered`)
            }
        }
        

        // we need the channels instantiated (but not started) in order to discover what provider do they require
        let requiredProviders = []
        const notRequiredProviders = []
        for (let provId of registeredProviders.keys()) {
            // Started too when only USED (`optionalProviders`): optional means "runs without it", not "does not need it here".
            let required = Array.from(runningInstance.channels.values()).reduce( (prev, current) => { return prev || current.requirements.providers.includes(provId) || (current.requirements.optionalProviders ?? []).includes(provId)}, false)
            if (required) requiredProviders.push(provId)
            else notRequiredProviders.push(provId)
        }
        logInfo(ELogComponent.CORE, `Providers registered (${registeredProviders.size}) — required: ${requiredProviders.join(', ') || 'none'}`
            + ` · not required: ${notRequiredProviders.join(', ') || 'none'}`)

        /*
            The above walks what is REGISTERED; this walks what the channels ASK FOR, which is not the
            same: an id that was asked for and is not available was not reported at startup, only when
            trying to subscribe.

            And absence is treated differently depending on what is missing: a provider that is declared
            and not registered is a misconfiguration (error), whereas an absent pluvider is legitimate
            —its plugin may not be installed, or it may be a SINGLE channel announced here as remote—
            and the consumer carries on without it (warning). That is the soft dependency.
        */
        /*
            ⚠️ 'entries()', not 'values()'. The Map's KEY is the channel's id, and it used to be dropped
            here: a flatMap merged every channel's list into one flat array of ids, so by the time the
            line was written there was no way back to who had asked. The message was correct and could
            not be acted upon — 'syslog is missing' does not say which of fifteen channels to go and look
            at. The consumer travels with its request from here on.
        */
        const requests = Array.from(runningInstance.channels.entries())
            .flatMap(([channelId, channel]) => channel.requirements.providers.map(targetId => ({ consumerId: channelId, targetId })))
        const missing = findMissingSubscriptionTargets(requests, Array.from(registeredProviders.keys()), localClusterInfo.pluviders)
        for (const provider of missing.missingProviders) {
            /*
                WARNING, not ERROR. 'Not registered' means the provider's EXTENSION is not installed here,
                which is the administrator's choice, not a misconfiguration — the same absence the pluvider
                branch below already treats as legitimate. The consumer degrades on its own (e.g. Excubitor
                without the 'trivy' provider runs on the scan runner instead of Trivy Operator), and an
                ERROR here made every ECS/desktop startup look broken while working perfectly.
            */
            logWarning(ELogComponent.CORE, `Required provider '${provider.id}' is not installed here — required by: ${provider.consumers.join(', ')} (they will run without it)`)
        }
        for (const pluvider of missing.missingPluviders) {
            logWarning(ELogComponent.CORE, `Pluvider '${pluvider.id}' is not available here (its plugin is not installed, or is not hosted by this Kwirth) — required by: ${pluvider.consumers.join(', ')}`)
        }

        
        localClusterInfo.providers = []
        // Shared by the providers a channel asks for and the ones another provider consumes (below).
        // Captured so the closure keeps the narrowing of the module-level 'let'.
        const configuredProviderManager = providerManager
        const startRequiredProvider = async (provId: string): Promise<IProvider | undefined> => {
            let provider = registeredProviders.get(provId)
            if (provider) {
                let providerInstance = createProviderInstance(registeredProviders.get(provId), localClusterInfo, localKwirthData, runningInstance.providerStorage)
                if (providerInstance) {

                    if (providerInstance.configure) {
                        const cfg = await configuredProviderManager.getSavedConfig(provId, liveConfigSchema(providerInstance))
                        if (cfg) providerInstance.configure(cfg)
                        else logWarning(ELogComponent.CORE, `Provider '${provId}' has no saved configuration — configure() skipped`)
                    }
                    try {
                        await providerInstance!.startProvider()
                        providerInstance!.providerStarted = true
                        logInfo(ELogComponent.CORE, `Provider '${provId}' started`)
                    } catch (err) {
                        logError(ELogComponent.CORE, `Provider '${provId}' failed to start: ${err}`)
                    }
                    localClusterInfo.providers.push(providerInstance!)
                    return providerInstance
                }
                else {
                    logError(ELogComponent.CORE, `Couldn't create a provider instance for '${provId}'`)
                }
            }
            else {
                logError(ELogComponent.CORE, `Required provider '${provId}' is not registered`)
            }
            return undefined
        }
        for(let provId of requiredProviders) {
            await startRequiredProvider(provId)
        }

        // Auto-instantiate providers with providesRouter=true so their config endpoints and listeners
        // are available even before any plugin requires them.
        // Those exposing a 'configRouter' too: a provider that owns its configuration must be
        // configurable BEFORE the first subscriber exists (which is exactly when the user creates their
        // connections from the dialog). Without this there would be no live instance to talk to.
        for (const [provId, providerConstructor] of registeredProviders) {
            if (localClusterInfo.providers.find(p => p.id === provId)) continue
            try {
                const tmpInstance = createProviderInstance(providerConstructor, localClusterInfo, localKwirthData, runningInstance.providerStorage)
                if ((tmpInstance?.providesRouter && tmpInstance.router) || tmpInstance?.configRouter) {
                    if (tmpInstance.configure) {
                        const cfg = await providerManager.getSavedConfig(provId, liveConfigSchema(tmpInstance))
                        if (cfg) tmpInstance.configure(cfg)
                    }
                    localClusterInfo.providers.push(tmpInstance)
                    await tmpInstance.startProvider()
                    tmpInstance.providerStarted = true
                    logInfo(ELogComponent.CORE, `Provider '${provId}' auto-instantiated and started`)
                }
            } catch {
                // non-critical: provider may need specific env to instantiate
            }
        }

        /*
            Internal provider: the core's own log buffer. Whenever Kwirth is NOT a pod — with or without a
            kubeconfig — because only in a pod does the kubelet keep the container log for the REST
            endpoint to serve. Asking for the Kubernetes API instead left the Log tab empty in Docker with
            a kubeconfig mounted: there was an API, but no pod to read the log from. No channel declares it
            (the Status plugin observes, it does not consume) and it has no router, so neither loop above
            creates it; it is instantiated here.
        */
        if (servesCoreLogFromMemory(localKwirthData.inCluster) && !localClusterInfo.providers.some(p => p.id === 'corelog')) {
            try {
                const coreLogInstance = createProviderInstance(CoreLogProvider, localClusterInfo, localKwirthData, runningInstance.providerStorage)
                if (coreLogInstance) {
                    localClusterInfo.providers.push(coreLogInstance)
                    await coreLogInstance.startProvider()
                    coreLogInstance.providerStarted = true
                    logInfo(ELogComponent.CORE, `Provider 'corelog' started (in-memory log capture, Kwirth is not running as a pod)`)
                }
            } catch (err) {
                logError(ELogComponent.CORE, `Provider 'corelog' failed to start: ${err}`)
            }
        }

        /*
            Providers that only ANOTHER provider needs: no channel lists them and they may expose no
            router, so neither loop above creates them. Resolved transitively over everything already
            running (see Consumer.ts), before the wiring phase so onProvidersReady() finds them.
        */
        const consumed = await resolveConsumedProviders(localClusterInfo.providers,
            provId => localClusterInfo.providers.some(p => p.id === provId),
            provId => registeredProviders.has(provId),
            async (provId, consumerId) => {
                logInfo(ELogComponent.CORE, `Provider '${provId}' is consumed by provider '${consumerId}', instantiating it`)
                return startRequiredProvider(provId)
            })
        for (const m of consumed.missing) {
            logWarning(ELogComponent.CORE, `Provider '${m.consumerId}' consumes '${m.providerId}', which is not installed`)
        }

        // The PLUVIDERS phase: between the providers' (above) and the channels', which happens later in
        // startRunningInstance(). The detail and the reason for the order are in providers/Pluvider.ts.
        await startPluviders(localClusterInfo.pluviders)

        /*
            With EVERYTHING subscribable already registered —providers and pluviders— the providers that
            consume others are told to subscribe. It goes here and not inside startProvider() because
            there whether the producer exists depends on which of the two loops instantiated it and on
            the order within the loop: the author cannot see that and it works or not for invisible reasons.

            One failing is logged and does not bring the rest down: consuming another producer is a SOFT
            dependency, just as it is for a channel subscribing to an absent pluvider.
        */
        const wired = await wireProviderConsumers(localClusterInfo.providers,
            (provId, err) => providerLogger(provId).error(`Failed while wiring up to the providers it consumes: ${err}`))
        if (wired > 0) logInfo(ELogComponent.CORE, `Wired ${wired} provider(s) that consume other providers`)

        // The third moment of the name-clash warning: every startup. The other two are on installing the
        // plugin and on installing the provider, because either of the two can arrive second and the user
        // has to find out just the same.
        warnNameCollisions([...localClusterInfo.pluviders.keys()], [...registeredProviders.keys()], 'at startup')

        /*
            Every OTHER family that consumes providers — senders and webhooks today; homepages, IdPs and
            the rest join by handing their instances to the same call — is wired now, with everything
            subscribable registered, and again whenever an instance is born later: a sender gets its
            instance when its first configuration is added, which may be a week after startup. The
            wiring stamps each one with its `<type>:<id>` identity, so a producer that keeps one
            credential per consumer (the cloud accounts) knows who is asking. See providers/Consumer.ts.
        */
        const extensionWiring: IExtensionWiringDeps = {
            isPresent: provId => localClusterInfo.providers.some(p => p.id === provId),
            isRegistered: provId => registeredProviders.has(provId),
            instantiate: async (provId, consumerId) => {
                logInfo(ELogComponent.CORE, `Provider '${provId}' is consumed by '${consumerId}', instantiating it`)
                return startRequiredProvider(provId)
            },
            getProvider: (provId, consumer) => localClusterInfo.getProvider(provId, consumer),
            warn: message => logWarning(ELogComponent.CORE, message),
            error: (consumerId, err) => logError(ELogComponent.CORE, `'${consumerId}' failed while wiring up to the providers it consumes: ${err}`)
        }
        const wiredSenders = await wireExtensionConsumers('sender', senderManager?.listInstances() ?? [], extensionWiring)
        const wiredWebhooks = await wireExtensionConsumers('webhook', webhookManager?.listInstances() ?? [], extensionWiring)
        if (wiredSenders + wiredWebhooks > 0) logInfo(ELogComponent.CORE, `Wired ${wiredSenders} sender(s) and ${wiredWebhooks} webhook(s) that consume providers`)
        // Instances born after this point (a configuration added while running) are wired the moment they start.
        if (senderManager && !senderManager.onInstanceStarted) senderManager.onInstanceStarted = instance => { void wireExtensionConsumers('sender', [instance], extensionWiring) }
        if (webhookManager && !webhookManager.onInstanceStarted) webhookManager.onInstanceStarted = instance => { void wireExtensionConsumers('webhook', [instance], extensionWiring) }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error setting up kubernetes requirements')
        logError(ELogComponent.CORE, err)
    }
}

/*
    Carga las DCE y deja el registro listo. Idempotente: se llama en el arranque y en cada preparación de
    instancia, y solo hace algo la primera vez.

    🔴 Va ANTES que cualquier manager que evalúe código de extensión — plugins y providers incluidos —,
    que es lo que RF6 pide (plans/completed/dce/PRD.md) y lo que NO se cumplía: estaba en
    prepareRunningInstance(), que corre DESPUÉS de createRunningInstance(), donde los plugins y los
    providers ya se han cargado y arrancado. Un provider que pidiese su DCE al arrancar no lo encontraba,
    y el fallo no se veía: getDce() lanza, el consumidor cuidadoso lo cuenta como «no está instalado», y lo
    que el usuario ve es una funcionalidad que no hace nada. Lo destapó cloud-config al estrenar aws-auth
    (2026-10-21).

    ⚠️ Lo que sigue pendiente es de dónde cuelga: el almacén del core lo decide la INSTALACIÓN (el entorno
    de ejecución y KWIRTH_STORE, que en Kubernetes puede mandar los datos a ficheros), nunca el cluster al
    que uno se conecte. Construirlo dentro del flujo de una instancia funciona por casualidad, no por
    diseño. Ver plans/dce-load-order/PRD.md.
*/
// What the front reads to resolve proxied cluster-list entries: the routers that are up right now
const announceRouters = (runningInstance: IRunningInstance): void => {
    runningInstance.kwirthData.routers = routerManager?.routerData() ?? []
}

/*
    A PLUTER: a plugin channel that is also a router (it implements IRouter: getRouterData is the declaration,
    as getPluviderData is a pluvider's). Called wherever a channel is registered, replaced or removed, with the
    instance now in place (undefined = gone), so the router table always points at the live channel.
*/
const isRouterChannel = (channel: unknown): channel is IRouter =>
    typeof (channel as { getRouterData?: unknown } | undefined)?.getRouterData === 'function'

const syncPluter = (channelId: string, channel: IChannel | undefined): void => {
    if (!routerManager) return
    if (isRouterChannel(channel)) routerManager.adoptPluter(channelId, channel)
    else routerManager.dropPluter(channelId)
}

const ensureDceManager = async (runningInstance:IRunningInstance) : Promise<void> => {
    if (!dceManager) {
        dceManager = new DceManager(runningInstance.configMaps, runningInstance.secrets)
        await dceManager.init()
        const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
        if (bundledExtensionsPath) await dceManager.installBundled(bundledExtensionsPath)
        await dceManager.loadAll()
        await dceManager.loadDevDces()
        // From here on, installing an extension that requires another checks it is there (RF8).
        const manager = dceManager
        setInstalledExtensionsSource(async () => {
            const idx = emptyInstalledIndex()
            const add = async (type: keyof typeof idx, mgr: { listInstalled(): Promise<{ id: string, version: string }[]> } | undefined): Promise<void> => {
                if (mgr) for (const m of await mgr.listInstalled()) idx[type].push({ id: m.id, version: m.version })
            }
            await add('dce', dceManager)
            if (pluginManager) await add('plugin', pluginManager)
            if (providerManager) await add('provider', providerManager)
            if (senderManager) await add('sender', senderManager)
            if (webhookManager) await add('webhook', webhookManager)
            if (themeManager) await add('theme', themeManager)
            if (homepageManager) await add('homepage', homepageManager)
            if (idpManager) for (const m of await idpManager.listInstalledMeta()) idx.idp.push({ id: m.id, version: m.version })
            if (aiToolsetManager) await add('aitoolset', aiToolsetManager)
            if (routerManager) await add('router', routerManager)
            return idx
        })
        /*
            Who consumes a DCE: uninstalling one in use and updating one across a major are refused
            with the list (RF9, RF11). The managers are read on every call, not copied — they do not
            exist yet at this point, and what is installed changes hot.
        */
        manager.setConsumerResolver(async (dceId: string) => {
            const requirers: IRequirer[] = []
            const add = (type: EExtensionType, metas: { id: string, requiresExtension?: IExtensionRequirement[] }[]): void => {
                for (const m of metas) requirers.push({ type, id: m.id, requiresExtension: m.requiresExtension })
            }
            if (pluginManager) add(EExtensionType.PLUGIN, await pluginManager.listInstalled())
            if (providerManager) add(EExtensionType.PROVIDER, await providerManager.listInstalled())
            if (senderManager) add(EExtensionType.SENDER, await senderManager.listInstalled())
            if (webhookManager) add(EExtensionType.WEBHOOK, await webhookManager.listInstalled())
            if (themeManager) add(EExtensionType.THEME, await themeManager.listInstalled())
            if (homepageManager) add(EExtensionType.HOMEPAGE, await homepageManager.listInstalled())
            if (idpManager) add(EExtensionType.IDP, await idpManager.listInstalledMeta())
            if (aiToolsetManager) add(EExtensionType.AITOOLSET, await aiToolsetManager.listInstalled())
            if (routerManager) add(EExtensionType.ROUTER, await routerManager.listInstalled())
            return findConsumers(requirers, EExtensionType.DCE, dceId)
        })
    }
}

const prepareRunningInstance = async (localKwirthData:KwirthData, runningInstance:IRunningInstance) : Promise<void> => {
    try {
        await ensureDceManager(runningInstance)
        if (!senderManager) {
            senderManager = new SenderManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets))
            await senderManager.init()
            await senderManager.loadAll()
            senderManager.loadDevSenders()
            await senderManager.loadPersistedConfigs()
            senderManager.loadDevSenderConfigs()
        }
        if (!webhookManager) {
            webhookManager = new WebhookManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets), `${envRootPath}/webhook`)
            await webhookManager.init()
            await webhookManager.loadAll()
            webhookManager.loadDevWebhooks()
            await webhookManager.loadPersistedConfigs()
            webhookManager.loadDevWebhookConfigs()
        }


        if (!themeManager) {
            themeManager = new ThemeManager(runningInstance.configMaps)
            await themeManager.init()
            themeManager.loadDevThemes()
        }

        if (!homepageManager) {
            homepageManager = new HomepageManager(runningInstance.configMaps)
            await homepageManager.init()
            homepageManager.loadDevHomepages()
        }

        if (!loginManager) {
            loginManager = new LoginManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets))
            await loginManager.init()
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await loginManager.installBundled(bundledExtensionsPath)
            loginManager.loadDevLogins()
        }

        if (!packManager) {
            packManager = new PackManager(runningInstance.configMaps)
        }

        if (!aiToolsetManager) {
            aiToolsetManager = new AiToolsetManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets))
            await aiToolsetManager.init()
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await aiToolsetManager.installBundled(bundledExtensionsPath)
            await aiToolsetManager.loadAll()
            aiToolsetManager.loadDevAiToolsets()
            // AFTER loading: the registry is memory, so the grants have to be applied again on every
            // startup or everything would end up granted to nobody — safe, but what the admin
            // configured would stop working.
            await aiToolsetManager.applyGrants()
            // and their settings, for the same reason (the dev ones get theirs when installed)
            await aiToolsetManager.applyConfigs()
        }

        // Routers: the core owns each one's instance, started here with its saved config (plans/router-extension)
        if (!routerManager) {
            routerManager = new RouterManager(runningInstance.configMaps, new ExtensionConfigStore(runningInstance.secrets), (id: string) => ({
                clusterUid: runningInstance.clusterInfo.id ?? '',
                clusterName: runningInstance.clusterInfo.name ?? '',
                kwirthVersion: runningInstance.kwirthData.version,
                loopbackUrl: `http://localhost:${envPort}${envRootPath}`,
                logger: componentLogger(ELogComponent.ROUTER, id)
            }))
            routerManager.setOnChange(() => announceRouters(runningInstance))
            await routerManager.init()
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await routerManager.installBundled(bundledExtensionsPath)
            await routerManager.loadAll()
            routerManager.loadDevRouters()
        }

        if (!docsManager) {
            docsManager = new DocsManager(runningInstance.configMaps)
            await docsManager.init()
            const bundledExtensionsPath = process.env.BUNDLED_EXTENSIONS_PATH
            if (bundledExtensionsPath) await docsManager.installBundled(bundledExtensionsPath)
            await docsManager.loadAll()
            docsManager.loadDevDocs()
        }

    let backChannelObject: IBackChannelObject = {
            logInfo: (message: unknown) => logInfo(ELogComponent.CHANNEL, message),
            logTrace: (message: unknown) => logTrace(ELogComponent.CHANNEL, message),
            logWarning: (message: unknown) => logWarning(ELogComponent.CHANNEL, message),
            logError: (message: unknown) => logError(ELogComponent.CHANNEL, message),
            writeStorage: async (id: string, secret: boolean, data: any) => {
                if (secret) {
                    const base64Data = Buffer.from(JSON.stringify(data), 'utf8').toString('base64')
                    await runningInstance.secrets.write('kwirth-store-channel-' + id, { data: base64Data })
                } else {
                    await runningInstance.configMaps.write('kwirth-store-channel-' + id, JSON.stringify(data))
                }
            },
            readStorage: async (id: string, secret: boolean) => {
                if (secret) {
                    let content = await runningInstance.secrets.read('kwirth-store-channel-' + id)
                    if (content && content['data']) {
                        const decodedString = Buffer.from(content['data'], 'base64').toString('utf8')
                        return JSON.parse(decodedString)
                    }
                    return undefined
                } else {
                    let content = await runningInstance.configMaps.read('kwirth-store-channel-' + id)
                    if (content) return JSON.parse(content)
                    return undefined
                }
            },
            writeStorageCommon: async (id: string, secret: boolean, data: any) => {
                if (secret) {
                    const base64Data = Buffer.from(JSON.stringify(data), 'utf8').toString('base64')
                    await runningInstance.secrets.write('kwirth-store-common-' + id, { data: base64Data })
                } else {
                    await runningInstance.configMaps.write('kwirth-store-common-' + id, JSON.stringify(data))
                }
            },
            readStorageCommon: async (id: string, secret: boolean) => {
                if (secret) {
                    let content = await runningInstance.secrets.read('kwirth-store-common-' + id)
                    if (content && content['data']) {
                        const decodedString = Buffer.from(content['data'], 'base64').toString('utf8')
                        return JSON.parse(decodedString)
                    }
                    return undefined
                } else {
                    let content = await runningInstance.configMaps.read('kwirth-store-common-' + id)
                    if (content) return JSON.parse(content)
                    return undefined
                }
            },
            // SANITISED catalogue of Kwirth users for the plugins (an IUserInfo subset; never
            // password/accessKey/resources). It decodes the kwirth-users secret. Read-only, failure-tolerant.
            getUsers: async (): Promise<IUserInfo[]> => {
                try {
                    const raw = await IdentityService.readUsers(runningInstance.secrets)
                    if (!raw) return []
                    const out: IUserInfo[] = []
                    for (const v of Object.values(raw)) {
                        try {
                            const u = JSON.parse(Buffer.from(v, 'base64').toString('utf8'))
                            const info = userInfoOf(u)   // id, name, IdP and tags — never the secrets
                            if (info) out.push(info)
                        }
                        catch { /* entrada corrupta: se ignora */ }
                    }
                    return out
                }
                catch { return [] }
            },
            // The plugin's install config (generic JSON) from its ConfigMap (editable in the plugin
            // manager). The plugin passes its own id. Read-only, failure-tolerant.
            getPluginConfig: async (pluginId: string): Promise<Record<string, unknown>> => {
                try { return (await pluginManager?.getConfig(pluginId)) ?? {} }
                catch { return {} }
            },
            senders: senderManager,
            webhooks: webhookManager,
            // Back-to-back federation (framework): it opens a client WS towards a remote cluster and
            // manages it (START with ITS accessKey, reconnection with backoff, capture of the instance).
            // The raw WS is not exposed; the plugin uses the handle. The implementation lives in
            // tools/RemoteChannel.
            // A PROXIED endpoint (with 'route') is dialled through its ROUTER on this very core, over loopback
            // (tools/ClusterRouting); one without a route goes through untouched.
            openRemoteChannel: (endpoint, config, handlers) => {
                const resolved = resolveRemoteEndpoint(endpoint, `http://localhost:${envPort}${envRootPath}`, routerManager?.routerData() ?? [])
                if (!resolved) {
                    logError(ELogComponent.CHANNEL, `openRemoteChannel: cluster '${endpoint.name}' is reached through the router '${endpoint.route?.resolver}', which is not installed or not started: the connection stays down`)
                    return unresolvableRemoteChannel(handlers)
                }
                return openRemoteChannel(resolved, config, handlers, (m) => logError(ELogComponent.CHANNEL, m), (m) => logInfo(ELogComponent.CHANNEL, m), (m) => logTrace(ELogComponent.CHANNEL, m))
            },
            // Reads a user's PROFILE store (ConfigMap kwirth-store-<userId>, key '<group>-<key>') and
            // returns the value already parsed (the store keeps each value JSON-stringified). Read-only,
            // tolerante a fallo. Ej.: readUserStore(userId, 'clusters', 'list') → IClusterEndpoint[].
            readUserStore: async (userId: string, group: string, key: string): Promise<unknown> => {
                try {
                    const data: any = await runningInstance.configMaps.read(userStoreName(userId), {})
                    if (!data || typeof data !== 'object') return undefined
                    const raw = data[group + '-' + key]
                    if (raw === undefined) return undefined
                    // the cluster list without the entries the user switched off (tools/ClusterListFilter)
                    return userStoreValueForExtensions(group, key, typeof raw === 'string' ? JSON.parse(raw) : raw)
                }
                catch { return undefined }
            },
            // Who is at the other end of a WebSocket of this channel, resolved when it connected (K2, tools/WsCallerAddress)
            callerAddressOf: (webSocket: WebSocket): ICallerAddress | undefined => wsCallers?.addressOf(webSocket),
            // The core's own version, for a channel that tells its peers (K3)
            kwirthVersion: runningInstance.kwirthData.version,
            // This core over loopback, for a channel that delivers traffic it carries (a pluter), as a router gets it
            loopbackUrl: `http://localhost:${envPort}${envRootPath}`,
        }

        runningInstance.clusterInfo.senders = senderManager
        runningInstance.clusterInfo.routes = routeRegistry
        runningInstance.clusterInfo.dces = dceManager
        // Every type's installed list, read from its manager when asked (some do not exist yet here).
        runningInstance.clusterInfo.extensions = buildExtensionAccess(() => ({
            [EExtensionType.PLUGIN]: pluginManager && (() => pluginManager!.listInstalled()),
            [EExtensionType.PROVIDER]: providerManager && (() => providerManager!.listInstalled()),
            [EExtensionType.SENDER]: senderManager && (() => senderManager!.listInstalled()),
            [EExtensionType.WEBHOOK]: webhookManager && (() => webhookManager!.listInstalled()),
            [EExtensionType.THEME]: themeManager && (() => themeManager!.listInstalled()),
            [EExtensionType.HOMEPAGE]: homepageManager && (() => homepageManager!.listInstalled()),
            [EExtensionType.LOGIN]: loginManager && (() => loginManager!.listInstalled()),
            [EExtensionType.PACK]: packManager && (() => packManager!.listInstalled()),
            [EExtensionType.DOCS]: docsManager && (() => docsManager!.listInstalled()),
            [EExtensionType.AITOOLSET]: aiToolsetManager && (() => aiToolsetManager!.listInstalled()),
            [EExtensionType.DCE]: dceManager && (() => dceManager!.listInstalled()),
            [EExtensionType.ROUTER]: routerManager && (() => routerManager!.listInstalled()),
            [EExtensionType.IDP]: idpManager && (() => idpManager!.listInstalledMeta())
        }))
        /*
            Read at the moment of asking, not copied: plugins are installed, reloaded and removed hot.

            ⚠️ Not guarded on pluginManager HERE: on the first start it does not exist yet — it is created
            in setKubernetesClusterKwirthRequirements(), right below — and a guard left the access unset
            for good, so Status said the core did not list its plugins. Asked before it exists, it throws:
            "unknown", never an empty list that would read as "no plugins".
        */
        runningInstance.clusterInfo.plugins = {
            listPlugins: async () => {
                if (!pluginManager) throw new Error('the plugin manager is not ready yet')
                return buildPluginStatuses({
                    metas: await pluginManager.listInstalled(),
                    registered: new Set(registeredChannels.keys()),
                    running: runningInstance.channels,
                    remote: new Set(runningInstance.remoteChannels.map(c => c.id))
                })
            }
        }
        runningInstance.clusterInfo.webhooks = webhookManager
        runningInstance.backChannelObject = backChannelObject
        runningInstance.providerStorage = buildProviderStorage(runningInstance.configMaps, runningInstance.secrets)
        runningInstance.clusterInfo.type = localKwirthData.clusterType
        /*
            🔴 Las DCE, ANTES de que se evalúe el código de ninguna extensión.

            `setKubernetesClusterKwirthRequirements()` carga y arranca los PLUGINS y los PROVIDERS, y hasta
            hoy las DCE se cargaban después, en `prepareRunningInstance()`. Eso incumplía RF6 —el propio
            comentario de allí decía que iban primero— y el fallo no se veía: un provider que pedía su DCE
            al arrancar recibía la excepción de `getDce()`, la contaba como «no instalado», y lo que
            quedaba era una funcionalidad que no hacía nada y un log mudo.

            Aquí ya está todo lo que necesitan: el almacén del core (`configMaps`/`secrets`) se resuelve
            mucho antes, en este mismo `createRunningInstance`.
        */
        await ensureDceManager(runningInstance)
        await setKubernetesClusterKwirthRequirements(runningInstance, localKwirthData, runningInstance.clusterInfo, backChannelObject)

        // this '.channels' object is sent to clients when they want to know something about support channels on the backend they're connected to.
        // Hosted channels are announced as LOCAL; 'single' channels not hosted here (see gate) are announced as REMOTE.
        localKwirthData.channels = [
            ...Array.from(runningInstance.channels.values()).map(c => announcedLocalChannelData(c)),
            ...runningInstance.remoteChannels,
        ]

        logInfo(ELogComponent.CORE, `Enabled channels for this (kubernetes) run are: ${Array.from(runningInstance.channels.keys()).map(c => `'${c}'`).join(', ')}`)
        logInfo(ELogComponent.CORE, `Enabled providers for this (kubernetes) run are: ${Array.from(runningInstance.clusterInfo.providers).map(p => `'${p.id}'`).join(', ')}`)
        logInfo(ELogComponent.CORE, `Detected own namespace: ${localKwirthData.namespace}`)
        if (localKwirthData.deployment !== '')
            logInfo(ELogComponent.CORE, `Detected own deployment: ${localKwirthData.deployment}`)
        else
            logInfo(ELogComponent.CORE, `No deployment detected. Kwirth is not running inside a cluster`)

        /*
            AI usage control. common-ai wraps every LLM call but stores nothing: it counts against
            whoever is registered here. Registered once, at startup, because the plugins execute THIS
            copy of common-ai — they map it to global.__kwirth_back__ — so one registration covers every
            channel without any of them knowing.

            It never throws: with no SQL it falls back to counting in memory and says so. An AI service
            that refuses to start because it cannot count is worse than one that counts badly.
        */
        setUsageService(await createUsageService())
        /*  Y su LOGGER, para que lo que escriba common-ai salga como todo lo demás.

            Sus avisos salían por `console.warn`: sin hora, sin componente y sin nivel, en medio de un
            log donde cada línea los lleva. Son justo los que dicen que los contadores no responden y que
            los topes NO se están aplicando, o que una llamada al modelo tardó 38 s — lo que nadie quiere
            descubrir por la factura. Pasando por el logger del core se pueden filtrar por componente y
            silenciar como el resto. Visto en el log de dev el 2026-10-18. */
        setAiLogger((m: string) => logWarning(ELogComponent.CORE, m))

        /*
            If the previous container died, its log is the only thing that explains why, and it is only
            alive NOW: the kubelet rotates it and a rollout takes it away. It is read here, once, and kept
            in memory so that the About can show it. Its failing does not matter —it is diagnosis, not
            startup— which is why readPreviousContainerLog() never throws.
        */
        if (localKwirthData.inCluster && process.env.HOSTNAME) {
            const settings = await SettingsApi.read(runningInstance.configMaps)
            // How many lines, from Kwirth's settings (or from PREVIOUSLOGLINES, or 1000)
            const lines = SettingsApi.resolvePreviousLogLines(settings)
            const previous = await readPreviousContainerLog(runningInstance.clusterInfo.coreApi, localKwirthData.namespace, process.env.HOSTNAME, lines)

            /*
                Nobody opens the About because things are going well. The restart is shouted at the
                console and, if a sender is configured, sent out — which is the only half that reaches
                whoever is not looking at a terminal at four in the morning.
            */
            if (previous.restarted) {
                logPreviousContainerBanner(previous)
                const senderId = settings.previousLogSenderId
                const configName = settings.previousLogSenderConfigName
                if (senderId && configName && senderManager) {
                    const message = buildPreviousContainerMessage(previous, SettingsApi.resolvePreviousLogSenderLines(settings), localKwirthData.namespace, process.env.HOSTNAME)
                    /*
                        SenderManager.send() SWALLOWS the failure: it logs and returns undefined, which
                        is also what a notification sender returns when it worked. So the outcome is
                        said here, or a misconfigured sender is indistinguishable from a delivered one.
                    */
                    try {
                        await senderManager.send(senderId, configName, message)
                        logInfo(ELogComponent.CORE, `Previous container log sent to sender '${senderId}::${configName}' (${message.metadata?.linesSent} lines)`)
                    }
                    catch (err) {
                        logError(ELogComponent.CORE, `Could not send the previous container log to '${senderId}::${configName}': ${err}`)
                    }
                }
                else if (senderId && configName) {
                    logError(ELogComponent.CORE, `Previous container log NOT sent: sender '${senderId}::${configName}' is configured but the sender manager is not available`)
                }
            }
        }

        if (envForward) {
            logInfo(ELogComponent.CORE, 'Will try to configure FORWARDing...')
            if (runningInstance.kwirthData.inCluster) {
                logInfo(ELogComponent.CORE, 'FORWARD for inCluster is being configured...')
                if (envRootPath!=='') {
                    configureForward(runningInstance.clusterInfo, app)
                }
                else {
                    logInfo(ELogComponent.CORE, 'FORWARD for kubernetes Kwirth cannot be started since Kwirth must have a root path specified (like /kwirth, for example). Kwirth cannot FORWARD if it is running on root (/) path')
                }
            }
            else if (runningInstance.kwirthData.isDesktop) {
                logInfo(ELogComponent.CORE, 'FORWARD for desktop should be implemented')
            }
            else {
                logInfo(ELogComponent.CORE, 'FORWARD not available (not inCluster and not isDesktop)')
            }
        }
        else {
            logInfo(ELogComponent.CORE, 'No FORWARD mechanism will be available.')
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error preparing kubernetes')
        logError(ELogComponent.CORE, err)
    }
}

const launchKubernetes = async (context:string|undefined, localKwirthData:KwirthData, expressApp:Application) : Promise<void> => {
    try {
        logInfo(ELogComponent.CORE, 'Start Kubernetes Kwirth')
        if (localKwirthData) {
            logInfo(ELogComponent.CORE, `Initial kwirthData`)
            logInfo(ELogComponent.CORE, localKwirthData)
            try {
                let runningInstance = await createRunningInstance(context, localKwirthData)
                if (runningInstance) {
                    setupProcessHooks(runningInstance, localKwirthData)

                    await prepareRunningInstance(localKwirthData, runningInstance)
                    runningInstances.push(runningInstance)
                    activateRunningInstance(runningInstance)
                    await startRunningInstance(runningInstance, expressApp)
                }
                else {
                    logError(ELogComponent.CORE, 'Cannot get a running instance')
                }
            }
            catch (err){
                logError(ELogComponent.CORE, err)
            }
        }
        else {
            logError(ELogComponent.CORE, 'Cannot get kwirthdata launching Kubernetes, exiting...')
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error launching kubernetes')
        logError(ELogComponent.CORE, err)
    }
}

const launchDocker = async (context:string|undefined, localKwirthData:KwirthData, expressApp:Application) : Promise<void> => {
    try {
        logInfo(ELogComponent.CORE, `Start Kwirth (running on '${localKwirthData.executionEnvironment}')`)
        if (localKwirthData) {
            logInfo(ELogComponent.CORE, `Initial kwirthData`)
            logInfo(ELogComponent.CORE, localKwirthData)
            try {
                let runningInstance = await createRunningInstance(context, localKwirthData)
                if (runningInstance) {
                    await prepareRunningInstance(localKwirthData, runningInstance)
                    runningInstances.push(runningInstance)
                    activateRunningInstance(runningInstance)
                    await startRunningInstance(runningInstance, expressApp)
                }
                else {
                    logError(ELogComponent.CORE, 'Cannot get a running instance')
                }
            }
            catch (err){
                logError(ELogComponent.CORE, err)
            }
        }
        else {
            logError(ELogComponent.CORE, 'Cannot get kwirthdata launching Docker, exiting...')
        }
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error launching docker')
        logError(ELogComponent.CORE, err)
    }
}

const launchDesktop = async (localKwirthData:KwirthData, expressApp:Application) : Promise<void> => {
    try {
        logInfo(ELogComponent.CORE, 'Start Desktop Kwirth')
        if (localKwirthData) {
            logInfo(ELogComponent.CORE, `Initial kwirthData`)
            logInfo(ELogComponent.CORE, localKwirthData)
            try {
                // Desktop only: the kubeconfig the desktop app manages. Recorded together, before mounting.
                recordRoute('/core/desktop/kubeconfig', ERouteOwnerKind.CORE, 'desktop', undefined, ['GET', 'POST', 'DELETE'])
                recordRoute('/core/desktop/kube-available', ERouteOwnerKind.CORE, 'desktop', undefined, ['POST'])
                expressApp.get('/core/desktop/kubeconfig', (req:Request,res:Response) => {
                    try {
                        let kubeConfig = new KubeConfig()
                        kubeConfig.loadFromDefault()
                        let myContexts = JSON.parse(JSON.stringify(kubeConfig.contexts))
                        myContexts.forEach( (context:any) => {
                            const cluster = kubeConfig.clusters.find(c => c.name === context.cluster)
                            if (cluster) context.server = cluster.server
                        })
                        res.status(200).json(myContexts)
                    }
                    catch (err) {
                        res.status(500).json({})
                        logError(ELogComponent.CORE, err)
                    }
                })
                const checkKubeAvailable = (rawUrl: string): Promise<boolean> => new Promise((resolve) => {
                    let responded = false
                    const respond = (value: boolean) => { if (responded) return; responded = true; resolve(value) }
                    try {
                        const parsed = new URL(rawUrl)
                        const options = { hostname: parsed.hostname, port: parsed.port || 443, path: '/version', method: 'GET', rejectUnauthorized: false }
                        let timer: ReturnType<typeof setTimeout>
                        const request = https.request(options, (hres) => {
                            let raw = ''
                            hres.on('data', (chunk: string) => raw += chunk)
                            hres.on('end', () => {
                                clearTimeout(timer)
                                if (hres.statusCode === 200 || hres.statusCode === 401 || hres.statusCode === 403) {
                                    try { const json = JSON.parse(raw); respond(!!(json.kind === 'Status' || json.major || json.gitVersion)) }
                                    catch { respond(false) }
                                }
                                else { respond(false) }
                            })
                        })
                        timer = setTimeout(() => { request.destroy(); respond(false) }, 2500)
                        request.on('error', () => { clearTimeout(timer); respond(false) })
                        request.end()
                    }
                    catch { respond(false) }
                })
                expressApp.post('/core/desktop/kube-available', async (req:Request, res:Response) => {
                    const urls: string[] = req.body?.urls
                    if (!Array.isArray(urls) || urls.length === 0) { res.status(400).json({}); return }
                    const results = await Promise.all(urls.map(url => checkKubeAvailable(url).then(ok => [url, ok] as [string, boolean])))
                    res.status(200).json(Object.fromEntries(results))
                })
                expressApp.delete('/core/desktop/kubeconfig', (req:Request,res:Response) => {
                    try {
                        let contextName = req.body.context
                        if (contextName) {
                            let ri = runningInstances.find(r => r.desktopContext === contextName)
                            if (ri) {
                                // +++ implement remove runninginstance? or keep them started?
                                res.status(200).json({})
                            }
                            else {
                                res.status(404).json({})
                            }
                        }
                        else {
                            res.status(404).json({})
                        }
                    }
                    catch (err) {
                        res.status(500).json({})
                        logError(ELogComponent.CORE, err)
                    }
                })
                expressApp.post('/core/desktop/kubeconfig', async (req:Request, res:Response) => {
                    try {
                        let contextName:string = req.body.context
                        logInfo(ELogComponent.CORE, 'Activating context for desktop use: '+contextName)
                        if (contextName) {
                            let existingRunningInstance = runningInstances.find(r => r.desktopContext === contextName)
                            if (existingRunningInstance) {
                                logInfo(ELogComponent.CORE, 'Already activated '+contextName)
                                activateRunningInstance(existingRunningInstance)
                                res.status(200).json(existingRunningInstance.apiKeyApi?.apiKeys[0])  // we just reuse the first desktop ApiKey (there should be no other kind of Api Keysstsored)
                            }
                            else {
                                let runningInstance = await createRunningInstance(contextName, localKwirthData) 
                                if (runningInstance) {
                                    runningInstance.desktopContext = contextName
                                    await prepareRunningInstance(localKwirthData, runningInstance)
                                    runningInstances.push(runningInstance)
                                    activateRunningInstance(runningInstance)
                                    await startRunningInstance(runningInstance, expressApp)

                                    logInfo(ELogComponent.CORE, 'Creating instance for context' + contextName)
                                    // +++ we should be using a common function for creating api key
                                    let description = 'Volatile key for desktop'
                                    let expire:number = Date.now() + 10000000000  // 4 months
                                    let days:number = 1
                                    /*
                                        The desktop user is the owner of the machine and of its kubeconfig: what Kwirth guards
                                        behind 'admin' (managing extensions, users, keys) is already within their reach. With
                                        'cluster' alone, everything gated on 'admin' was closed on the desktop — Magnify's
                                        Extensions section among them. Same resources as the default 'admin' user.
                                    */
                                    let accessKey:AccessKey = { id: uuid(), type: 'volatile', resources: 'cluster,admin::::' }
                                    let apiKey:ApiKey={ accessKey, description, expire, days }
                                    if (runningInstance.apiKeyApi) 
                                        runningInstance.apiKeyApi.apiKeys.push(apiKey)
                                    else
                                        throw new Error('no apikeyapis')
                                    res.status(200).json({ accessKey })
                                }
                                else {
                                    logError(ELogComponent.CORE, 'Could not get a running instance')
                                    res.status(400).json({})
                                }
                            }
                        }
                        else {
                            res.status(500).json({error: 'NotFound'})
                        }
                    }
                    catch (err) {
                        res.status(500).json({})
                        logError(ELogComponent.CORE, err)
                    }
                })
            }
            catch (err){
                logError(ELogComponent.CORE, err)
            }
        }
        else {
            logError(ELogComponent.CORE, 'Cannot get kwirthdata launching desktop, exiting...')
        }    
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error launching desktop')
        logError(ELogComponent.CORE, err)
    }
}

const startNodeTasks = () => {
    // launch GC every 15 secs
    if (global.gc) {
        logInfo(ELogComponent.CORE, 'GC will run every 15 secs asynchronously')
        setInterval ( () => {
            if (global.gc) global.gc()
       }, 15000)
    }
    else {
        logInfo(ELogComponent.CORE, `No GC will run. You'd better enable it by adding '--expose-gc' to your node start command`)
    }

    // Heap status, once a minute. It says what it is: the bare object came out as an anonymous blob
    // of numbers that nothing in the line identified.
    setInterval ( () => {
        logInfo(ELogComponent.CORE, `Heap statistics: ${JSON.stringify(v8.getHeapStatistics())}`)
    }, 60000)
}

const configureForward = (localClusterInfo:ClusterInfo, expressApp:Application) => {
    expressApp.use(cookieParser())
    expressApp.use(cors({
        allowedHeaders: ['Content-Type', 'Authorization', 'x-kwirth-app'],
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
    }))

    const getDynamicTarget = (req: Request): string => {
        let dest= req.cookies['x-kwirth-forward']
        return 'http://'+dest
    }

    const dynamicProxy = createProxyMiddleware({
        target: 'https://www.w3.org/',        // Initial value (required but usesless)
        router: getDynamicTarget,             // decide target for each request
        changeOrigin: true,
        on: {
            proxyReq: fixRequestBody,         // Keep PUT/POST body integrity
        },
    })

    async function getPodIp(coreApi:CoreV1Api, namespace:string, podName:string) {
        try {
            const response = await coreApi.readNamespacedPod({
                name: podName,
                namespace: namespace
            })
            
            const podIp = response!.status?.podIP
            
            if (podIp) {
                return podIp
            }
            else {
                logInfo(ELogComponent.CORE, 'Pod exists, but it seems to not to have an assigned IP')
            }
        }
        catch (err) {
            logError(ELogComponent.CORE, 'Error getting pod')
        }
    }

    expressApp.use(async (req: Request, res: Response, next: NextFunction) => {
        if (req.url.startsWith(`/healthz`) || req.url.startsWith(`/health`)) {
            return next()
        }
        if (!req.url.startsWith(`${envRootPath}`)) {
            if (req.cookies['x-kwirth-refresh']==='1') {
                res.cookie('x-kwirth-refresh', '2', { path: '/' })
                res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
                res.set('Pragma', 'no-cache')
                res.set('Expires', '0')
                res.redirect('/')
                return
            }
            let dest = req.cookies['x-kwirth-forward']
            logInfo(ELogComponent.CORE, `[PROXY] dynamic routing to '${dest}' requesting '${req.url}'`)
            return dynamicProxy(req, res, next)
        }
        if (req.url.startsWith(`${envRootPath}/port-forward/pod`)) {
            try {
                let namespace=req.url.split('/')[4]
                let podname=req.url.split('/')[5]
                let port=req.url.split('/')[6]
                logInfo(ELogComponent.CORE, `[PROXY] Launch port forward for pod ${namespace}/${podname}`)
                let ip = await getPodIp(localClusterInfo.coreApi, namespace, podname)
                logInfo(ELogComponent.CORE, `[PROXY] IP ` + ip)
                res.cookie('x-kwirth-forward', ip+':'+port, { path: '/' })
                res.cookie('x-kwirth-refresh', '1', { path: '/' })
                res.redirect('/')
                return
            }
            catch (err) {
                logError(ELogComponent.CORE, 'Error processing port-forward')
                logError(ELogComponent.CORE, err)
            }
        }
        next()
    })
}

let httpServer: http.Server | undefined
let wsServer: WebSocketServer | undefined

// true from KWI1500I on: until then the front's page is STARTING_PAGE (see the middleware that serves it)
let kwirthReady = false
const STARTING_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="3">
<title>Kwirth is starting</title>
<style>
    :root { --bg: #f5f6f8; --fg: #1f2933; --muted: #6b7785; --accent: #1976d2 }
    @media (prefers-color-scheme: dark) { :root { --bg: #121417; --fg: #e4e7eb; --muted: #9aa5b1; --accent: #64b5f6 } }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
           background: var(--bg); color: var(--fg); font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif }
    .box { text-align: center; padding: 16px }
    .spinner { width: 36px; height: 36px; margin: 0 auto 20px; border-radius: 50%;
               border: 3px solid var(--muted); border-top-color: var(--accent); animation: spin 1s linear infinite }
    h1 { font-size: 1.4rem; font-weight: 600; margin: 0 0 8px }
    p { margin: 0; color: var(--muted) }
    @keyframes spin { to { transform: rotate(360deg) } }
</style>
</head>
<body>
<div class="box">
    <div class="spinner"></div>
    <h1>Kwirth is starting</h1>
    <p>This page will reload by itself as soon as it is ready.</p>
</div>
</body>
</html>`

const createHttpServers = (localKwirthData:KwirthData, expressApp:Application, instances:IRunningInstance[], localProcessClientMessage:(webSocket: WebSocket, message: string, ri:IRunningInstance) => Promise<void>) => {
    try {
        // The trusted proxies the WebSocket clients' addresses are resolved with: the login IP filter's (K2)
        wsCallers = new WsCallerAddresses(async () => {
            const ri = instances.find(r => r.active)
            /*
                This runs BEFORE the instance is activated (launchKubernetes/launchDocker come after): no instance
                is not an empty list, it is a list not read yet. Answering [] here made every socket of the first
                30 s (the spokes that link the moment the hub starts) be resolved without trusted proxies, and an
                Ianus hub showed its ingress as their From (AKS, 2026-11-18). Thrown: it is read again when asked.
            */
            if (!ri) throw new Error('no active instance yet: the settings cannot be read')
            return addressesOf(trustedProxiesOf(await SettingsApi.read(ri.configMaps)))
        })
        void wsCallers.refresh()

        // create HTTP and WS servers
        logInfo(ELogComponent.CORE, 'Creating HTTP server...')
        httpServer = http.createServer(expressApp)
        /*
            Node closes idle connections after 5 seconds, and whoever sends us data REUSES them: a
            collector sending every 10 s always writes onto a socket we have just closed, and on the other
            side a network error shows up —not an HTTP error— that looks as though kwirth were not
            listening when it is. It happened with Fluent Bit and its http output.

            It is raised to 65 s, above the spacing of the usual clients' sends. The headersTimeout MUST
            stay above the keepAliveTimeout: otherwise Node cuts the request off while its headers are
            still being read.
        */
        httpServer.keepAliveTimeout = envKeepAliveMs
        httpServer.headersTimeout = envKeepAliveMs + 5000
        logInfo(ELogComponent.CORE, 'Creating WS server...')
        // perMessageDeflate: it compresses the WS's large messages (snapshots of Defender findings that
        // can weigh megabytes, for instance). The browser negotiates the extension automatically (no
        // change in the front end). `threshold` avoids compressing the small control messages; the
        // context and concurrency settings are the ones `ws` recommends so memory is not fragmented with
        // several connections.
        wsServer = new WebSocketServer({
            server: httpServer,
            skipUTF8Validation: true,
            perMessageDeflate: {
                threshold: 1024,                    // solo comprime payloads > 1KB
                serverNoContextTakeover: true,      // libera el contexto zlib entre mensajes (menos memoria)
                clientNoContextTakeover: true,
                serverMaxWindowBits: 10,
                concurrencyLimit: 10,               // límite de operaciones zlib concurrentes
                zlibDeflateOptions: { chunkSize: 1024, memLevel: 7, level: 3 },
                zlibInflateOptions: { chunkSize: 10 * 1024 }
            }
        })

        /*
            🔴 El upgrade se acepta SOLO en la ruta de este Kwirth.

            Montado con `server:` y sin `path`, `ws` acepta el upgrade en cualquier ruta, y la única criba
            era el ingress del cliente — que no controlamos y que puede no respetar su propia declaración:
            en un despliegue real, un `pathType: Prefix` sobre `/kwirth` dejaba entrar `/kwirth2` y
            `/kwirthXYZ`, y el canal se abría por ellas (2026-10-09). `shouldHandle` es el punto que la
            librería ofrece para decidirlo; devolver false responde 400 y cierra, sin llegar a abrir nada.
        */
        wsServer.shouldHandle = (req: IncomingMessage): boolean => {
            if (wsUpgradeAllowed(req.url, envRootPath)) return true
            logWarning(ELogComponent.CORE, `WS upgrade REFUSED for '${(req.url || '').split('?')[0]}': this Kwirth serves '${envRootPath}' (a path that merely starts the same is NOT a subpath)`)
            return false
        }

        wsServer.on('connection', (webSocket:WebSocket, req:IncomingMessage) => {
            /*
                Only a log line, and it says what it knows: the address of the connection and, apart, the
                X-Forwarded-For as it came. It used to print the header's LEFTMOST entry as "the client",
                which is precisely the one anybody can write. Nothing is decided with this; the address
                that decides (the login) is resolved with the trusted proxies, in ClientIp.
            */
            const ip = normalizeIp(req.socket.remoteAddress) || 'an unknown address'
            const forwardedFor = req.headers['x-forwarded-for']
            const forwardedText = Array.isArray(forwardedFor) ? forwardedFor.join(', ') : forwardedFor
            logInfo(ELogComponent.CORE, `Client connected from ${ip}${forwardedText ? ` (X-Forwarded-For: ${forwardedText})` : ''}`)
            // And THIS one the channels may decide with: resolved with the trusted proxies (K2)
            wsCallers?.remember(webSocket, req.socket.remoteAddress, forwardedFor)

            /*
                A WebSocket under <rootPath>/router/<id>/... belongs to that ROUTER (tools/RouteGate): the core
                authenticates it and hands it over, and forgets it. Any other path goes on exactly as before.
            */
            const routed = routerPathOf(req.url, envRootPath)
            if (routed) {
                void handleRouterWebsocket(webSocket as unknown as WsSocket, req, routed.id, routed.rest)
                return
            }

            if (req.url) {
                // This block precesses web socket connections for channels (they are not the websocket connecitons for kwrith itself)
                const fullUrl = new URL(req.url, `http://${req.headers.host}`)
                const challenge = fullUrl.searchParams.get('challenge')
                if (challenge) {
                    let ri = instances.find(r => r.active)
                    if (!ri) {
                        logWarning(ELogComponent.CORE, 'No running Instance found on WS connection')
                        return
                    }
                    let websocketRequestIndex = ri.clusterInfo.pendingWebsocket.findIndex(i => i.challenge === challenge)
                    if (websocketRequestIndex>=0) {
                        let websocketRequest = ri.clusterInfo.pendingWebsocket[websocketRequestIndex]
                        logInfo(ELogComponent.CORE, 'Websocket request received for channel ' + websocketRequest.channel)
                        if (!ri.channels.has(websocketRequest.channel)) {
                            webSocket.close()
                            logError(ELogComponent.CORE, 'Channel not found')
                            logError(ELogComponent.CORE, websocketRequest.channel)
                            return
                        }
                        let channel = ri.channels.get(websocketRequest.channel)!
                        logInfo(ELogComponent.CORE, 'Websocket connection request routed to' + websocketRequest.channel)
                        channel.websocketRequest(webSocket, websocketRequest.instance, websocketRequest.instanceConfig)
                        // closed along with its instance if the key that started it is deleted (K1)
                        liveKeyConnections.attachSocket(websocketRequest.channel, websocketRequest.instance, webSocket)
                        ri.clusterInfo.pendingWebsocket.splice(websocketRequestIndex,1)
                        return
                    }
                    else {
                        logError(ELogComponent.CORE, 'Instance not found for completing webscoket request:')
                        logError(ELogComponent.CORE, challenge)
                        webSocket.close()
                        return
                    }
                }
            }

            /*
                The server listens a couple of seconds BEFORE the running instance is active (measured on a dev
                restart: the socket is accepted ~2 s before anything answers). What arrived in that window used to
                be dropped with only a log line — typically the START a front sends the moment it reconnects
                after a restart, which left its tab with no instance and no error at all. It is held instead, and
                replayed IN ORDER once the instance is active; whatever arrives meanwhile queues behind it.
            */
            const held: string[] = []
            let holdTimer: NodeJS.Timeout | undefined
            let holdStartedAt = 0
            // active is not enough: it is set before the instance has its keys and channels (IRunningInstance.ready)
            const servingInstance = () => instances.find(r => r.active && r.ready)
            const replayHeld = () => {
                const ri = servingInstance()
                if (!ri) {
                    if (Date.now() - holdStartedAt < WS_HOLD_MAX_MS) return
                    logWarning(ELogComponent.CORE, `No running Instance ready after ${WS_HOLD_MAX_MS} ms: dropping ${held.length} held WS message(s)`)
                    held.length = 0
                }
                else {
                    for (const message of held.splice(0)) localProcessClientMessage(webSocket, message, ri)
                }
                clearInterval(holdTimer)
                holdTimer = undefined
            }

            webSocket.onmessage = (event) => {
                const ri = servingInstance()
                if (ri && held.length === 0) {
                    localProcessClientMessage(webSocket, event.data, ri)
                    return
                }
                held.push(event.data)
                if (!holdTimer) {
                    holdStartedAt = Date.now()
                    holdTimer = setInterval(replayHeld, WS_HOLD_POLL_MS)
                }
            }

            const cleanupNonReconnectable = (reason: string) => {
                const ri = instances.find(r => r.active)
                if (!ri) {
                    logWarning(ELogComponent.CORE, `No running instance found on WS ${reason}`)
                    return
                }
                for (const channel of ri.channels.values()) {
                    if (channel.containsConnection(webSocket)) {
                        logWarning(ELogComponent.CORE, `Connection from IP ${ip} to channel ${channel.getChannelData().id} ${reason}.`)
                        if (!channel.getChannelData().reconnectable) {
                            channel.removeConnection(webSocket)
                        }
                    }
                }
                // what the channels have just let go of leaves the key index too (K1)
                liveKeyConnections.prune(ri.channels, webSocket)
            }

            webSocket.onclose = () => {
                logInfo(ELogComponent.CORE, 'Client disconnected')
                // nobody left to answer: what was still held goes with the socket
                clearInterval(holdTimer)
                held.length = 0
                cleanupNonReconnectable('closed')
                if (runningEnv.isDesktop) {
                    // +++ if session is desktop, we remove everything and stop everything
                }
            }

            webSocket.onerror = (err) => {
                logError(ELogComponent.CORE, `WebSocket error from IP ${ip}: ${err}`)
                cleanupNonReconnectable('errored')
            }
        })

        logInfo(ELogComponent.CORE, 'Listening...')
        httpServer.listen(envPort, () => {
            logInfo(ELogComponent.CORE, `Server is listening on port ${envPort}`)
            if (localKwirthData.inCluster) {
                logInfo(ELogComponent.CORE, `Kwirth is running INSIDE cluster`)
            }
            else {
                logInfo(ELogComponent.CORE, `Kwirth is running OUTSIDE a cluster`)
            }
        })
    }
    catch (err) {
        logError(ELogComponent.CORE, 'Error creatinh HTTP/WS server')
        logError(ELogComponent.CORE, err)
    }
}

const setupProcessHooks = (runningInstance: IRunningInstance, kwirthData:KwirthData) => {
    const handleNodeProcessSignal = (signal:any) => {
        logWarning(ELogComponent.CORE, `⚠️ Signal ${signal} received. We just close everything.`)
        wsServer?.clients.forEach(client => client.terminate())
        wsServer?.close()
        httpServer?.closeAllConnections()
        httpServer?.close()
        process.exit(0)
    }

    /*
        An Error has NO enumerable properties, so JSON.stringify(err) returns '{}'. The core died writing
        "Reason: {}" and there was no way of knowing what had happened nor from where, which is exactly
        the only thing needed: these rejections usually come from an extension, not from the core.
        An unhandled rejection from the 'trivy' provider gave it away.
    */
    const describeFailure = (value: any): string => {
        if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`
        if (value && typeof value === 'object') {
            try { return JSON.stringify(value) }
            catch { return String(value) }   // referencias circulares
        }
        return String(value)
    }

    const exitAndLog = async (signal:any, reason:any, promise:any, err: any, origin: any, exitCode:number, waitSeconds: number) => {
        if (reason) {
            logError(ELogComponent.CORE, 'Reason:')
            logError(ELogComponent.CORE, describeFailure(reason))
        }
        if (promise) {
            logError(ELogComponent.CORE, 'Promise:')
            logError(ELogComponent.CORE, JSON.stringify(promise))
        }
        if (err) {
            logError(ELogComponent.CORE, 'Err:')
            logError(ELogComponent.CORE, err.stack || err)
        }
        if (origin) {
            logError(ELogComponent.CORE, `Origin:`)
            logError(ELogComponent.CORE, `${origin}`)
        }

        if (envExitLog && runningEnv.isK8s && kwirthData.inCluster) {
            // The same reason as above: the safe log is WHERE the post-mortem is looked at, and storing
            // the Error raw left a '{}' inside the ConfigMap.
            let entry = {
                timestamp: new Date().toISOString(),
                reason: reason ? describeFailure(reason) : undefined,
                promise,
                err: err ? describeFailure(err) : undefined,
                origin,
            }
            try {
                var secureLogCm:V1ConfigMap = {
                    metadata: {
                        name: 'kwirth-secure-log',
                        namespace: kwirthData.namespace
                    },
                    data: { events: JSON.stringify([]) }
                }
                let events = []
                try {
                    let cfgMap = await runningInstance.clusterInfo.coreApi?.readNamespacedConfigMap({ name: 'kwirth-secure-log', namespace: kwirthData.namespace })
                    if (cfgMap && cfgMap.data && cfgMap.data.events) events = JSON.parse(cfgMap.data.events)
                }
                catch(err:any){
                    if (err.code===404)
                        await runningInstance.clusterInfo.coreApi?.createNamespacedConfigMap({ namespace: kwirthData.namespace, body: secureLogCm })
                    else
                        logError(ELogComponent.CORE, 'Error reading kubernetes secureLog configMap in ' + kwirthData.namespace + '/' + name)
                }
                events.push(entry)
                secureLogCm.data!.events = JSON.stringify(events)
                await runningInstance.clusterInfo.coreApi?.replaceNamespacedConfigMap({ name: 'kwirth-secure-log', namespace: kwirthData.namespace, body:secureLogCm })
            }
            catch (err) {
                /*
                    It used to wait an hour here before letting the process finish, which turned a
                    failed write into an hour of downtime: the Deployment cannot bring the pod back
                    until this one is gone. And the write fails EVERY time on a deployment whose role
                    cannot touch ConfigMaps, which is the whole point of the read-only manifests. The
                    post-mortem is in the pod log either way, which is where 'kubectl logs --previous'
                    looks.
                */
                logError(ELogComponent.CORE, `Could not write the secure exit log to the '${kwirthData.namespace}/kwirth-secure-log' ConfigMap: ${describeFailure(err)}`)
            }
        }

        if (runningEnv.isDesktop) {
            try {
                const kwirthDir = path.join(os.homedir(), '.kwirth')
                if (!fs.existsSync(kwirthDir)) fs.mkdirSync(kwirthDir, { recursive: true })
                const stamp = new Date().toISOString().replace(/[:.]/g, '-')
                const crashPath = path.join(kwirthDir, `crash-${stamp}.log`)
                const mem = process.memoryUsage()
                const error = err instanceof Error ? err : (err ? new Error(String(err)) : undefined)
                const lines = [
                    `=== Kwirth Desktop Crash Report ===`,
                    `Timestamp : ${new Date().toISOString()}`,
                    ``,
                    `--- Error ---`,
                    `Message   : ${error?.message ?? '(none)'}`,
                    `Name      : ${error?.name ?? '(none)'}`,
                    `Stack     :`,
                    error?.stack ?? '(no stack)',
                    ``,
                    reason ? `Reason    : ${JSON.stringify(reason)}` : '',
                    promise ? `Promise   : ${JSON.stringify(promise)}` : '',
                    origin ? `Origin    : ${origin}` : '',
                    ``,
                    `--- Process ---`,
                    `PID       : ${process.pid}`,
                    `Platform  : ${process.platform} ${process.arch}`,
                    `Node      : ${process.version}`,
                    `Electron  : ${(process.versions as any).electron ?? 'n/a'}`,
                    `Uptime    : ${process.uptime().toFixed(1)}s`,
                    ``,
                    `--- Memory (bytes) ---`,
                    `RSS       : ${mem.rss}`,
                    `HeapTotal : ${mem.heapTotal}`,
                    `HeapUsed  : ${mem.heapUsed}`,
                    `External  : ${mem.external}`,
                    ``,
                    `--- Environment ---`,
                    `CONTEXT   : ${process.env.CONTEXT ?? ''}`,
                    `ROOTPATH  : ${process.env.ROOTPATH ?? ''}`,
                    `PORT      : ${process.env.PORT ?? ''}`,
                    `FORCE     : ${process.env.FORCE ?? ''}`,
                    `AUTH      : ${process.env.AUTH ?? ''}`,
                ].filter(l => l !== '')
                fs.writeFileSync(crashPath, lines.join('\n'), 'utf8')
                logError(ELogComponent.CORE, `Crash log written to ${crashPath}`)
            }
            catch (writeErr) {
                console.error('Failed to write desktop crash log:', writeErr)
            }
        }

        if (waitSeconds>0) await new Promise((resolve) => setTimeout(resolve, waitSeconds*1000))
        process.exit(exitCode)
    }

    process.on('SIGTERM', () => handleNodeProcessSignal('SIGTERM'))

    process.on('SIGINT', () => handleNodeProcessSignal('SIGINT'))

    process.on('unhandledRejection', async (reason:any, promise:any) => {
        /*
            An EXTENSION's failure cannot take the core down with it. It used to: any promise without a
            catch ended up here and the process exited, with all its channels and all its users inside.
            The 'trivy' provider caused it —a fire-and-forget with no catch— and subscribing to it with no
            payload from provider-debug was enough.

            It is isolated, a trace is left with its name, and the core carries on. If the rejection
            CANNOT be attributed to an extension the behaviour of always is kept: it may be a core
            failure, which does leave the process in a state not worth trusting.
        */
        const origin = failureOrigin(reason)
        if (origin) {
            logError(ELogComponent.CORE, `❌ UNHANDLED REJECTION in ${origin.kind} '${origin.id}' — isolated, kwirth keeps running`)
            logError(ELogComponent.CORE, describeFailure(reason))
            return
        }
        logError(ELogComponent.CORE, '❌ UNHANDLED REJECTION')
        exitAndLog(undefined, reason, promise, undefined, undefined, 1, 10)
    })

    process.on('uncaughtException', async (err, origin) => {
        /*
            Lo mismo que arriba, y por la misma razón: el fallo de una EXTENSIÓN no se lleva el core por
            delante. Que una excepción sea síncrona y no una promesa rechazada no la hace más grave —era
            pura asimetría: el `trivy` con un fire-and-forget sin catch quedaba aislado, y un `throw` del
            manejador de un canal mataba el proceso con todos los demás canales dentro (2026-10-14: un
            `ReferenceError` en el back de un plugin, desde el manejador de un WebSocket).

            La atribución es igual de conservadora: si no se puede señalar a una extensión, se trata como
            fallo del core y el proceso muere, como siempre. Preferimos un reinicio de más que tragarnos
            un fallo del core creyendo que era de un plugin.
        */
        const culprit = failureOrigin(err)
        if (culprit) {
            logError(ELogComponent.CORE, `❌ UNCAUGHT EXCEPTION in ${culprit.kind} '${culprit.id}' — isolated, kwirth keeps running`)
            logError(ELogComponent.CORE, describeFailure(err))
            return
        }
        logError(ELogComponent.CORE, '🚨 UNCAUGHT EXCEPTION')
        exitAndLog(undefined, undefined, undefined, err, origin, 1, 10)
    })

    process.on('exit', async () => {
        logWarning(ELogComponent.CORE, '🚨 EXITING on Node exit')
        exitAndLog(undefined, undefined, undefined, undefined, undefined, 1, 10)
    })
}

/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
/////////////////////////////////////////////////////////////// START ///////////////////////////////////////////////////////////////
/////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
setLogConfig(envAnsiLog)
logInfo(ELogComponent.CORE, `Kwirth version is ${VERSION}`)
if (process.env.PRO_VERSION) logInfo(ELogComponent.CORE, `Kwirth Pro build: ${process.env.PRO_VERSION}`)
if (process.env.BUILD_TIME) logInfo(ELogComponent.CORE, `Build time: ${process.env.BUILD_TIME}`)
logInfo(ELogComponent.CORE, `Kwirth started at ${new Date().toISOString()}`)
logInfo(ELogComponent.CORE, 'Kwirth running environment:')
logInfo(ELogComponent.CORE, runningEnv)
logInfo(ELogComponent.CORE, `Kwirth Auth: ${envAuth}`)
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

/*
    The AI SDK's warnings (an unsupported setting, a parameter the provider ignores…) go to Kwirth's
    log, not to the console: on the console they are outside the log level, the colouring and the
    buffer the settings govern, so whoever reads the logs where the rest of them are never sees them.
    Anything that reaches a model — the core itself, a plugin like llm-router — logs through here.
*/
;(globalThis as { AI_SDK_LOG_WARNINGS?: unknown }).AI_SDK_LOG_WARNINGS = (options: { warnings: { message?: string, type?: string, feature?: string, details?: string }[], provider?: string, model?: string }) => {
    for (const warning of options.warnings ?? []) {
        /* An 'unsupported' warning says WHICH setting in `feature` and why in `details`: without them the log read just
           "unsupported", and nobody could tell what had been dropped (a temperature on a reasoning model, say). */
        const what = warning.message ?? [warning.type, warning.feature].filter(Boolean).join(' ') + (warning.details ? `: ${warning.details}` : '')
        logWarning(ELogComponent.CORE, `AI SDK (${options.provider ?? '?'}/${options.model ?? '?'}): ${what || JSON.stringify(warning)}`)
    }
}

showLogo()
startNodeTasks()

getExecutionEnvironment().then( async (exenv:EExecutionEnvironment|undefined) => {
    if (envContext)
        logInfo(ELogComponent.CORE, `Kubernetes context: '${envContext}' (default kubeconfig context)`)
    else
        logInfo(ELogComponent.CORE, `No CONTEXT specified via env var`)

    if (!exenv) {
        logError(ELogComponent.CORE, 'Unsupported execution environment. Exiting...')
        process.exit(1)
    }

    /*
        From here on nobody asks the environment again: the capabilities are asked. And the reason for
        each one is printed, because whoever deploys this somewhere they cannot look into has only the log
        to understand what Kwirth believes it has at hand.
    */
    capabilities = await resolveEnvironmentCapabilities(exenv, envContext)
    logInfo(ELogComponent.CORE, `Execution environment capabilities — ${capabilities.reasons.join(' · ')}`)

    /*
        The 'events' and 'metrics' providers used to be unregistered here without a Kubernetes API (instantiated,
        'events' retried a dozen resources every 80 seconds with 'No currently active cluster' and buried a normal
        startup in errors). Both are installable extensions now, and each notices on its own that there is no
        cluster behind Kwirth and stays idle.
    */

    let kwirthData:KwirthData
    switch (exenv) {
        case EExecutionEnvironment.DESKTOP:
            kwirthData = {
                namespace: 'default',
                deployment: '',
                isDesktop: true,
                inCluster: false,
                version: VERSION,
                lastVersion: VERSION,
                clusterName: 'inDesktop',
                clusterType: resolveClusterType(capabilities),
                executionEnvironment: exenv,
                metricsInterval: 15,
                channels: []
            }
            break
        case EExecutionEnvironment.DOCKER:
            kwirthData = {
                namespace: '',
                deployment: '',
                isDesktop: false,
                inCluster: false,
                version: VERSION,
                lastVersion: VERSION,
                clusterName: 'inDocker',
                clusterType: resolveClusterType(capabilities),
                executionEnvironment: exenv,
                metricsInterval:15,
                channels: []
            }
            break
        case EExecutionEnvironment.ECS:
            kwirthData = {
                namespace: '',
                deployment: '',
                isDesktop: false,
                inCluster: false,
                version: VERSION,
                lastVersion: VERSION,
                clusterName: process.env.KWIRTH_CLUSTER_NAME || 'inEcs',
                clusterType: resolveClusterType(capabilities),
                executionEnvironment: exenv,
                metricsInterval:15,
                channels: []
            }
            break
        // Same shape as ECS: a container with no deployment of its own to manage.
        case EExecutionEnvironment.CLOUD_RUN:
        case EExecutionEnvironment.ACI:
        case EExecutionEnvironment.CONTAINER:
            kwirthData = {
                namespace: '',
                deployment: '',
                isDesktop: false,
                inCluster: false,
                version: VERSION,
                lastVersion: VERSION,
                clusterName: process.env.KWIRTH_CLUSTER_NAME || (exenv === EExecutionEnvironment.CLOUD_RUN ? 'inCloudRun' : exenv === EExecutionEnvironment.ACI ? 'inAci' : 'inContainer'),
                clusterType: resolveClusterType(capabilities),
                executionEnvironment: exenv,
                metricsInterval:15,
                channels: []
            }
            break
        case EExecutionEnvironment.KUBERNETES:
            let kd = await getKubernetesKwirthData(envContext)
            if (kd) {
                kwirthData = kd
            }
            else {
                logError(ELogComponent.CORE, 'Cannot get KwirthData. Exiting')
                process.exit(1)
            }
            break
    }

    // Webhook receiver (the 'webhook' extension type): the RAW body (for verifying the provider's
    // signature) mounted BEFORE the global bodyParser.json, so the body does not arrive already parsed.
    // Route: {envRootPath}/webhook/<provider>/<token>. No accessKey (webhook.verify authenticates it itself).
    const webhookRouter = express.Router()
    webhookRouter.all('/:provider/:token', (req: Request, res: Response) => {
        handleInbound(webhookManager, req.params.provider, req.params.token, req.body as Buffer, req.headers)
            .then(r => res.status(r.status).json(r.body ?? { ok: r.status === 200 }))
            .catch(err => { logError(ELogComponent.CORE, `Webhook receiver error: ${err}`); res.status(500).json({ ok: false }) })
    })
    app.use(`${envRootPath}/webhook`, express.raw({ type: '*/*', limit: '1mb' }), webhookRouter)
    // Listed as its pattern: '/webhook/:provider/:token' — the token never travels with the route list.
    recordRoute(`${envRootPath}/webhook`, ERouteOwnerKind.WEBHOOK, 'receiver', webhookRouter)

    // Routers (plans/router-extension): ONE dispatcher for all of them, before the body parser — a router gets the
    // request untouched — and with CORS, as the rest of the API (the dev front runs on another port).
    app.use(`${envRootPath}/${ROUTER_PATH_SEGMENT}`, cors(), (req: Request, res: Response) => { void dispatchRouterHttp(req, res) })
    recordRoute(`${envRootPath}/${ROUTER_PATH_SEGMENT}/:id`, ERouteOwnerKind.ROUTER, 'dispatcher', undefined, ['*'])

    /*
        An INGEST provider needs the bytes exactly as they arrived: ndjson and msgpack are not JSON, and
        verifying a signature demands the exact body. The global bodyParser would eat them, so the ones
        that ask for it ('rawBody' in IProvider) go in front with their own parser.

        It is the same pattern the webhook receiver already uses a few lines above; what was missing was
        for the public providers to be able to ask for it too, instead of receiving the body pre-chewed.
    */
    app.use((req: Request, res: Response, next) => {
        const casa = (ruta: string): boolean =>
            req.path === ruta || req.path.startsWith(`${ruta}/`) ||
            req.path === `${envRootPath}${ruta}` || req.path.startsWith(`${envRootPath}${ruta}/`)
        if (!rawBodyProviderPaths.some(casa)) return next()
        express.raw({ type: () => true, limit: envBodyLimit })(req, res, next)
    })

    /*
        body-parser's default limit is 100 kB, and that falls short as soon as an extension RECEIVES
        something instead of returning it: a log collector batches several records per request and goes
        past 100 kB without effort. The symptom is misleading, because the 413 is returned by the core
        with an HTML error page before the extension gets to see it, and it looks like the extension's fault.
    */
    app.use(bodyParser.json({ limit: envBodyLimit }))
    app.use(cors())
    app.use(fileUpload())

    /*
        Until the core says KWI1500I, whoever opens the front gets a "starting" page instead of the SPA.

        The HTTP server listens long before Kwirth is ready (the launch of the environment comes after),
        so the SPA used to load and then fail against an API answering 503 'No active instance': a broken
        screen with no hint that it only had to wait. Only the PAGE is held back —the document requests
        under the root and /front—; APIs, /healthz and the static assets behave as always. The page reloads
        itself, so it turns into the SPA on its own once Kwirth is up.
    */
    app.use((req: Request, res: Response, next) => {
        if (kwirthReady || !envFront || req.method !== 'GET') return next()
        const front = `${envRootPath}/front`
        const isPage = req.path === '/' || req.path === envRootPath || req.path === `${envRootPath}/` ||
            req.path === front || req.path === `${front}/` || req.path === `${front}/index.html`
        if (!isPage) return next()
        res.status(503).set('Retry-After', '3').set('Cache-Control', 'no-store').type('html').send(STARTING_PAGE)
    })

    // serve front
    if (envFront) {
        logInfo(ELogComponent.CORE, 'Front serving is enabled')
        logInfo(ELogComponent.CORE, `SPA is available at: ${envRootPath}/front`)
        app.get(`${envRootPath}`, (req, res) => res.redirect(`${envRootPath}/front`))
        recordRoute(`${envRootPath || '/'}`, ERouteOwnerKind.FRONT, 'redirect', undefined, ['GET'])
    }
    else {
        logInfo(ELogComponent.CORE, 'Front serving not enabled, SPA will not be available')
    }
    app.use(`${envRootPath}`, (req, res, next) => {
        if (req.path.startsWith(`${envRootPath}/front`) || req.path === '/') return next()
        if (runningEnv.isDesktop && req.path.startsWith('/core/desktop/')) return next()
        if (req.path.startsWith(`${envRootPath}/core/auth/`)) return next()

        const activeRI = runningInstances.find(r => r.active)
        if (activeRI && activeRI.router)
            return activeRI.router(req, res, next)
        else
            return res.status(503).send('No active instance available')
    })
    const authApi = new AuthApi(
        () => idpManager,
        () => {
            const activeRI = runningInstances.find(r => r.active)
            if (!activeRI || !activeRI.apiKeyApi) return undefined
            return {
                secrets: activeRI.secrets, configMaps: activeRI.configMaps, apiKeyApi: activeRI.apiKeyApi,
                /*
                    A new signup request goes to the sender chosen in Kwirth's settings (Notifications),
                    if any. SenderManager.send() SWALLOWS failures — it logs and returns undefined, the
                    same as a delivery — so the outcome is said here, like the previous container log's.
                */
                notifySignup: async (request: ISignupRequest, idpLabel: string) => {
                    const target = signupSenderOf(await SettingsApi.read(activeRI.configMaps))
                    if (!target) return
                    if (!senderManager) {
                        logError(ELogComponent.AUTH, `Signup request NOT notified: sender '${target.senderId}::${target.configName}' is configured but the sender manager is not available`)
                        return
                    }
                    await senderManager.send(target.senderId, target.configName, buildSignupMessage(request, idpLabel))
                    logInfo(ELogComponent.AUTH, `Signup request from ${request.id} notified to '${target.senderId}::${target.configName}'`)
                }
            }
        },
        envRootPath,
        envAuth
    )
    app.use(`${envRootPath}/core/auth`, authApi.router)
    recordRoute(`${envRootPath}/core/auth`, ERouteOwnerKind.CORE, 'auth', authApi.router)

    if (envFront) {
        if (!fs.existsSync('./front/index.html')) logError(ELogComponent.CORE, `'index.html' file has not been found on 'front' folder`)
        app.use(`${envRootPath}/front/`, express.static('./front'))
        recordRoute(`${envRootPath}/front`, ERouteOwnerKind.FRONT, 'spa', undefined, ['GET'])
    }

    /*
        '/healthz' stops being a Kubernetes-only matter. Any orchestrator wants to ask whether this is
        alive, and an AWS balancer that gets no answer does not mark the task as healthy and recycles it
        in a loop without saying why. It costs nothing and it gives nothing away.
    */
    logInfo(ELogComponent.CORE, 'Configuring healthz endpoint')
    app.get(`/healthz`, (_req:Request,res:Response) => { res.status(200).send() })
    recordRoute('/healthz', ERouteOwnerKind.CORE, 'healthz', undefined, ['GET'])

    app.get(`${envRootPath}/core/license`, (_req:Request, res:Response) => { res.json(licenseManager.getPublicInfo() ?? {}) })
    recordRoute(`${envRootPath}/core/license`, ERouteOwnerKind.CORE, 'license', undefined, ['GET'])

    //const fs = require('fs')
    fs.readdir('.', (err:any, folderFiles:any) => {
        if (err) {
            logError(ELogComponent.CORE, 'Error reading folder data:')
            logError(ELogComponent.CORE, err)
            return
        }
        logInfo(ELogComponent.CORE, 'File list at project root when launching environment: ' + folderFiles.join(', '))
    })

    createHttpServers(kwirthData, app, runningInstances, processClientMessage)

    switch (exenv) {
        case EExecutionEnvironment.DESKTOP:
            await launchDesktop(kwirthData, app)
            break
        case EExecutionEnvironment.DOCKER:
        case EExecutionEnvironment.ECS:
        case EExecutionEnvironment.CLOUD_RUN:
        case EExecutionEnvironment.ACI:
        case EExecutionEnvironment.CONTAINER:
            // They all follow the same path as a standalone container: what differs between them are the
            // capabilities, and those arrive already resolved before reaching here.
            await launchDocker(envContext, kwirthData, app)
            break
        case EExecutionEnvironment.KUBERNETES:
            await launchKubernetes(envContext, kwirthData, app)
            break
    }
    kwirthReady = true
    logInfo(ELogComponent.CORE, `KWI1500I Control is being given to Kwirth`)
 })
.catch( (err) => {
    console.error (err)
    console.error ('Cannot determine execution environment')
    process.exit()
})
