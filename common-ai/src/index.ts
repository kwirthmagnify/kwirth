import type { IConfigFieldDef } from '@kwirthmagnify/kwirth-common'

export const STORAGE_KEY_PROVIDERS = 'kwirth-ai-providers'
export const STORAGE_KEY_LLMS = 'kwirth-ai-llms'
export const PROVIDERS_AVAILABLE = ['google', 'openai', 'openrouter', 'mistral', 'groq', 'deepseek', 'anthropic', 'openai-compat']

export interface ILlmModel {
    id: string
    name: string
    description: string
    type: 'text' | 'image' | 'video' | 'other'
}

/* What a usage limit is counted in. */
export enum EUsageUnit {
    TOKENS_IN = 'tokensIn',
    TOKENS_OUT = 'tokensOut',
    CALLS = 'calls',
    /* Money, from the per-million prices the admin already sets on each LLM. */
    COST = 'cost'
}

/* The window a limit is measured over. Both can be set at once, each with its own ceiling. */
export enum EUsagePeriod {
    DAY = 'day',
    MONTH = 'month'
}

/*
    The ceilings of ONE unit. 'enabled' is apart from the numbers on purpose: turning a limit off is not
    the same as deleting it, and an admin who stops limiting for a week should not have to remember what
    the number was. A window left undefined is simply not limited.
*/
export interface IUsageWindows {
    enabled: boolean
    daily?: number
    monthly?: number
}

/*
    What is configured on one subject — an LLM key or a channel. One entry per unit, and the rule between
    them is a single one: the call goes out only if NO active ceiling is exceeded. Whichever is passed
    first, of whatever unit, cuts.
*/
export interface IUsageLimits {
    tokensIn?: IUsageWindows
    tokensOut?: IUsageWindows
    calls?: IUsageWindows
    cost?: IUsageWindows
}

/*
    The four counters, always travelling together: writing one costs the same as writing four, and the
    front end needs to render them next to the ceilings they are measured against.
*/
export interface IUsageAmounts {
    tokensIn: number
    tokensOut: number
    calls: number
    cost: number
}

/* What one subject has spent in each of the two windows. */
export interface IUsageTotals {
    daily: IUsageAmounts
    monthly: IUsageAmounts
}

export interface ILlmProvider {
    name: string        // user-defined identifier (e.g. 'huawei-maas', 'my-openai'); referenced by ILlm.provider
    type: string        // SDK adapter type — must be one of PROVIDERS_AVAILABLE (defaults to name for legacy entries)
    key: string
    models: ILlmModel[]
    endpoint?: string   // used by 'openai-compat' providers (base URL of the OpenAI-compatible API)
    /*
        Limits on THIS provider's key. They cover every LLM that borrows it (useProviderKey), because the
        key is what the provider bills: two LLM entries on the same key share one budget.

        🔴 Since the prices moved here they are a DEFAULT, not a ceiling: a model that sets its own
        limits uses those instead. See `effectiveLimits` in back.ts.
    */
    limits?: IUsageLimits
    /*
        Default prices for this provider's models, in currency per million tokens.

        They are a FALLBACK, not the price: within one provider —and on one key— each model costs a
        different amount, so what a model declares always wins. Here goes what is true for the provider
        as a whole, so that adding a model does not mean looking its price up again.

        Left empty, a model with no price of its own counts as 0: a cost ceiling cannot be enforced on
        a price nobody has stated.
    */
    inputCostPerMillion?: number
    outputCostPerMillion?: number
}

export interface ILlm {
    id: string
    provider: string
    model: string
    /*
        UNDEFINED (0.5.91) means "do not send one: the model's own". A reasoning model (GPT-5, o-series…) does not take a
        temperature, and with a number always there every call to one was logged as an unsupported setting. Like the
        prices: empty is "not stated", and 0 is a stated value.
    */
    temperature?: number
    useProviderKey: boolean
    key: string
    /*
        This model's prices, per million tokens. UNDEFINED means "the provider's", which is why they are
        optional and not zero: 0 is a stated price —free— and the two cannot be told apart otherwise.
    */
    inputCostPerMillion?: number
    outputCostPerMillion?: number
    /*
        Limits for THIS model. Editable always, borrowed key or not: a cheap model and an expensive one
        on the same key are not the same budget, which is what asking for one ceiling per key could not
        express. Empty here means the provider's limits apply.

        ⚠️ Spending is counted PER KEY (EUsageScope.LLM_KEY), so on a borrowed key a ceiling set here is
        measured against what every model sharing that key has spent. The dialog says so.
    */
    limits?: IUsageLimits
    data?: unknown
}

/*
    What the Test button of the AI models dialog shows: one short call to the model, as it is typed in the
    form (saved or not). It goes through the counted generateText, so it is spent like any other call.
*/
export interface ILlmTestResult {
    ok: boolean
    // how long the call took
    ms: number
    // what the model answered (ok)
    text?: string
    // what the provider said (not ok)
    error?: string
    inputTokens?: number
    outputTokens?: number
}

