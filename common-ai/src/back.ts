import { ILlm, ILlmModel, ILlmProvider, ILlmTestResult, ECapability, EToolEffect, EToolSensitivity, EUsagePeriod, EUsageUnit, IAiToolInfo, IAiToolsetInfo, IToolKind, IToolEffect, IToolObjectRef, IToolsetConfig, IToolsetGrant, IUsageAmounts, IUsageLimits, IUsageWindows, TAiToolsetConfig, parseToolRef, toolRef } from './index'
// TYPES ONLY: the compiler erases them, so common-ai does not drag the Kubernetes client (~6.6 MB) into
// any bundle. That is why @kubernetes/client-node is an optional peer and not a dependency.
import type { AppsV1Api, CoreV1Api, CustomObjectsApi, Exec, NetworkingV1Api, V1Status } from '@kubernetes/client-node'
import { Readable, Writable } from 'stream'
// TYPES ONLY as well: the provider handle a toolset with ECapability.PROVIDERS receives. Erased on compile, so no
// runtime dependency on common-back; the toolsets that use it depend on common-back themselves.
import type { IProviderHandle } from '@kwirthmagnify/kwirth-common-back'

interface ILogChannel {
    logInfo?: (msg: string) => void
    logWarning?: (msg: string) => void
    logError?: (msg: string) => void
}
// Aliased on purpose: the generateText this module EXPORTS is the wrapped one, and nothing below should
// be able to reach the raw SDK call by accident — that is exactly how a call would escape the counters.
// streamText is aliased for the same reason: what leaves here is the counted one.
import { LanguageModel, tool, Tool, ToolSet, generateText as sdkGenerateText, streamText as sdkStreamText, Output } from 'ai'
import { z } from 'zod'
import { AsyncLocalStorage } from 'async_hooks'
import { createHash } from 'crypto'

import { createOpenAI } from '@ai-sdk/openai'
import { createGroq } from '@ai-sdk/groq'
import { createMistral } from '@ai-sdk/mistral'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createDeepSeek } from '@ai-sdk/deepseek'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { createAnthropic } from '@ai-sdk/anthropic'

export const buildModel = (llm: ILlm, providers: ILlmProvider[]): LanguageModel | null => {
    const prov = providers.find(p => p.name === llm.provider)
    const key = llm.useProviderKey ? prov?.key : llm.key
    if (!key) {
        console.log('Could not find a key')
        return null
    }
    // Whatever the switch returns is annotated with what it was built from, so generateText knows which
    // budget to count it against. Wrapping here and not at each 'return' keeps the two in step.
    return rememberOrigin(buildSdkModel(llm, prov, key), llm, prov, key)
}

