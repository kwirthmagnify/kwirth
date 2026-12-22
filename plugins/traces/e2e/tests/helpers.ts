import { Page, expect } from '@playwright/test'
import { randomBytes } from 'crypto'

export const USER = process.env.TRACES_E2E_USER ?? 'admin'
export const PASS = process.env.TRACES_E2E_PASS ?? ''
export const CLUSTER = process.env.TRACES_E2E_CLUSTER ?? 'inCluster'
// Where the traces are exported: the Kwirth back, as an application would (not the front's dev server).
export const BACK = process.env.TRACES_E2E_BACK ?? 'http://localhost:3883'
export const CHANNEL = 'traces'

// Every run has its own service names, so whatever else is exporting to this Kwirth never gets in the way.
export const RUN = randomBytes(3).toString('hex')
export const SVC_FRONT = `e2e-${RUN}-front`
export const SVC_DB = `e2e-${RUN}-db`
export const SVC_OTHER = `e2e-${RUN}-other`

export async function login(page: Page): Promise<void> {
    await page.goto('/')
    const userField = page.getByLabel('User')
    const combo = page.getByRole('combobox').first()
    await Promise.race([
        userField.waitFor({ state: 'visible', timeout: 90000 }).catch(() => { }),
        combo.waitFor({ state: 'visible', timeout: 90000 }).catch(() => { })
    ])
    if (await userField.isVisible().catch(() => false)) {
        await userField.fill(USER)
        await page.getByLabel('Password').fill(PASS)
        await page.getByRole('button', { name: 'OK' }).click()
    }
    await expect(combo).toBeVisible({ timeout: 60000 })
    // the plugins' front bundles load after the login: wait for this one before looking for it in the list
    await page.waitForFunction((id) => Boolean((window as unknown as { __kwirth_plugins__?: Record<string, unknown> }).__kwirth_plugins__?.[id]), CHANNEL, { timeout: 60000 })
    await page.waitForTimeout(1000)
}

async function pickCombo(page: Page, index: number, option: string): Promise<void> {
    await page.getByRole('combobox').nth(index).click()
    await page.getByRole('listbox').waitFor({ state: 'visible', timeout: 5000 })
    await page.getByRole('option', { name: option, exact: true }).click()
    await page.waitForTimeout(600)
}

/** Cluster → View=cluster → channel traces → ADD. Left added and NOT started. */
export async function openTraces(page: Page): Promise<void> {
    await login(page)
    await pickCombo(page, 0, CLUSTER)
    await pickCombo(page, 1, 'cluster')
    const count = await page.getByRole('combobox').count()
    await page.getByRole('combobox').nth(count - 1).click()
    await page.getByRole('listbox').waitFor({ state: 'visible', timeout: 5000 })
    await page.getByRole('option').filter({ hasText: new RegExp(`^${CHANNEL}$`, 'i') }).first().click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'ADD' }).click()
    await page.waitForTimeout(1500)
}

// ── OTLP ───────────────────────────────────────────────────────────────────────────────────────────

export interface ISpanSpec {
    spanId: string
    parentSpanId?: string
    name: string
    startMs: number                    // after the trace's base
    durMs: number
    error?: string                     // status message of an error
    attributes?: Record<string, string | number>
    event?: string
}

const hex = (bytes: number): string => randomBytes(bytes).toString('hex')
export const newTraceId = (): string => hex(16)
export const newSpanId = (): string => hex(8)

const attr = (k: string, v: string | number) => ({ key: k, value: typeof v === 'number' ? { intValue: String(v) } : { stringValue: v } })

/*
    Exports spans of one service in OTLP/HTTP JSON, straight to the back, as an SDK does. (The protobuf encoding
    is covered by the provider's tests and the plugin's integration test with the real SDK.)
*/
export async function exportSpans(service: string, traceId: string, spans: ISpanSpec[], baseMs = Date.now()): Promise<void> {
    await exportTraces(service, spans.map(s => ({ ...s, traceId })), baseMs)
}

// Spans of one service, each with its own trace: one request with many traces, as a busy exporter sends.
export async function exportTraces(service: string, spans: (ISpanSpec & { traceId: string })[], baseMs = Date.now()): Promise<void> {
    const ns = (ms: number): string => (BigInt(Math.round(ms * 1000)) * 1000n).toString()
    const body = {
        resourceSpans: [{
            resource: { attributes: [attr('service.name', service), attr('k8s.pod.name', `${service}-pod`)] },
            scopeSpans: [{
                scope: { name: 'traces-e2e' },
                spans: spans.map(s => ({
                    traceId: s.traceId, spanId: s.spanId, ...(s.parentSpanId ? { parentSpanId: s.parentSpanId } : {}),
                    name: s.name, kind: 2,
                    startTimeUnixNano: ns(baseMs + s.startMs), endTimeUnixNano: ns(baseMs + s.startMs + s.durMs),
                    attributes: Object.entries(s.attributes ?? {}).map(([k, v]) => attr(k, v)),
                    events: s.event ? [{ timeUnixNano: ns(baseMs + s.startMs), name: s.event, attributes: [] }] : [],
                    status: s.error ? { code: 2, message: s.error } : { code: 0 }
                }))
            }]
        }]
    }
    const res = await fetch(`${BACK}/provider/otlp/v1/traces`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect(res.status, `export to ${BACK}: HTTP ${res.status}`).toBe(200)
}