export const STORAGE_KEY_AGENTS = 'kwirth-ai-agents'

// An AI agent (bot) is config, not code: a row over the existing engine (buildModel + tools + runAgent).
// Reusable by Agora, pinocchio and defender.
export interface IAgent {
    id: string
    name: string
    description: string
    cluster: string
    llm: string
    system: string
    tools: string[]
    autoTools: boolean
    steps: number
    readOnly: boolean
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────
// AI toolset contract (plan: plans/ai-tools/PLAN.md, S1)
//
// The unit is the TOOLSET, not the tool: no tool is reachable outside one. To manage a single tool you
// package a toolset holding just that tool, and so the notion of a 'loose tool' does not exist in the
// model, in the configuration, or in the UI.
//
// What lives here is ISOMORPHIC: what it takes to DECIDE about a tool (show it, group it, authorize it,
// configure it). What it takes to RUN it — inputSchema and execute — lives in back.ts, because the front
// end neither needs it nor should load it.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a tool does to the world. */
export enum EToolEffect {
    READ = 'read',
    WRITE = 'write'
}

// What a tool EXPOSES, which is not the same as what it does to the world. The case that forces the split
// is get_secret: it reads Kubernetes Secrets, so it is READ and it is the most dangerous thing in the
// catalogue. With a single dimension there is no way to deny it without also denying 'list namespaces'.
export enum EToolSensitivity {
    PUBLIC = 'public',          // inventory, shapes, names
    INTERNAL = 'internal',      // configuration, events, logs
    SECRET = 'secret'           // credentials and sensitive material
}

// What a toolset needs from the host in order to work. The host provisions ONLY what was declared, which
// is what avoids today's catch-all (seven fields everyone receives just in case, with 'sourceRepos'
// existing for one single tool out of the 43).
export enum ECapability {
    K8S = 'k8s',                // cluster access
    METRICS = 'metrics',        // metrics, current and historical
    EVENTS = 'events',          // cluster event buffer
    REPOS = 'repos',            // source repository credentials
    PROVIDERS = 'providers',    // handles of the providers the toolset names in `providers` (reads and operations)
    EXEC = 'exec'               // 🔴 run a command inside a pod's container (plans/toolset-exec): the most powerful one
}

/** Separator of a qualified reference to a tool: '<toolset>/<tool>'. */
export const TOOL_REF_SEPARATOR = '/'

// ⚠️ A tool is ALWAYS referenced qualified by its toolset ('k8s-inventory/list_namespaces'), never by its
// bare name. This is what gets persisted in agent and ceiling configuration, so it cannot turn ambiguous
// the day two third-party toolsets both bring a 'get_pod_logs'.
export const toolRef = (toolsetId: string, toolName: string): string =>
    `${toolsetId}${TOOL_REF_SEPARATOR}${toolName}`

export const parseToolRef = (ref: string): { toolsetId: string, toolName: string } | undefined => {
    const i = ref.indexOf(TOOL_REF_SEPARATOR)
    if (i <= 0 || i === ref.length - 1) return undefined
    return { toolsetId: ref.slice(0, i), toolName: ref.slice(i + 1) }
}

/*
    0.5.98 · where a Kubernetes kind lives (validated 2026-12-12): in a namespace (Deployment, ConfigMap…) or in the
    cluster (Namespace, Node…). A fact of the kind, declared by the toolset that knows it: a bot that knows it does not
    ask for the namespace of a Namespace.
*/
export enum EK8sScope {
    NAMESPACED = 'namespaced',
    CLUSTER = 'cluster'
}

/** 0.5.98 · a Kubernetes kind a tool reads or writes (which of the two: the tool's `effect`). */
export interface IToolKind {
    kind: string        // as Kubernetes names it: Deployment, ReplicaSet, Namespace…
    scope: EK8sScope
}

/** 0.5.98 · a tool's `kinds`, short: `kinds: namespacedKinds('Deployment', 'Service')`. */
export const namespacedKinds = (...kinds: string[]): IToolKind[] => kinds.map(kind => ({ kind, scope: EK8sScope.NAMESPACED }))
export const clusterKinds = (...kinds: string[]): IToolKind[] => kinds.map(kind => ({ kind, scope: EK8sScope.CLUSTER }))

/** A tool, without what it takes to run it. This is what travels to the front end. */
export interface IAiToolInfo {
    name: string
    description: string
    effect: EToolEffect
    sensitivity: EToolSensitivity
    /*
        0.5.98 · the Kubernetes kinds it reads or writes (validated 2026-12-12). A bot told the kinds its tools handle
        says it cannot handle the rest, instead of deducing them («dime los replicasets»: deduced from the pod names,
        4 missing and one misspelled). Absent = the tool is not about Kubernetes objects (source code, a certificate).
    */
    kinds?: IToolKind[]
    /*
        0.5.99 · the kinds it DELETES (validated 2026-12-12), a part of its `kinds`. A bot that only knows which tools
        write cannot say «no tool deletes Namespaces» before planning: it planned nothing and said a generic sentence.
        Absent = it deletes nothing, or it is a tool of a toolset older than 0.5.99 (then nothing is known of it).
    */
    deletes?: IToolKind[]
    /*
        0.5.99 · run by the code of a bot, never offered to a model (validated 2026-12-12): buildAgentTools leaves it
        out, buildCodeTools serves only these. A generic read (read_objects) misleads a model that has to choose its
        kind, namespace and name; the code calls it with the object it already resolved.
    */
    codeOnly?: boolean
}

/** 0.5.99 · an object of the cluster a read tool is about: the code reads it whole and adds it to the tool's result. */
export interface IToolObjectRef {
    kind: string          // as the tool's kinds declare it: 'Pod', 'Node', 'Namespace'…
    namespace?: string    // undefined for an object of the cluster (Node, Namespace)
    name: string
}

/** 0.6.0 · What a write does to one object (validated 2026-12-14). */
export enum EToolEffectAction {
    CREATE = 'create',
    CHANGE = 'change',
    DELETE = 'delete'
}

/** 0.6.0 · One field of an object before and after a write. No `before`: the field did not exist. No `after`: it goes. */
export interface IToolFieldChange {
    path: string          // as in the object: 'spec.ports[name=https]', 'spec.replicas', 'spec.rules[host=shop.x].http.paths[path=/api]'
    before?: unknown
    after?: unknown
}

/*
    0.6.0 · What a write would do to one object, computed by the tool against the object as it is now, without
    writing (validated 2026-12-14). A product judges the EFFECT, not the tool: a port that goes, a path removed,
    replicas to 0 are changes like any other, and each one is either asked for or not.
    0.7.0 (validated 2026-12-14): what else it reaches comes in two lists, because they are judged apart. What the
    object holds or owns goes or is redone WITH it: asking to delete a namespace is asking to delete what it holds.
    What is OUTSIDE it and stops working because of it is a change of its own, which the person may not have asked for.
*/
export interface IToolEffect {
    object: IToolObjectRef            // the object it creates, changes or deletes
    action: EToolEffectAction
    changes: IToolFieldChange[]       // CHANGE: each field that changes, removals included; CREATE: each field as `after`; DELETE: []
    takesAlong: IToolObjectRef[]      // what it holds or owns, and goes or is redone WITH it: a namespace's objects,
                                      // a Deployment's pods, a CronJob's Jobs, the Jobs' pods, the pods a drain evicts
    breaks: IToolObjectRef[]          // what is OUTSIDE it and stops working or changes behaviour because of it: the
                                      // Ingress that points at a deleted Service, the workloads that use a removed
                                      // Secret/ConfigMap key, the PVC of a deleted PV, the Services left with no pods
}

/** 0.5.99 · an object read whole by the code (read_objects). */
export interface IToolObjectRead {
    ref: IToolObjectRef
    object?: unknown                        // the manifest, without metadata.managedFields and the last-applied-configuration annotation
    valuesOmitted?: Record<string, number>  // ConfigMap / Secret: data and binaryData removed; each key → its size in bytes
    error?: string                          // not found, forbidden…: as the cluster said it
}

/** 0.5.99 · what read_objects returns. */
export interface IToolObjectsRead {
    objects: IToolObjectRead[]
}

/** A toolset, without what it takes to run its tools. This is what travels to the front end. */
export interface IAiToolsetInfo {
    id: string
    version: string
    displayName: string
    description: string
    requires: ECapability[]
    /** With ECapability.PROVIDERS: the ids of the providers it needs (e.g. ['aws']). The host lends ONLY these. */
    providers?: string[]
    /*
        The toolset's SETTINGS, as the admin fills them in (plans/extension-config, R7): one configuration per
        installed toolset, global to the installation. Absent or empty = the toolset has no settings. What
        is saved reaches every tool as `host.config`.
    */
    configSchema?: IConfigFieldDef[]
    tools: IAiToolInfo[]
}

/** A toolset's settings: what its `configSchema` describes, the defaults applied. Like `TRouterConfig`. */
export type TAiToolsetConfig = Record<string, unknown>

/*
    What the admin grants a plugin inside ONE toolset (plan: plans/ai-tool-grants/PLAN.md, T1).

    Two ways of granting, chosen by the admin per plugin:
    - `allTools: true`: every tool of the toolset, INCLUDING the ones a future version brings. `tools` is
      ignored (but kept, so switching it off gives back the previous selection).
    - `allTools: false`: only the tools listed. A new version's tools do not enter by themselves.
      `tools: []` = nothing granted.
*/
export interface IToolsetGrant {
    pluginId: string
    allTools: boolean
    tools: string[]     // short tool names
}

// A plugin's ceiling, in two layers: the toolsets it may use, minus the tools turned off inside them.
// The plugin stores it along with the rest of ITS configuration; the core only provides the editor.
export interface IToolsetConfig {
    activeToolsets: string[]    // toolset ids
    disabledTools: string[]     // qualified references '<toolset>/<tool>'
}