const buildSdkModel = (llm: ILlm, prov: ILlmProvider | undefined, key: string): LanguageModel | null => {
    const type = prov?.type ?? prov?.name ?? llm.provider
    switch (type) {
        case 'openai': return createOpenAI({ apiKey: key })(llm.model)
        case 'groq': return createGroq({ apiKey: key })(llm.model)
        case 'mistral': return createMistral({ apiKey: key })(llm.model)
        case 'google': return createGoogleGenerativeAI({ apiKey: key })(llm.model)
        case 'deepseek': return createDeepSeek({ apiKey: key })(llm.model)
        case 'openrouter': return createOpenRouter({ apiKey: key })(llm.model)
        case 'anthropic': return createAnthropic({ apiKey: key })(llm.model)
        case 'openai-compat': {
            // baseURL must end in /v1 (the SDK appends the path). And we use .chat() → Chat Completions API
            // (/v1/chat/completions): OpenAI-compatible endpoints (Huawei MaaS and the like) do NOT expose the
            // Responses API (/v1/responses) → otherwise, 404 APIG.0101.
            const b = (prov?.endpoint ?? '').replace(/\/+$/, '')
            return createOpenAI({ apiKey: key, baseURL: b.endsWith('/v1') ? b : `${b}/v1` }).chat(llm.model)
        }
        default:
            console.log('Invalid provider type', type)
            return null
    }
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Usage control (plan: plans/ai-usage-control/PLAN.md, S1)
//
// Every LLM call in Kwirth goes through the generateText below. Not by convention: the plugins map
// '@kwirthmagnify/kwirth-common-ai' to global.__kwirth_back__ in their build, so what they execute is the
// CORE's copy of this module. Counting here counts everything, and nothing in a plugin has to change.
//
// What this file does NOT do is store anything: the counters need SQL, and dragging that into common-ai
// would put a database client inside the contract every extension imports. The core implements
// IUsageService and registers it; without one, nothing is counted and nothing is cut.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────

/* Which of the two axes a limit belongs to. */
export enum EUsageScope {
    LLM_KEY = 'llmkey',
    CHANNEL = 'channel'
}

/*
    IUsageAmounts lives in the isomorphic contract, because the front end renders what was spent next to
    the ceiling it is measured against. Re-exported so whoever imports it from here keeps working.
*/
export type { IUsageAmounts, IUsageTotals } from './index'

/* Which ceiling was passed, so the message can say it instead of 'the model failed'. */
export interface IUsageLimitExceeded {
    scope: EUsageScope
    unit: EUsageUnit
    period: EUsagePeriod
    limit: number
    current: number
}

/*
    What the CORE implements and this module consumes. Injected rather than imported so that common-ai
    keeps no dependency on SQL, and so its own harness can run without a core behind it.
*/
export interface IUsageService {
    read(scope: EUsageScope, subject: string): Promise<{ daily: IUsageAmounts, monthly: IUsageAmounts }>
    add(scope: EUsageScope, subject: string, amounts: IUsageAmounts): Promise<void>
    /* false when the counters live in memory: they are lost on restart, and the UI has to say so. */
    readonly durable: boolean
    /* Called when a ceiling cuts a call, so the core logs the warning and whoever watches finds out. */
    onCut?(detail: IUsageLimitExceeded): void
}

/*
    Thrown instead of calling the model. A subclass and not a plain Error because a channel has to be able
    to tell 'you have no quota left' from 'the model answered badly', and a string message cannot be
    inspected without parsing it.
*/
export class UsageLimitError extends Error {
    readonly detail: IUsageLimitExceeded
    constructor(detail: IUsageLimitExceeded) {
        super(`AI usage limit reached: ${detail.unit} ${detail.period} on ${detail.scope} (${detail.current} of ${detail.limit})`)
        this.name = 'UsageLimitError'
        this.detail = detail
    }
}

let usageService: IUsageService | undefined

/*  Accounting that degrades has to SAY SO, and loudly: while the counters are unreachable the ceilings are
    not being enforced, and that is the kind of thing nobody notices until the bill arrives.

    🔴 It goes through the CORE's logger when there is one. These lines used to be plain `console.warn`,
    and that is how they came out: bare, with no timestamp, no component and no level, in the middle of a
    log where every other line has them. A line you cannot filter by component, cannot silence and cannot
    place in time is a line nobody reads — and these are precisely the ones saying that the limits are not
    being enforced right now. Seen in the dev log on 2026-10-18.

    `console.warn` stays as the fallback, which is the point of injecting it: this module must not depend
    on anyone's logger to be able to report that it is flying blind. Before the core registers one — or in
    a test, or in a tool that only pulls in this package — the message still comes out. */
type TAiLogger = (msg: string) => void
let aiLogger: TAiLogger | undefined

const logUsage = (msg: string): void => {
    const line = `[kwirth-common-ai] ${msg}`
    if (aiLogger) aiLogger(line)
    else console.warn(line)
}

/*  The core registers its logger at startup, next to the usage service. Passing `undefined` goes back to
    `console.warn` — useful when shutting down, so a late message is not handed to a logger that is gone. */
export const setAiLogger = (logger: TAiLogger | undefined): void => { aiLogger = logger }

/* The core calls this at startup. Without it everything below is a no-op and the LLM is reached as ever. */
export const setUsageService = (service: IUsageService | undefined): void => { usageService = service }

export const getUsageService = (): IUsageService | undefined => usageService

/*
    What a model was built from. A WeakMap and not a field on the model because the model belongs to the
    SDK: adding properties to someone else's object is how you find out, two versions later, that they
    started using that name. Weak so a model that goes out of scope takes its entry with it.
*/
interface IModelOrigin {
    subject: string
    limits?: IUsageLimits
    inputCostPerMillion: number
    outputCostPerMillion: number
}

const modelOrigin = new WeakMap<object, IModelOrigin>()

/*
    The subject of the llmkey axis is a HASH of the effective key, never the key. Two LLM entries on the
    same key land on the same subject and share one budget, which is what the provider does when it bills
    it. And the counters table ends up holding no secret.
*/
const keyFingerprint = (key: string): string => createHash('sha256').update(key).digest('hex').slice(0, 32)

/*
    The same subject the counters are written under, for whoever needs to READ them back — the core, to
    show an admin what a provider or a model has spent. Exported so that is computed in one place: a
    second implementation of this hash would show consumption that silently belongs to nobody.
*/
export const usageSubjectForKey = (key: string): string => keyFingerprint(key)

/* The four units as they are keyed inside IUsageLimits. Typed off the interface, so adding a fifth unit
   breaks the build here instead of quietly leaving it out of the checks below. */
const UNIT_KEYS: (keyof IUsageLimits)[] = ['tokensIn', 'tokensOut', 'calls', 'cost']

/*
    Does this set of limits say anything at all? An IUsageLimits that exists but has no window with a
    number is the SAME as not having one, and the difference matters because that is exactly what the
    dialog leaves behind when an admin empties the fields: the object survives, emptied.

    Without this check an emptied model would stop inheriting the provider's limits —silently going from
    limited to unlimited— which is the opposite of what clearing a field asks for.
*/
const statesSomething = (limits: IUsageLimits | undefined): boolean =>
    !!limits && UNIT_KEYS.some(k => {
        const w = limits[k]
        return !!w && (w.daily !== undefined || w.monthly !== undefined)
    })

/*
    Which limits govern a model: ITS OWN if it states any, otherwise the provider's. Model first and the
    provider as a default, and the borrowed key no longer decides — a cheap model and an expensive one on
    the same key are not the same budget.

    ⚠️ What it does NOT do is split the counter. Spending is counted per KEY (EUsageScope.LLM_KEY), so on
    a borrowed key the ceiling set here is measured against what EVERY model sharing that key spent. It is
    still worth setting —it is the only way to cut a model short before the shared budget runs out— but it
    is not a per-model budget, and the dialog says so where the admin types it.
*/
export const effectiveLimits = (llm: ILlm, prov: ILlmProvider | undefined): IUsageLimits | undefined =>
    statesSomething(llm.limits) ? llm.limits : prov?.limits

/*
    What a model costs, per million tokens: ITS OWN price if it has one, otherwise the provider's, and 0
    if nobody said. Model first, because within one provider —and on one key— each model costs a different
    amount, which is the whole reason the price could never be a property of the key.

    `??` and not `||` on purpose: 0 is a stated price —a free or self-hosted model— and must NOT fall
    through to the provider's.
*/
const priceOf = (own: number | undefined, fallback: number | undefined): number => own ?? fallback ?? 0

/*
    Records what a model was built from, so generateText can count against it. Called by buildModel; a
    model built any other way simply has no origin and is not counted — never silently miscounted.
*/
const rememberOrigin = (model: LanguageModel | null, llm: ILlm, prov: ILlmProvider | undefined, key: string): LanguageModel | null => {
    if (model && typeof model === 'object') {
        modelOrigin.set(model, {
            subject: keyFingerprint(key),
            limits: effectiveLimits(llm, prov),
            inputCostPerMillion: priceOf(llm.inputCostPerMillion, prov?.inputCostPerMillion),
            outputCostPerMillion: priceOf(llm.outputCostPerMillion, prov?.outputCostPerMillion)
        })
    }
    return model
}

/* The four units, paired with where each one is read from in a counted total. */
const UNITS: { unit: EUsageUnit, of: (a: IUsageAmounts) => number }[] = [
    { unit: EUsageUnit.TOKENS_IN, of: a => a.tokensIn },
    { unit: EUsageUnit.TOKENS_OUT, of: a => a.tokensOut },
    { unit: EUsageUnit.CALLS, of: a => a.calls },
    { unit: EUsageUnit.COST, of: a => a.cost }
]

const windowsOf = (limits: IUsageLimits | undefined, unit: EUsageUnit): IUsageWindows | undefined =>
    limits?.[unit as keyof IUsageLimits]

/*
    The ONE rule: the call goes out only if NO active ceiling is exceeded. Whichever is passed first —
    whatever axis, whatever unit, whatever window — cuts, and what is returned says which, so the error
    can name it instead of talking about 'a limit'.

    'Exceeded' is >=, not >: a ceiling of 100 calls means the hundred-and-first does not happen, so the
    check at 100 already has to cut.
*/
const findExceeded = (scope: EUsageScope, limits: IUsageLimits | undefined, daily: IUsageAmounts, monthly: IUsageAmounts): IUsageLimitExceeded | undefined => {
    if (!limits) return undefined
    for (const { unit, of } of UNITS) {
        const w = windowsOf(limits, unit)
        if (!w?.enabled) continue
        if (w.daily !== undefined && of(daily) >= w.daily)
            return { scope, unit, period: EUsagePeriod.DAY, limit: w.daily, current: of(daily) }
        if (w.monthly !== undefined && of(monthly) >= w.monthly)
            return { scope, unit, period: EUsagePeriod.MONTH, limit: w.monthly, current: of(monthly) }
    }
    return undefined
}

/* What a response cost, in money, with the price of the LLM that was actually used. */
const costOf = (origin: IModelOrigin, tokensIn: number, tokensOut: number): number =>
    (tokensIn / 1_000_000) * origin.inputCostPerMillion + (tokensOut / 1_000_000) * origin.outputCostPerMillion

/*
    The LLM call every channel in Kwirth makes, with the counters around it.

    🔴 The order is not arbitrary. The ceilings are checked BEFORE calling, with what has been spent so
    far; the usage is added AFTER, because the SDK reports it with the answer and not before. So a limit
    on CALLS stops the call that would exceed it, and a limit on TOKENS or COST stops the NEXT one: the
    one that crosses the line has already been paid for. That is the protocol, not a shortcut, and the UI
    says so where the limit is set.

    A model nobody built with buildModel has no origin, so it is not counted. Not counting is a visible
    gap; counting it against someone else's budget would be a lie.

    It takes the call as a parameter rather than making it, which is what lets the accounting half be
    exercised without reaching a real provider — a harness that calls api.openai.com is slow, fails
    offline, and sends something outward on every run. The same seam is what a wrapper around another SDK
    entry point (streamText) would use.
*/
/*
    🔴 The bookkeeping must never be what breaks the feature.

    Both halves of this used to be plain `await`s on a database, sitting in the critical path of every
    AI call. When that database has a bad moment the cost is not a missing counter: it is the whole
    call. Measured on 2026-10-14 — `core-ai-usage: Connection Error: Connection ended unexpectedly` one
    second in, and then **exactly 120 seconds** until the caller's own timeout gave up. The AI never
    got a chance; the two minutes were spent waiting on an accounting read that was never going to
    answer, and the user saw a ticket open with no resolution guidance for no reason at all.

    So: the read is BOUNDED and FAILS OPEN, and the write does not block the answer.

    Failing open is a deliberate trade and it is the uncomfortable one: for the span of a sick usage
    database, the ceilings are not enforced. The alternative is worse — an accounting hiccup leaving
    every channel in Kwirth without AI. It is said loudly in the log so it cannot pass unnoticed, and
    the limits apply again the moment the database answers.
*/
const READ_TIMEOUT_MS = 5000

/*
    The READ half of the counting: checks the ceilings BEFORE the call. Extracted from runWithUsageGuard
    when streamText needed the same check without the same shape — a stream's caller needs the result
    object immediately, so the guard cannot wrap the whole call (see the streamText wrapper below).
    Bounded and fail-open; throws UsageLimitError when a ceiling is passed.
*/
const usageGuardCheck = async (options: { model?: unknown }): Promise<void> => {
    const service = usageService
    const origin = options.model && typeof options.model === 'object' ? modelOrigin.get(options.model) : undefined
    if (!service || !origin) return

    let read: { daily: IUsageAmounts, monthly: IUsageAmounts } | undefined
    const readStarted = Date.now()
    try {
        read = await Promise.race([
            service.read(EUsageScope.LLM_KEY, origin.subject),
            new Promise<undefined>(r => setTimeout(() => r(undefined), READ_TIMEOUT_MS))
        ])
        if (!read) logUsage(`AI usage: the counters did not answer in ${READ_TIMEOUT_MS} ms — the call goes ahead and the LIMITS ARE NOT ENFORCED for it`)
    }
    catch (err) {
        logUsage(`AI usage: the counters could not be read (${err}) — the call goes ahead and the LIMITS ARE NOT ENFORCED for it`)
    }
    /*  🔴 Se mide y se dice cuando pasa de un segundo, porque sin esto no hay forma de saber dónde se fue
        el tiempo. El 2026-10-14 una llamada agotó un tope de 120 s y no se pudo determinar si el culpable
        era el LLM o esta lectura: el `abortSignal` del llamante arranca ANTES de llegar aquí, así que el
        aborto salta dentro del SDK en los dos casos y el mensaje es idéntico. Un tramo sin instrumentar
        obliga a adivinar, y adivinar ya costó una tarde. */
    const readMs = Date.now() - readStarted
    if (readMs > 1000) logUsage(`AI usage: reading the counters took ${readMs} ms before the model was even called`)
    if (read) {
        const exceeded = findExceeded(EUsageScope.LLM_KEY, origin.limits, read.daily, read.monthly)
        if (exceeded) {
            service.onCut?.(exceeded)
            throw new UsageLimitError(exceeded)
        }
    }
}

/*
    The WRITE half: what a call spent, recorded without blocking the answer. Sin `await`: la respuesta
    ya está. Esperar al apunte solo añade el tiempo de la base a lo que el usuario percibe, y si la base
    está mal, lo añade entero. Lo que se pierde al fallar es un contador; lo que se perdía antes era la
    llamada.
*/
const usageRecord = (options: { model?: unknown }, result: { usage?: { inputTokens?: number, outputTokens?: number } }): void => {
    const service = usageService
    const origin = options.model && typeof options.model === 'object' ? modelOrigin.get(options.model) : undefined
    if (!service || !origin) return
    const tokensIn = result.usage?.inputTokens ?? 0
    const tokensOut = result.usage?.outputTokens ?? 0
    void service.add(EUsageScope.LLM_KEY, origin.subject, {
        tokensIn,
        tokensOut,
        calls: 1,
        cost: costOf(origin, tokensIn, tokensOut)
    }).catch(err => logUsage(`AI usage: could not record ${tokensIn + tokensOut} token(s) of a call that DID happen (${err}) — the counters are now short`))
}

export const runWithUsageGuard = async (options: { model?: unknown }, call: () => Promise<{ usage?: { inputTokens?: number, outputTokens?: number } }>) => {
    await usageGuardCheck(options)

    /*  🔴 En `finally`, no después del `await`. La primera versión medía solo el camino feliz, que es
        justo el que no hacía falta medir: cuando una llamada se aborta por tiempo —el caso que se estaba
        investigando— el log no se ejecutaba y seguíamos sin saber si el tiempo era del modelo o de la
        contabilidad de aquí arriba (2026-10-14). Un tramo instrumentado solo cuando va bien no está
        instrumentado. */
    const callStarted = Date.now()
    try {
        const result = await call()
        const callMs = Date.now() - callStarted
        if (callMs > 30_000) logUsage(`AI usage: the model took ${Math.round(callMs / 1000)} s`)
        usageRecord(options, result)
        return result
    }
    catch (err) {
        /*  🔴 Una llamada que LANZA puede haber gastado igual, y hasta aquí ese gasto se tiraba.

            `generateObject` lanza cuando lo que devuelve el modelo no valida contra el esquema, pero
            para entonces el modelo ya ha contestado y ya ha cobrado: el error del SDK
            (`NoObjectGeneratedError`) trae su `usage` dentro. Como `usageRecord` vivía DESPUÉS del
            `await`, no llegaba a ejecutarse y esos tokens no contaban contra ningún tope — y no es un
            caso raro: un canal cuyo modelo devuelve algo que no casa el ejemplo lo hace en cada
            llamada, así que podía gastar sin límite y sin dejar rastro en los contadores.

            Y entonces tampoco se llama FAILED: el modelo respondió. Decir que falló mandaba a mirar al
            sitio equivocado —la conexión, el tiempo— cuando lo que hay que mirar es el esquema. */
        const callMs = Date.now() - callStarted
        const gastado = usageOfRejected(err)
        if (gastado) {
            const total = (gastado.usage?.inputTokens ?? 0) + (gastado.usage?.outputTokens ?? 0)
            logUsage(`AI usage: the model answered in ${Math.round(callMs / 1000)} s but its answer was rejected (${errorName(err)}) — the ${total} token(s) it spent are counted anyway`)
            usageRecord(options, gastado)
        }
        else {
            logUsage(`AI usage: the model FAILED after ${Math.round(callMs / 1000)} s`)
        }
        throw err
    }
}

/** El nombre del error del SDK (`NoObjectGeneratedError`, `AI_TypeValidationError`…), para decir POR QUÉ. */
const errorName = (err: unknown): string =>
    typeof err === 'object' && err !== null && typeof (err as { name?: unknown }).name === 'string'
        ? (err as { name: string }).name
        : 'unknown error'

/*
    Lo que gastó una llamada que el SDK dio por fallida, si es que lo dice.

    Se lee a mano en vez de con `NoObjectGeneratedError.isInstance`: el error puede venir de otra copia
    del SDK —cada canal trae la suya— y entonces el `instanceof` falla aunque el error sea exactamente
    ese. Lo que importa son los números, y los números están o no están.
*/
const usageOfRejected = (err: unknown): { usage?: { inputTokens?: number, outputTokens?: number } } | undefined => {
    if (typeof err !== 'object' || err === null) return undefined
    const usage = (err as { usage?: unknown }).usage
    if (typeof usage !== 'object' || usage === null) return undefined
    const { inputTokens, outputTokens } = usage as { inputTokens?: unknown, outputTokens?: unknown }
    const entrada = typeof inputTokens === 'number' ? inputTokens : undefined
    const salida = typeof outputTokens === 'number' ? outputTokens : undefined
    // sin ninguna de las dos cifras no hay nada que apuntar, y apuntar ceros falsearia los contadores
    if (entrada === undefined && salida === undefined) return undefined
    return { usage: { inputTokens: entrada, outputTokens: salida } }
}

export interface IVisionResult<T> {
    object: T | null       // structured output validated by the schema (null when the model did not produce it)
    text: string           // raw model text (in case it needs inspecting or logging)
    usage?: unknown        // tokens spent (cost)
    error?: string         // message when the call failed
}

type TJsonValue = string | number | boolean | null | TJsonValue[] | { [k: string]: TJsonValue }

export interface IVisionOptions<T> {
    model: LanguageModel
    image: string                                          // data URL, raw base64 or http(s) URL of the image
    prompt: string                                         // user instruction (what to extract)
    schema: z.ZodType<T>                                   // structured output contract (Output.object)
    system?: string
    temperature?: number
    providerOptions?: Record<string, Record<string, TJsonValue>>   // e.g. { google: { structuredOutputs: true } }
    mediaType?: string                                     // e.g. 'image/png' (optional; inferred from a data URL)
}

// Generic MULTIMODAL call: sends an image plus a prompt to an LLM and returns STRUCTURED output validated by
// a Zod schema (the Output.object pattern). Reusable across the whole platform (Iter uses it to extract a map
// from a diagram). It never throws: errors come back in `error`.
export const generateVision = async <T>(opts: IVisionOptions<T>): Promise<IVisionResult<T>> => {
    try {
        const imagePart = opts.mediaType
            ? { type: 'image' as const, image: opts.image, mediaType: opts.mediaType }
            : { type: 'image' as const, image: opts.image }
        console.log('[generateVision] request', {
            modelId: (opts.model as any)?.modelId ?? (opts.model as any)?.model ?? '(unknown)',
            provider: (opts.model as any)?.provider ?? (opts.model as any)?.config?.provider ?? '(unknown)',
            mediaType: opts.mediaType, imageBytes: (opts.image ?? '').length,
            systemLen: (opts.system ?? '').length, providerOptions: opts.providerOptions,
        })
        const { output, text, usage } = await generateText({
            model: opts.model,
            // none given = none sent, the model's own (0.5.93): a reasoning model takes none, and 0 was a stated value
            temperature: opts.temperature,
            system: opts.system,
            messages: [{
                role: 'user',
                content: [{ type: 'text' as const, text: opts.prompt }, imagePart],
            }],
            output: Output.object({ schema: opts.schema }),
            ...(opts.providerOptions ? { providerOptions: opts.providerOptions } : {}),
        })
        console.log('[generateVision] ok', { hasOutput: output != null, textLen: (text ?? '').length, usage })
        return { object: (output as T | undefined) ?? null, text: text ?? '', usage }
    }
    catch (err) {
        const e = err as any
        const body = typeof e?.responseBody === 'string' ? e.responseBody : (e?.responseBody ? JSON.stringify(e.responseBody) : undefined)
        // Serializes the body that was SENT, truncating long strings (the image base64), so the STRUCTURE
        // of content[] (which fields each part carries) is visible without dumping megabytes.
        const trunc = (o: unknown): string => {
            try { return JSON.stringify(o, (_k, v) => (typeof v === 'string' && v.length > 120 ? `${v.slice(0, 60)}…[${v.length} chars]` : v)).slice(0, 4000) }
            catch { return String(o) }
        }
        // FULL TRACE of the failed LLM call (URL, status, response body, cause, request).
        console.error('[generateVision] FAILED', {
            name: e?.name, message: e?.message, statusCode: e?.statusCode, url: e?.url,
            responseBody: body, cause: e?.cause?.message ?? e?.cause,
            requestBody: trunc(e?.requestBodyValues),
        })
        const parts = [e?.statusCode, e?.message, e?.url, body].filter(Boolean).map((x: unknown) => String(x))
        return { object: null, text: '', error: parts.join(' | ') || String(err) }
    }
}

export const loadModels = async (providers: ILlmProvider[], log: ILogChannel) => {
    log.logInfo?.('Loading AI models...')
    for (const provider of providers) {
        try {
            const type = provider.type ?? provider.name
            switch (type) {
                case 'deepseek': {
                    const resp = await fetch('https://api.deepseek.com/models', { headers: { Authorization: 'Bearer ' + provider.key } })
                    const data = await resp.json() as any
                    provider.models = data.data.filter((m: { object: string }) => m.object === 'model').map((m: { id: string; description: string }) => ({
                        id: m.id, name: m.id, description: m.description, type: 'text'
                    } satisfies ILlmModel))
                    break
                }
                case 'google': {
                    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${provider.key}`)
                    const data = await resp.json() as any
                    provider.models = data.models.map((m: { name: string; displayName: string; description: string }) => ({
                        id: m.name.startsWith('models/') ? m.name.substring(7) : m.name,
                        name: m.displayName,
                        description: m.description,
                        type: 'text'
                    } satisfies ILlmModel))
                    break
                }
                case 'groq': {
                    const resp = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + provider.key } })
                    const data = await resp.json() as any
                    provider.models = data.data.filter((m: { object: string; active: boolean }) => m.object === 'model' && m.active).map((m: { id: string; description: string }) => ({
                        id: m.id, name: m.id, description: m.description, type: 'text'
                    } satisfies ILlmModel))
                    break
                }
                case 'openai': {
                    const resp = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: 'Bearer ' + provider.key } })
                    const data = await resp.json() as any
                    provider.models = data.data.filter((m: { object: string }) => m.object === 'model').map((m: { id: string; description: string }) => ({
                        id: m.id, name: m.id, description: m.description, type: 'text'
                    } satisfies ILlmModel))
                    break
                }
                case 'openrouter': {
                    const resp = await fetch('https://openrouter.ai/api/v1/models', { headers: { Authorization: 'Bearer ' + provider.key } })
                    const data = await resp.json() as any
                    provider.models = data.data.map((m: { id: string; name: string; description: string }) => ({
                        id: m.id, name: m.name, description: m.description, type: 'text'
                    } satisfies ILlmModel))
                    break
                }
                case 'mistral': {
                    const resp = await fetch('https://api.mistral.ai/v1/models', { headers: { Authorization: 'Bearer ' + provider.key } })
                    const data = await resp.json() as any
                    provider.models = data.data.filter((m: { object: string }) => m.object === 'model').map((m: { id: string; description: string; capabilities?: { completion_chat?: boolean } }) => ({
                        id: m.id, name: m.id, description: m.description,
                        type: m.capabilities?.completion_chat === true ? 'text' : 'other'
                    } satisfies ILlmModel))
                    break
                }
                case 'anthropic': {
                    const resp = await fetch('https://api.anthropic.com/v1/models', { headers: { 'x-api-key': provider.key, 'anthropic-version': '2023-06-01' } })
                    const data = await resp.json() as any
                    provider.models = (data.data ?? []).map((m: { id: string; display_name: string }) => ({
                        id: m.id, name: m.display_name ?? m.id, description: '', type: 'text'
                    } satisfies ILlmModel))
                    break
                }
                case 'openai-compat': {
                    if (!provider.endpoint) {
                        log.logWarning?.(`Provider 'openai-compat' has no endpoint configured — skipping model load`)
                        provider.models = []
                        break
                    }
                    const base = provider.endpoint.replace(/\/+$/, '')
                    const modelsUrl = base.endsWith('/v1') ? `${base}/models` : `${base}/v1/models`
                    try {
                        const resp = await fetch(modelsUrl, { headers: { Authorization: 'Bearer ' + provider.key } })
                        if (!resp.ok) {
                            log.logWarning?.(`Provider 'openai-compat' /models returned ${resp.status} — models list will be empty`)
                            provider.models = []
                            break
                        }
                        const data = await resp.json() as any
                        provider.models = (data.data ?? data.models ?? []).map((m: { id: string; name?: string; description?: string }) => ({
                            id: m.id, name: m.name ?? m.id, description: m.description ?? '', type: 'text'
                        } satisfies ILlmModel))
                    }
                    catch (err) {
                        log.logWarning?.(`Provider 'openai-compat' failed to load models: ${err} — models list will be empty`)
                        provider.models = []
                    }
                    break
                }
                case 'kwirth':
                    provider.models = [
                        { id: 'alberto-1-flash-gordon-lite', name: 'Alberto model quick response', description: 'Albert #1 model', type: 'text' },
                        { id: 'alberto-1.5-python-forever', name: 'Alberto model legacy frameworks', description: 'Albert Pythoneer', type: 'text' }
                    ]
                    break
                default:
                    log.logWarning?.(`Provider '${provider.name}' has unknown type '${type}', will not be available.`)
            }
            /* ONE entry per model id (0.5.92): a provider may list the same id twice — Azure's /models carries 15 of them —
               and a list with repeated ids is a list whose entries cannot be told apart (the models dialog showed it). */
            const ids = new Set<string>()
            provider.models = (provider.models ?? []).filter(m => !ids.has(m.id) && Boolean(ids.add(m.id)))
            log.logInfo?.(`Provider '${provider.name}' loaded ${provider.models.length} models`)
        }
        catch (err) {
            log.logError?.(`Error loading models from provider '${provider.name}': ${err}`)
        }
    }
}

const inferZod = (value: unknown): z.ZodTypeAny => {
    if (Array.isArray(value))
        return value.length > 0 ? z.array(inferZod(value[0])) : z.array(z.unknown())
    if (typeof value === 'string')  return z.string()
    if (typeof value === 'number')  return z.number()
    if (typeof value === 'boolean') return z.boolean()
    if (value !== null && typeof value === 'object')
        return zodFromExample(value as Record<string, unknown>)
    return z.unknown()
}

// Re-export AI SDK symbols so plugins can use them without bundling the SDK
// The TYPES needed by anyone writing a helper around generateText are re-exported too: without
// LanguageModel and ToolSet a plugin cannot type its own functions and ends up with 'any'.
/*
    🔴 generateText is NOT re-exported from the SDK any more: what leaves here is the wrapped one, which
    is what makes every LLM call in Kwirth countable. Re-exporting the raw one again would open the hole
    this whole feature exists to close, and nothing would fail to compile to warn you.

    The cast is to the SDK's own type because the wrapper has exactly that signature: the alternative is
    restating generateText's generics here and keeping them in step with the SDK by hand.
*/
export const generateText = ((options: Parameters<typeof sdkGenerateText>[0]) =>
    runWithUsageGuard(options, () => sdkGenerateText(options))) as typeof sdkGenerateText

/*
    🔴 streamText goes through the same counters as generateText, split in two because of the shape of a
    stream: the ceilings are checked BEFORE the stream starts, and the usage is recorded when the stream
    ends (the SDK reports it with the last chunk). The whole call cannot go through runWithUsageGuard —
    the guard's promise resolves when the call finishes, but the caller needs the result object
    IMMEDIATELY to consume textStream; awaiting the guard would deliver it only after the stream is over.
    A failed stream records nothing, exactly like a failed generateText. First consumer: the llm-router channel (then vllm),
    which re-streams what the model it routed to produces.
*/
export const streamText = (async (options: Parameters<typeof sdkStreamText>[0]) => {
    await usageGuardCheck(options)
    const result = sdkStreamText(options)
    // usage is a PromiseLike in the SDK: Promise.resolve gives it the .catch the record path needs.
    void Promise.resolve(result.usage)
        .then(usage => usageRecord(options, { usage }))
        .catch(() => { /* a failed stream has no usage to record */ })
    return result
}) as unknown as typeof sdkStreamText

const LLM_TEST_PROMPT = 'Reply with the single word OK.'
const LLM_TEST_TIMEOUT_MS = 60_000

/*
    The Test button of the AI models dialog: one short call to `llm` as it is typed in the form — saved or
    not — with the providers it may use. Never throws: a failure is a result, with what the provider said
    (a wrong model id, a deployment that does not exist, a key refused…), because that is what the admin
    needs to read. It goes through the COUNTED generateText: a test is spent like any other call.

    No limit on the output tokens: a reasoning model spends tokens before answering, and with a tight limit
    it would answer nothing and the test would look broken.
*/
export const testLlm = async (llm: ILlm, providers: ILlmProvider[]): Promise<ILlmTestResult> => {
    const started = Date.now()
    const model = buildModel(llm, providers)
    if (!model) return { ok: false, ms: 0, error: `LLM '${llm.id}' cannot be used: its provider '${llm.provider}' is missing or of an unknown type` }
    try {
        const result = await generateText({ model, prompt: LLM_TEST_PROMPT, temperature: llm.temperature, abortSignal: AbortSignal.timeout(LLM_TEST_TIMEOUT_MS) })
        return { ok: true, ms: Date.now() - started, text: result.text.trim(), inputTokens: result.usage?.inputTokens, outputTokens: result.usage?.outputTokens }
    }
    catch (err) {
        return { ok: false, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) }
    }
}

/*
    `jsonSchema` (0.5.90): a tool whose parameters arrive as plain JSON Schema — from an OpenAI-compatible client, say — is
    declared with it. Re-exported for the same reason as `tool`: a plugin never bundles its own copy of the SDK.
*/
export { Output, stepCountIs, tool, jsonSchema } from 'ai'
export type { LanguageModel, ToolSet } from 'ai'
export { z } from 'zod'

export const zodFromExample = (example: Record<string, unknown>): z.ZodObject<Record<string, z.ZodTypeAny>> => {
    const shape: Record<string, z.ZodTypeAny> = {}
    for (const [key, value] of Object.entries(example)) {
        shape[key] = inferZod(value)
    }
    return z.object(shape)
}

// ── TOOL SYSTEM ──────────────────────────────────────────────────────────────

// Git host credentials for source investigation (the source-repos toolset: read, compare, tree, search, history).
// The consumer provisions these (Agora keeps them in its own per-channel config). There are no anonymous calls:
// a repo is reachable only if some credential here matches its host, whether the repo is public or not.
// Two tokens (0.5.96, plans/iac-changes/PRD.md D8): `token` READS, and is the only one the read tools use;
// `writeToken`, optional, is the only one a tool that WRITES may use (source-repos-ops: branch, commit, PR/MR).
// Without it the repo takes no proposals: writing is opt-in per repo, and revoking it leaves reading untouched.
export interface ISourceRepoCred {
    host: string                       // e.g. 'github.com', 'gitlab.com', 'gitlab.mycompany.com'
    type: 'github' | 'gitlab'
    token: string
    writeToken?: string
    apiBaseUrl?: string                // on-prem API override (e.g. 'https://gitlab.mycompany.com/api/v4')
}

export interface IToolContext {
    origin: string
    nodes: Map<string, any>
    clusterInfo: any
    clusterMetrics: any[]
    clusterEvents?: any[]   // recent k8s events buffer ({type, obj}), optional for backward compat
    sourceRepos?: ISourceRepoCred[]   // git credentials for the source-repos toolset (optional; Agora provisions them)
    trace: (toolName: string, args: Record<string, unknown>) => void
    /*
        The extension the tools run for (Agora's channel): what the core sees as the CONSUMER when a toolset with
        ECapability.PROVIDERS reaches a provider through clusterInfo.getProvider. So the core's log of an operation
        reads "'agora' ran 'ecs-scale'". Without it no provider is lent.
    */
    consumer?: object
    // 0.5.95 · the Kwirth user who asked for this run (Agora: who mentioned the bot); lent to the tools as host.requester
    requester?: string
    // 0.5.97 · one id per run (Agora: per answer of the bot), different in every one; lent to the tools as host.runId
    runId?: string
}

// Parse a repo reference (full URL or 'owner/name'; bare form assumes github.com). Owner keeps GitLab subgroups.
const parseRepoRef = (repo: string): { host: string; projectPath: string } => {
    let host = 'github.com'
    let pathPart = repo.trim()
    const m = pathPart.match(/^(?:git@|https?:\/\/)?([^/:]+)[/:](.+)$/)
    if (m && m[1].includes('.')) { host = m[1]; pathPart = m[2] }
    const projectPath = pathPart.replace(/\.git$/, '').replace(/^\/+|\/+$/g, '')
    return { host, projectPath }
}

// Fetch one file's raw content at a ref from GitHub or GitLab (cloud or on-prem), using the matching cred.
const fetchSourceFile = async (cred: ISourceRepoCred, projectPath: string, ref: string, path: string): Promise<string> => {
    const cleanPath = path.replace(/^\/+/, '')
    if (cred.type === 'github') {
        const base = cred.apiBaseUrl ?? 'https://api.github.com'
        const url = `${base}/repos/${projectPath}/contents/${cleanPath.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(ref)}`
        const resp = await fetch(url, { headers: { Authorization: `Bearer ${cred.token}`, Accept: 'application/vnd.github.raw', 'User-Agent': 'kwirth-agora' } })
        if (!resp.ok) throw new Error(`GitHub ${resp.status} for ${projectPath}/${cleanPath}@${ref}`)
        return await resp.text()
    }
    const base = cred.apiBaseUrl ?? `https://${cred.host}/api/v4`
    const url = `${base}/projects/${encodeURIComponent(projectPath)}/repository/files/${encodeURIComponent(cleanPath)}/raw?ref=${encodeURIComponent(ref)}`
    const resp = await fetch(url, { headers: { 'PRIVATE-TOKEN': cred.token, 'User-Agent': 'kwirth-agora' } })
    if (!resp.ok) throw new Error(`GitLab ${resp.status} for ${projectPath}/${cleanPath}@${ref}`)
    return await resp.text()
}

// EToolEffect now lives in the isomorphic contract (./index): the front end also needs to know what a tool
// does in order to flag it in the selector, and until now it never got there. It is re-exported so that
// whoever imports it from here keeps working.
export { EToolEffect } from './index'

const toolContextStorage = new AsyncLocalStorage<IToolContext>()

export const runWithToolContext = <T>(context: IToolContext, fn: () => Promise<T>): Promise<T> =>
    toolContextStorage.run(context, fn)

const ctx = (): IToolContext => {
    const store = toolContextStorage.getStore()
    if (!store) throw new Error('[common-ai] Tool executed outside runWithToolContext')
    return store
}

function mapToJson(data: any): any {
    if (data instanceof Map) {
        const obj: Record<string, any> = {}
        for (const [key, value] of data.entries()) obj[String(key)] = mapToJson(value)
        return obj
    }
    if (Array.isArray(data)) return data.map(mapToJson)
    if (data !== null && typeof data === 'object') {
        const obj: Record<string, any> = {}
        for (const key of Object.keys(data)) obj[key] = mapToJson(data[key])
        return obj
    }
    return data
}

// Compact, LLM-friendly view of one buffered event ({type, obj}): a CoreV1Event (kind='Event') or an
// object lifecycle change.
const summarizeClusterEvent = (e: any): Record<string, unknown> => {
    const o = e?.obj ?? {}
    if (o.kind === 'Event') {
        return {
            kind: 'Event',
            eventType: o.type,          // Normal | Warning
            reason: o.reason,
            message: o.message,
            involved: o.involvedObject ? { kind: o.involvedObject.kind, name: o.involvedObject.name, namespace: o.involvedObject.namespace } : undefined,
            count: o.count,
            lastTimestamp: o.lastTimestamp ?? o.eventTime
        }
    }
    return {
        changeType: e?.type,            // ADDED | MODIFIED
        kind: o.kind,
        name: o.metadata?.name,
        namespace: o.metadata?.namespace
    }
}

// Best-effort "last modified" of a k8s object: the newest managedFields time (each apply stamps one),
// falling back to creationTimestamp. k8s keeps no explicit lastModified, so this is the closest signal to
// "when did this ConfigMap/Secret last change" — used to correlate a config edit with a crash.
const lastModifiedOf = (meta: any): string | undefined => {
    const times: string[] = (meta?.managedFields ?? []).map((f: any) => f.time).filter(Boolean)
    return times.length ? times.sort()[times.length - 1] : meta?.creationTimestamp
}

// The ConfigMap/Secret references a pod template consumes: envFrom, env.valueFrom, and volumes.
const configRefsOfPodSpec = (spec: any): { kind: 'ConfigMap' | 'Secret'; name: string; via: string }[] => {
    const refs: { kind: 'ConfigMap' | 'Secret'; name: string; via: string }[] = []
    const add = (kind: 'ConfigMap' | 'Secret', name: string | undefined, via: string) => { if (name) refs.push({ kind, name, via }) }
    for (const ct of [...(spec?.containers ?? []), ...(spec?.initContainers ?? [])]) {
        for (const ef of ct.envFrom ?? []) {
            add('ConfigMap', ef.configMapRef?.name, `envFrom(${ct.name})`)
            add('Secret', ef.secretRef?.name, `envFrom(${ct.name})`)
        }
        for (const e of ct.env ?? []) {
            add('ConfigMap', e.valueFrom?.configMapKeyRef?.name, `env ${e.name}`)
            add('Secret', e.valueFrom?.secretKeyRef?.name, `env ${e.name}`)
        }
    }
    for (const v of spec?.volumes ?? []) {
        add('ConfigMap', v.configMap?.name, `volume ${v.name}`)
        add('Secret', v.secret?.secretName, `volume ${v.name}`)
    }
    return refs
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Toolset registry (plan: plans/ai-tools/PLAN.md, S1)
//
// ONE SINGLE DOOR, on purpose: built-in and installed toolsets come in through the SAME function. Had the
// built-in ones taken a privileged path — an import and a push into an array — the day the extension type
// arrived the whole registry would have to be redone, and that is exactly the rework this order avoids.
//
// AND NOTHING REGISTERS ITSELF: a toolset module only EXPORTS its definition, and the host is what registers
// it. Registering on import would turn it into a side effect — load order would start to matter, a foreign
// module could register whatever it liked, and the manager would not know what it holds, so uninstalling
// would be guesswork. This way whoever owns the lifecycle is whoever opens the door.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────

// ── What the host lends to a tool ────────────────────────────────────────────────────────────────────
//
// A packaged tool can NOT read the AsyncLocalStorage from here: `ctx()` is private on purpose, and
// exporting it would hand out the entire bag (service account token, senders, webhooks, docker...) to any
// third-party package. Instead the host passes it an `IToolHost` built from what the toolset DECLARED in
// `requires`: whoever does not ask for the cluster does not get the cluster.
//
// ⚠️ This is a FACADE, not Kwirth's insides: what is lent, and under which name, is a choice. `ClusterInfo`
// holds more than twenty API clients besides credentials; what is lent here is three clients and the
// cluster identity. Widening it is a deliberate decision; handing over the whole object would not be.

/** A cluster node, as a tool sees it. Compatible with the core's `INodeInfo`. */
export interface IK8sNodeInfo {
    name: string
    ip: string
    maxPods: number
}

/** Access to Kubernetes (`ECapability.K8S`). */
export interface IK8sCapability {
    /** Cluster name, as Kwirth knows it. */
    name: string
    /** Detected flavour: aks, eks, gke, k3s, k3d… */
    flavour: string
    vcpus: number
    /** Total cluster memory, in bytes. */
    memory: number
    nodes: Map<string, IK8sNodeInfo>
    coreApi: CoreV1Api
    appsApi: AppsV1Api
    networkApi: NetworkingV1Api
    /**
     * Custom resources. The three typed APIs above only reach built-in kinds, so without this a toolset
     * cannot read a single CRD -- and that is where whole products live: Fleet, Kubewarden, Longhorn,
     * Trivy. The core already builds this client at startup; it simply was not being lent.
     */
    crdApi: CustomObjectsApi
}

// A metrics sample, as a tool sees it. This is a FACADE over the core model
// (back/src/providers/metrics/IMetricsModel.ts), not a copy: only the fields that are lent get typed.
// The real model also carries swap, filesystem, network interfaces, processes and the raw metric maps;
// widening this is a deliberate decision, just as with the cluster.

export interface IMetricsPodSample {
    podRef?: { name?: string, namespace?: string }
    cpu?: { usageNanoCores?: number }
    memory?: { workingSetBytes?: number }
}

export interface IMetricsNodeSample {
    name?: string
    timestamp?: number
    summary?: {
        cpu?: { usageNanoCores?: number }
        memory?: { workingSetBytes?: number }
        network?: { rxBytes?: number, txBytes?: number }
        pods?: IMetricsPodSample[]
    }
}

export interface IMetricsSample {
    /** Seconds between readings. Without it, a series of numbers says nothing about how fast time passes. */
    metricsInterval?: number
    cluster: {
        vcpus: number
        memory: number
        /** Percentages, 0-100. */
        cpuUsage: number
        memoryUsage: number
        txmbps: number
        rxmbps: number
    }
    nodes: IMetricsNodeSample[]
}

/** Cluster metrics (`ECapability.METRICS`). */
export interface IMetricsCapability {
    /** Samples the core keeps in memory. The most recent one last. */
    samples: IMetricsSample[]
}

/**
 * One entry of the core's event buffer: the kind of change and the object exactly as it came from the API.
 * `obj` is left generic on purpose — kube Events and objects of any kind fit in there — but typed as an
 * object rather than as `any`: whoever reads it must check `kind` before believing anything.
 */
export interface IClusterEvent {
    /** ADDED | MODIFIED | DELETED for object changes; kube Events travel through here too. */
    type?: string
    obj?: Record<string, any>
}

/** Recent cluster events (`ECapability.EVENTS`). */
export interface IEventsCapability {
    /** Buffer the core keeps accumulating. The most recent one last. */
    recent: IClusterEvent[]
}

/** Source repository credentials (`ECapability.REPOS`). */
export interface IReposCapability {
    creds: ISourceRepoCred[]
}

/**
 * The providers a toolset declared (`ECapability.PROVIDERS` + its `providers` list), and ONLY those: reads
 * (getData) and operations (getOperations / runOperation), through the core's handle, so the core knows who
 * reads and logs who operates. Undefined: the toolset did not declare that provider, or it is not installed here.
 */
export interface IProvidersCapability {
    get(providerId: string): IProviderHandle | undefined
}

/*
    ECapability.EXEC (plans/toolset-exec): run a command inside a pod's container, what `kubectl exec` does.
    🔴 The most powerful capability ever lent to a toolset: it can run ANYTHING in any container the core's
    ServiceAccount reaches. The core limits time and size, not intent; the control is the grant.
*/
export interface IExecOptions {
    /** Text fed to the command's stdin (never traced: only its size) */
    stdin?: string
    /** 30 by default; the core caps it at 120 */
    timeoutSeconds?: number
}

export interface IExecResult {
    /** 0 on success; the command's own code otherwise; -1 when it is not known (timed out, no status) */
    exitCode: number
    stdout: string
    stderr: string
    /** stdout + stderr went over the core's cap (1 MB) and were cut */
    truncated: boolean
    timedOut: boolean
}

export interface IExecCapability {
    /**
     * Runs `command` (an ARRAY, no implicit shell: whoever wants `sh -c` asks for it) in that container.
     * An API refusal (a 403 without `pods/exec`) is THROWN as it comes, with its `code`, for the tool to say it.
     */
    run(namespace: string, pod: string, container: string, command: string[], options?: IExecOptions): Promise<IExecResult>
}

/**
 * What a tool receives when it runs. Only the capabilities its toolset declared come filled in:
 * a `requires: []` receives nothing but `trace`.
 */
export interface IToolHost {
    /** Records the invocation. NOT a capability: it is always lent, and never declared. */
    trace: (toolName: string, args: Record<string, unknown>) => void
    /*
        The toolset's settings (its `configSchema`, the defaults applied), read on EVERY invocation: what the
        admin saves applies from the next call, with no restart. Like `trace`, always lent and not a
        capability — declaring the schema is the declaration. `{}` when the toolset declares none.
        ⚠️ It is the TOOL that applies it: a setting is not a security control of the core, the grant is.
    */
    config: TAiToolsetConfig
    /*
        0.5.95 · the Kwirth user who asked for this run, when the product knows it (Agora: who mentioned the bot).
        Absent for a run nobody asked for (an alert's diagnosis) and from a product that does not say it. For a
        tool to RECORD who asked — never to decide what is allowed: that is the grant and the product's permission.
    */
    requester?: string
    /*
        0.5.97 · the id of this run (Agora: one answer of the bot), different in every run. For a tool that writes in
        two steps to know whether a person answered between its dry run and its real run: a confirmToken issued in
        THIS run cannot be redeemed in it, because nobody confirmed it — the model did. Absent from a product that
        does not give it: then the tool cannot tell, and behaves as before.
    */
    runId?: string
    k8s?: IK8sCapability
    metrics?: IMetricsCapability
    events?: IEventsCapability
    repos?: IReposCapability
    providers?: IProvidersCapability
    exec?: IExecCapability
}

/** An executable tool: what travels to the front end (IAiToolInfo) plus what it takes to invoke it. */
export interface IAiTool extends IAiToolInfo {
    inputSchema: z.ZodTypeAny
    execute: (args: Record<string, unknown>, host: IToolHost) => Promise<unknown>
    /*
        0.5.99 · the final objects a call is about (validated 2026-12-12): a pod for describe_pod, the namespace — not
        what it holds — for get_namespace_data, each node for get_node_data. The code of a bot reads them whole
        (read_objects) and adds them to what the tool returned. Absent: nothing is added (events, logs, metrics).
    */
    objectsOf?: (args: Record<string, unknown>, output: unknown) => IToolObjectRef[]
    /*
        0.6.0 · what a WRITE would do, without writing (validated 2026-12-14): the same computation as execute, up to
        the point where it would apply it — no confirmToken, nothing written (the API server's or a provider's own dry
        run writes nothing, and may be what computes it). It gets the args as the schema parsed them (defaults applied).
        undefined = it cannot be told (the object could not be read, the tool cannot compute it): then the product asks
        before running it. [] = nothing would change (it is already so, or execute would refuse it).
    */
    effectOf?: (args: Record<string, unknown>, host: IToolHost) => Promise<IToolEffect[] | undefined>
}

/** An executable toolset: its descriptor (IAiToolsetInfo) with the real tools inside. */
export interface IAiToolset extends Omit<IAiToolsetInfo, 'tools'> {
    tools: IAiTool[]
}

/**
 * Declares a tool, inferring the type of its arguments FROM its own `inputSchema`.
 *
 * Without this, `execute` receives `Record<string, unknown>` and every tool fills up with
 * `String(args.namespace)` and loose casts: thirty tools like that are thirty places to go wrong in
 * silence, with no help from the compiler. With this, the schema is the single source of truth and `args`
 * arrives typed.
 *
 * The registry still stores the loose type (`IAiTool`): whoever invokes it does not know the schema, and
 * there the check is done by zod at run time, as it should be.
 */
export const defineTool = <S extends z.ZodTypeAny>(definition: {
    name: string
    description: string
    effect: EToolEffect
    sensitivity: EToolSensitivity
    kinds?: IToolKind[]   // 0.5.98
    deletes?: IToolKind[] // 0.5.99
    codeOnly?: boolean    // 0.5.99
    inputSchema: S
    execute: (args: z.infer<S>, host: IToolHost) => Promise<unknown>
    objectsOf?: (args: z.infer<S>, output: unknown) => IToolObjectRef[]   // 0.5.99
    effectOf?: (args: z.infer<S>, host: IToolHost) => Promise<IToolEffect[] | undefined>   // 0.6.0
}): IAiTool => definition as unknown as IAiTool

const toolsetRegistry = new Map<string, IAiToolset>()

// The ids of the core's built-in toolsets are RESERVED: a third-party `aitoolset` cannot take them.
// Without this rule, installing a foreign toolset called 'k8s-inventory' would force renaming the built-in
// one, and with it would break every grant and every agent configured against it.
const builtInToolsetIds = new Set<string>()

/*
    Who may use each toolset (plan: "The grant in two phases", phase 1).

    ⚠️ The grant lives HERE, in the registry, and not at the call site. If each plugin assembled its own list
    of toolsets it could ask for ones it was never granted: the filter has to sit on the side the plugin does
    not control. The registry is populated by the core, and a third-party package cannot touch it.

    And by default nobody uses it (user's decision, 2026-09-17): installing a toolset leaves it available,
    not granted. Installing `k8s-ops` must not give anyone write access by accident.
*/
// And the grant is per TOOL (plan: plans/ai-tool-grants/PLAN.md, T1): the admin grants a plugin either every
// tool of the toolset (`allTools`, future ones included) or an explicit list (new ones are NOT granted).
const toolsetGrants = new Map<string, Map<string, IToolsetGrant>>()   // toolsetId → pluginId → its grant

export const isBuiltInToolsetId = (id: string): boolean => builtInToolsetIds.has(id)

/** Whether a grant gives anything at all. */
const grantsSomething = (g: IToolsetGrant): boolean => g.allTools || g.tools.length > 0

/**
 * Sets a toolset's grant. Replaces the previous one; `[]` takes it away from everyone.
 *
 * A plugin granted nothing (`allTools: false`, `tools: []`) is NOT kept: "granted nothing" and "not
 * granted" must behave the same, or `isToolsetGrantedTo` would say yes to a plugin that can use nothing.
 * Repeated plugins are merged: the union of their tools, and `allTools` if any of them says so.
 */
export const setToolsetGrants = (toolsetId: string, grants: IToolsetGrant[]): void => {
    const byPlugin = new Map<string, IToolsetGrant>()
    for (const g of grants) {
        if (!grantsSomething(g)) continue
        const previous = byPlugin.get(g.pluginId)
        byPlugin.set(g.pluginId, {
            pluginId: g.pluginId,
            allTools: g.allTools || (previous?.allTools ?? false),
            tools: [...new Set([...(previous?.tools ?? []), ...g.tools])]
        })
    }
    toolsetGrants.set(toolsetId, byPlugin)
}

/*
    Each toolset's SETTINGS (plans/extension-config, P3), with the same pattern as the grants: in memory,
    loaded and kept up to date by the core, which owns the Secret they are saved in. No invocation reads
    the Secret: a tool gets `host.config` from here. With several replicas a save applies from the next
    call in the replica that saved, as the grants do.
*/
const toolsetConfigs = new Map<string, TAiToolsetConfig>()

/** Sets a toolset's settings (the defaults already applied); `undefined` removes them. Called by the core. */
export const setToolsetConfig = (toolsetId: string, config: TAiToolsetConfig | undefined): void => {
    if (config === undefined) toolsetConfigs.delete(toolsetId)
    else toolsetConfigs.set(toolsetId, { ...config })
}

/** A toolset's settings as its tools receive them: a copy, `{}` when it has none. */
export const getToolsetConfig = (toolsetId: string): TAiToolsetConfig => ({ ...(toolsetConfigs.get(toolsetId) ?? {}) })

/** A toolset's grant, as it lives in the registry. Empty = nobody, which is the default state. */
export const getToolsetGrants = (toolsetId: string): IToolsetGrant[] =>
    [...(toolsetGrants.get(toolsetId)?.values() ?? [])].map(g => ({ ...g, tools: [...g.tools] }))

/** Whether THAT plugin may use THAT toolset: at least one of its tools is granted to it. */
export const isToolsetGrantedTo = (toolsetId: string, pluginId: string): boolean =>
    toolsetGrants.get(toolsetId)?.has(pluginId) ?? false

/** Whether THAT plugin may use THAT tool of THAT toolset. */
export const isToolGrantedTo = (toolsetId: string, toolName: string, pluginId: string): boolean => {
    const g = toolsetGrants.get(toolsetId)?.get(pluginId)
    return g !== undefined && (g.allTools || g.tools.includes(toolName))
}

/**
 * Registers a toolset. `builtIn` is only used by the core for its own: it marks the id as reserved.
 * Throws if the id is already taken — registering the same id twice is a packaging error, not something
 * to be resolved silently by overwriting the first one.
 */
export const registerToolset = (toolset: IAiToolset, builtIn = false): void => {
    // The reserved id is checked BEFORE the duplicate, and the order matters: a built-in is always
    // registered, so clashing with one ALWAYS yields a duplicate as well. The other way round, whoever
    // installs a foreign toolset would read 'already registered' — which sounds like they installed it
    // twice — instead of learning that the id belongs to the core and cannot be taken.
    if (!builtIn && builtInToolsetIds.has(toolset.id)) throw new Error(`[common-ai] toolset id '${toolset.id}' is reserved by a built-in toolset`)
    if (toolsetRegistry.has(toolset.id)) throw new Error(`[common-ai] toolset '${toolset.id}' already registered`)
    toolsetRegistry.set(toolset.id, toolset)
    if (builtIn) builtInToolsetIds.add(toolset.id)
}

/** Removes a toolset from the registry (uninstall). Built-in ones are never removed. */
export const unregisterToolset = (id: string): boolean => {
    if (builtInToolsetIds.has(id)) return false
    // The grant goes with the toolset: leaving it orphaned would make reinstalling resurrect permissions
    // nobody has granted again. The settings too: the core hands them back when it registers it again.
    toolsetGrants.delete(id)
    toolsetConfigs.delete(id)
    return toolsetRegistry.delete(id)
}

export const getToolset = (id: string): IAiToolset | undefined => toolsetRegistry.get(id)

export const listToolsets = (): IAiToolset[] => [...toolsetRegistry.values()]

/** What is sent to the front end: the descriptors, without inputSchema or execute. */
export const listToolsetInfos = (): IAiToolsetInfo[] =>
    listToolsets().map(t => ({
        id: t.id,
        version: t.version,
        displayName: t.displayName,
        description: t.description,
        requires: t.requires,
        ...(t.providers ? { providers: t.providers } : {}),
        ...(t.configSchema ? { configSchema: t.configSchema } : {}),
        tools: t.tools.map(x => ({ name: x.name, description: x.description, effect: x.effect, sensitivity: x.sensitivity, ...(x.codeOnly ? { codeOnly: true } : {}) }))
    }))

// The core's limits on an exec (plans/toolset-exec, R4): the toolset cannot go past them
export const EXEC_DEFAULT_TIMEOUT_SECONDS = 30
export const EXEC_MAX_TIMEOUT_SECONDS = 120
export const EXEC_MAX_OUTPUT_BYTES = 1024 * 1024

// The code the command exited with, from the API server's Status: Success → 0, NonZeroExitCode → its ExitCode cause
const exitCodeOf = (status: V1Status | undefined): number => {
    if (!status) return -1
    if (status.status === 'Success') return 0
    const cause = status.details?.causes?.find(c => c.reason === 'ExitCode')?.message
    const code = cause !== undefined ? Number(cause) : NaN
    return Number.isFinite(code) ? code : 1
}

/*
    The consumer by its NAME, for a trace. It is the channel object itself (Agora's, for instance): circular,
    and never to be serialized — tracing it whole broke the trace's JSON.stringify and, with it, the exec.
*/
const consumerName = (consumer: unknown): string | undefined => {
    if (typeof consumer === 'string') return consumer
    if (!consumer || typeof consumer !== 'object') return undefined
    const id = Reflect.get(consumer, 'channelId') ?? Reflect.get(consumer, 'id')
    return typeof id === 'string' ? id : consumer.constructor?.name
}

/*
    The EXEC facade over the core's own Exec client (ClusterInfo.execApi, the one fileman uses): an array
    command, its stdin, and its output and exit code back — within the core's time and size limits. Each run
    is traced with the consumer it ran for (by name); the stdin never is, only its size.
*/
const execFacade = (execApi: Exec, context: IToolContext): IExecCapability => ({
    run: async (namespace, pod, container, command, options = {}) => {
        const stdinText = options.stdin
        // A trace that fails (a consumer's logger) must never stop the run it describes
        try {
            context.trace('exec', { namespace, pod, container, command, stdinBytes: stdinText !== undefined ? Buffer.byteLength(stdinText, 'utf8') : 0, consumer: consumerName(context.consumer) })
        }
        catch { /* the trace is the consumer's; the exec goes on */ }
        const seconds = Math.min(Math.max(options.timeoutSeconds ?? EXEC_DEFAULT_TIMEOUT_SECONDS, 1), EXEC_MAX_TIMEOUT_SECONDS)

        let stdout = Buffer.alloc(0)
        let stderr = Buffer.alloc(0)
        let truncated = false
        // stdout and stderr share ONE budget: what goes over it is dropped, and said
        const sink = (toStdout: boolean) => new Writable({
            write(chunk: Buffer | string, _encoding, callback) {
                const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
                const room = EXEC_MAX_OUTPUT_BYTES - stdout.length - stderr.length
                if (data.length > room) truncated = true
                const kept = data.subarray(0, Math.max(room, 0))
                if (toStdout) stdout = Buffer.concat([stdout, kept])
                else stderr = Buffer.concat([stderr, kept])
                callback()
            }
        })
        const stdin = stdinText !== undefined ? Readable.from([Buffer.from(stdinText, 'utf8')]) : null

        return new Promise<IExecResult>((resolve, reject) => {
            let status: V1Status | undefined
            let settled = false
            let socket: { close: () => void } | undefined
            const finish = (timedOut: boolean) => {
                if (settled) return
                settled = true
                clearTimeout(timer)
                /*
                    A failure that is not the command's own exit code (the binary does not exist, a distroless
                    image without `sh`) comes only in the Status message: it goes to stderr when the command
                    wrote nothing, or the tool could not say why.
                */
                const hasExitCode = status?.details?.causes?.some(c => c.reason === 'ExitCode') ?? false
                const ownStderr = stderr.toString('utf8')
                const statusMessage = status && status.status !== 'Success' && !hasExitCode && ownStderr === '' ? (status.message ?? '') : ''
                resolve({ exitCode: timedOut ? -1 : exitCodeOf(status), stdout: stdout.toString('utf8'), stderr: ownStderr || statusMessage, truncated, timedOut })
            }
            // settled as timed out BEFORE closing: the close would otherwise resolve it as a normal end
            const timer = setTimeout(() => {
                finish(true)
                try { socket?.close() } catch { /* already closing */ }
            }, seconds * 1000)
            execApi.exec(namespace, pod, container, command, sink(true), sink(false), stdin, false, (s: V1Status) => { status = s })
                .then(ws => {
                    socket = ws
                    // the output arrives before the status, and the status before the close: the close ends it
                    ws.on('close', () => finish(false))
                })
                .catch(err => {
                    if (settled) return
                    settled = true
                    clearTimeout(timer)
                    reject(err)
                })
        })
    }
})

/**
 * Builds a toolset's host from the core context, provisioning ONLY what was declared.
 *
 * Doing the handing-out here and not at each call site is what makes the `ECapability` promise keepable:
 * if every site assembled its own object, one of them being too generous would be enough for the
 * declaration to stop meaning anything.
 */
export const buildToolHost = (requires: ECapability[], context: IToolContext, providers?: string[], config: TAiToolsetConfig = {}): IToolHost => {
    const host: IToolHost = { trace: context.trace, config, ...(context.requester ? { requester: context.requester } : {}), ...(context.runId ? { runId: context.runId } : {}) }
    const ci = context.clusterInfo
    // No cluster means no cluster capability, even when declared: better that the tool receives
    // 'undefined' and says so, than handing it a half-built facade that fails from the inside.
    if (requires.includes(ECapability.K8S) && ci) {
        host.k8s = {
            name: ci.name,
            flavour: ci.flavour,
            vcpus: ci.vcpus,
            memory: ci.memory,
            nodes: context.nodes as Map<string, IK8sNodeInfo>,
            coreApi: ci.coreApi,
            appsApi: ci.appsApi,
            networkApi: ci.networkApi,
            crdApi: ci.crdApi
        }
    }
    if (requires.includes(ECapability.METRICS)) host.metrics = { samples: (context.clusterMetrics ?? []) as IMetricsSample[] }
    if (requires.includes(ECapability.EVENTS)) host.events = { recent: (context.clusterEvents ?? []) as IClusterEvent[] }
    if (requires.includes(ECapability.REPOS)) host.repos = { creds: context.sourceRepos ?? [] }
    /*
        The providers: only the ones the toolset NAMED, asked for on behalf of the extension the tools run for
        (context.consumer), so the core's registry and its log of operations attribute them. No consumer, or a
        host without getProvider, lends nothing: a tool then says the provider is not available.
    */
    if (requires.includes(ECapability.PROVIDERS) && context.consumer && typeof ci?.getProvider === 'function') {
        const declared = new Set(providers ?? [])
        host.providers = {
            get: (providerId: string): IProviderHandle | undefined =>
                declared.has(providerId) ? (ci.getProvider(providerId, context.consumer) as IProviderHandle | undefined) : undefined
        }
    }
    // EXEC only when declared AND the host has the core's Exec client: otherwise `undefined`, and the tool says so
    if (requires.includes(ECapability.EXEC) && ci?.execApi) host.exec = execFacade(ci.execApi as Exec, context)
    return host
}

/**
 * Invokes a tool by its qualified reference. A single invocation path for built-in and installed alike,
 * with the host built according to the `requires` of ITS toolset.
 *
 * ⚠️ It is NOT a gate: it does not know who is asking, so it does not check the grant. Whatever runs on
 * behalf of a plugin goes through `buildAgentTools`, which resolves with the requester.
 */
export const invokeToolRef = async (ref: string, args: Record<string, unknown>, context: IToolContext): Promise<unknown> => {
    const resolved = resolveToolRef(ref)
    if (!resolved) throw new Error(`[common-ai] unknown tool '${ref}'`)
    return resolved.tool.execute(args, buildToolHost(resolved.toolset.requires, context, resolved.toolset.providers, getToolsetConfig(resolved.toolset.id)))
}

/** Resolves a qualified reference '<toolset>/<tool>' against the registry. */
export const resolveToolRef = (ref: string): { toolset: IAiToolset, tool: IAiTool } | undefined => {
    const parsed = parseToolRef(ref)
    if (!parsed) return undefined
    const toolset = toolsetRegistry.get(parsed.toolsetId)
    const tool = toolset?.tools.find(t => t.name === parsed.toolName)
    return toolset && tool ? { toolset, tool } : undefined
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Resolving tools for a client (plan: plans/ai-tools/PLAN.md, S2)
//
// From "these toolsets, in this order" to "these tools, ready for the LLM". A single path, with its two
// hooks: authorise before and observe after. Permissive for now — S4 and S6 fill them in — but the place
// already exists, which is what stops each plugin from inventing its own.
//
// ⚠️ PRECEDENCE (user's decision, 2026-09-17). Two toolsets may carry a tool with the same name and
// NEITHER gets renamed: the order of `activeToolsets` decides. The name the model sees is always the short
// one, because providers only accept [a-zA-Z0-9_-] and a qualified reference ('toolset/tool') would not
// pass that filter.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A tool that IS offered to the model. */
export interface IEffectiveTool {
    /** The short name: what travels to the LLM. */
    name: string
    /** The qualified reference: what gets persisted. */
    ref: string
    toolsetId: string
    tool: IAiTool
}

/** A tool that exists but is NOT offered, because a toolset with higher precedence carries that name. */
export interface IShadowedTool {
    name: string
    ref: string
    toolsetId: string
    /** Who shadows it. The editor must say so: otherwise turning this one off looks like it does something. */
    shadowedBy: string
}

export interface IToolResolution {
    effective: IEffectiveTool[]
    shadowed: IShadowedTool[]
    /** Assigned toolsets that are not registered (uninstalled, or never installed). */
    missing: string[]
    /**
     * Toolsets that ARE installed but have not been granted to this plugin.
     *
     * Reported apart from `missing` on purpose: "it is not installed" the admin fixes by installing it, and
     * "it has not been granted to you" the admin fixes by granting it. Lumping them together sends the admin
     * looking in the wrong place.
     */
    notGranted: string[]
    /**
     * Tools of a GRANTED toolset that the admin did not grant to this plugin, as qualified references.
     *
     * Apart from `disabledTools` on purpose: "the admin took it from you" is fixed in the toolset's grant,
     * "you turned it off" in the plugin's own config.
     */
    notGrantedTools: string[]
}

/**
 * Applies a client's ceiling over the registry. Pure: it neither executes nor touches the context, so the
 * editor can call it to DRAW exactly what is going to run.
 *
 * A disabled tool does not shadow: what gets disabled is a concrete reference ('ts1/td'), not a name, so if
 * `ts1/td` is off and `ts2` carries another `td`, the one from `ts2` surfaces.
 */
export const resolveTools = (config: IToolsetConfig, requesterId?: string): IToolResolution => {
    const disabled = new Set(config.disabledTools)
    const effective: IEffectiveTool[] = []
    const shadowed: IShadowedTool[] = []
    const missing: string[] = []
    const notGranted: string[] = []
    const notGrantedTools: string[] = []
    const taken = new Map<string, string>()   // short name → toolset serving it

    for (const toolsetId of config.activeToolsets) {
        const toolset = toolsetRegistry.get(toolsetId)
        if (!toolset) {
            // It does not stay quiet: a ceiling naming something that is not installed is a broken config,
            // and without this the symptom would be "the agent answers worse" with nobody knowing why.
            missing.push(toolsetId)
            continue
        }
        // The grant is checked HERE and not supplied by the caller: a plugin cannot grant itself what the
        // admin never gave it. Without `requesterId` nothing is filtered — that is the core resolving in
        // order to DRAW (the editor), not to execute.
        if (requesterId !== undefined && !isToolsetGrantedTo(toolsetId, requesterId)) {
            notGranted.push(toolsetId)
            continue
        }
        for (const tool of toolset.tools) {
            const ref = toolRef(toolsetId, tool.name)
            // A tool not granted is out of play BEFORE the shadowing, like a disabled one: it must not hide a
            // tool with the same name from a toolset of lower precedence.
            if (requesterId !== undefined && !isToolGrantedTo(toolsetId, tool.name, requesterId)) {
                notGrantedTools.push(ref)
                continue
            }
            if (disabled.has(ref)) continue
            const owner = taken.get(tool.name)
            if (owner) {
                shadowed.push({ name: tool.name, ref, toolsetId, shadowedBy: owner })
                continue
            }
            taken.set(tool.name, toolsetId)
            effective.push({ name: tool.name, ref, toolsetId, tool })
        }
    }
    return { effective, shadowed, missing, notGranted, notGrantedTools }
}

/** One concrete invocation, as the two hooks see it. */
export interface IToolInvocation {
    ref: string
    toolsetId: string
    toolName: string
    args: Record<string, unknown>
}

export interface IToolAuthorization {
    allowed: boolean
    /** Why not. It travels to the model, so it is written so the model can decide otherwise. */
    reason?: string
}

/** How an invocation ended. `ms` included: a slow tool is a problem even when it returns correctly. */
export interface IToolOutcome {
    ok: boolean
    result?: unknown
    error?: string
    ms: number
    /** Whether it never ran at all, because of the authorisation hook. */
    denied?: boolean
}

export interface IAgentToolHooks {
    /** BEFORE running. With no hook, everything is allowed: today the ceiling is the selection (S4 fills it). */
    authorize?: (invocation: IToolInvocation, tool: IAiTool) => IToolAuthorization | Promise<IToolAuthorization>
    /** AFTER, whatever happened. It cannot break the invocation (S6 fills it). */
    observe?: (invocation: IToolInvocation, outcome: IToolOutcome) => void
}

/**
 * The tools ready to hand to the AI SDK, already resolved by precedence and with both hooks in place.
 * The object key is the SHORT name, which is the only thing the provider accepts.
 */
export const buildAgentTools = (
    config: IToolsetConfig,
    context: IToolContext,
    hooks: IAgentToolHooks = {},
    /**
     * Who is asking for the tools. Without it nothing is filtered by grant, so a plugin MUST pass its id:
     * that is what stops it from serving itself a toolset it was never granted.
     */
    requesterId?: string
): ToolSet => toolSetOf(resolveTools(config, requesterId).effective.filter(e => !e.tool.codeOnly), context, hooks)

/**
 * 0.5.99 · the tools only the code of a bot runs (`codeOnly`), with the same grant, precedence and hooks as
 * buildAgentTools. Never handed to a model: a bot calls them with what its code already resolved.
 */
export const buildCodeTools = (config: IToolsetConfig, context: IToolContext, hooks: IAgentToolHooks = {}, requesterId?: string): ToolSet =>
    toolSetOf(resolveTools(config, requesterId).effective.filter(e => e.tool.codeOnly === true), context, hooks)

/**
 * 0.6.0 · what a write would do, without writing (IAiTool.effectOf), with the same grant, precedence and host as
 * buildAgentTools. undefined: the tool is not there for this requester, it does not declare effectOf, or it could
 * not tell — the product then asks before running it.
 */
export const buildToolEffects = (config: IToolsetConfig, context: IToolContext, requesterId?: string) => {
    const effective = new Map(resolveTools(config, requesterId).effective.map(e => [e.name, e]))
    return async (toolName: string, args: Record<string, unknown>): Promise<IToolEffect[] | undefined> => {
        const e = effective.get(toolName)
        if (!e?.tool.effectOf) return undefined
        // the args as execute gets them: parsed by the tool's schema, its defaults applied. Args it refuses run nothing
        const parsed = e.tool.inputSchema.safeParse(args)
        if (!parsed.success) return []
        const toolset = getToolset(e.toolsetId)
        const host = buildToolHost(toolset?.requires ?? [], context, toolset?.providers, getToolsetConfig(e.toolsetId))
        const effectOf = e.tool.effectOf
        const asParsed = parsed.data as Record<string, unknown>
        try { return await runWithToolContext(context, () => effectOf(asParsed, host)) }
        catch { return undefined }
    }
}

const toolSetOf = (effective: IEffectiveTool[], context: IToolContext, hooks: IAgentToolHooks): ToolSet => {
    const entries = effective.map(e => {
        const invocationOf = (args: Record<string, unknown>): IToolInvocation =>
            ({ ref: e.ref, toolsetId: e.toolsetId, toolName: e.name, args })

        // ⚠️ A PLAIN object, not `dynamicTool`. It looks equivalent and it is not:
        //     tool(t)        => t                            (types only, touches nothing)
        //     dynamicTool(t) => { ...t, type: 'dynamic' }     (marks the tool at RUNTIME)
        // A tool marked as dynamic is handled by the SDK through another path, and with `Output.object` the
        // run ends in AI_NoOutputGeneratedError: the tool executes, returns, and the structured response is
        // never generated. `dynamicTool` was used to dodge a typing friction — the `tool()` helper infers
        // `never` with a generic ZodTypeAny — and the price was a change in behaviour. The cast is the
        // honest way: what the SDK needs is exactly this object.
        return [e.name, {
            description: e.tool.description,
            inputSchema: e.tool.inputSchema,
            execute: async (rawArgs: unknown) => {
                const args = (rawArgs ?? {}) as Record<string, unknown>
                const invocation = invocationOf(args)
                const started = Date.now()

                const verdict = hooks.authorize ? await hooks.authorize(invocation, e.tool) : { allowed: true }
                if (!verdict.allowed) {
                    // Returned as DATA, not as an exception: an exception cuts the conversation short, and
                    // what we want is for the model to learn that route is closed and try another.
                    const denial = { error: `tool '${e.name}' not allowed${verdict.reason ? `: ${verdict.reason}` : ''}` }
                    hooks.observe?.(invocation, { ok: false, error: denial.error, ms: Date.now() - started, denied: true })
                    return denial
                }

                const host = buildToolHost(getToolset(e.toolsetId)?.requires ?? [], context, getToolset(e.toolsetId)?.providers, getToolsetConfig(e.toolsetId))
                try {
                    // runWithToolContext also wraps the tools written against the OLD contract (the ones
                    // that read ctx()). That is what lets the 43 be migrated package by package in S3,
                    // instead of having to rewrite them all before this path can be used at all.
                    const result = await runWithToolContext(context, () => e.tool.execute(args, host))
                    hooks.observe?.(invocation, { ok: true, result, ms: Date.now() - started })
                    return result
                }
                catch (err) {
                    const message = err instanceof Error ? err.message : String(err)
                    hooks.observe?.(invocation, { ok: false, error: message, ms: Date.now() - started })
                    return { error: message }
                }
            }
        } as unknown as Tool] as const
    })
    return Object.fromEntries(entries)
}

// ── AGENT ENGINE ─────────────────────────────────────────────────────────────
//
// The 43 tools used to live here, compiled into the core, together with their catalogue
// (`toolInfoList`), the `selectAgentToolNames` filter and the `runAgent` engine. They were removed on
// 2026-09-26: tools are now `aitoolset` extensions that are installed and granted, and the equivalent
// engine is `buildAgentTools` + `resolveTools`, a few hundred lines above.
//
// All that survives of that path is the SHAPE of the result, which does have consumers.

export interface IAgentRunResult {
    text: string
    inputTokens: number
    outputTokens: number
    steps: number
    toolCalls: string[]
}
