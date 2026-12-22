import { Page, expect } from '@playwright/test'
import { execFileSync } from 'child_process'
import { randomBytes } from 'crypto'

export const USER = process.env.LOG_E2E_USER ?? 'admin'
export const PASS = process.env.LOG_E2E_PASS ?? ''
export const CLUSTER = process.env.LOG_E2E_CLUSTER ?? 'inCluster'
// Where the logs are exported: the Kwirth back, as an application would (not the front's dev server).
export const BACK = process.env.LOG_E2E_BACK ?? 'http://localhost:3883'
export const CHANNEL = 'log'
export const NAMESPACE = 'kube-system'

// Every run marks its texts, so lines of an earlier run or of anything else never count.
export const RUN = randomBytes(3).toString('hex')

/*
    A pod that EXISTS in the dev cluster, with its first container: the OTLP logs carry its k8s attributes, as an
    application in that pod would (downward API). coredns is in every k3d; nothing is done to it.
*/
export function realPod(): { pod: string, container: string } {
    const out = execFileSync('kubectl', ['get', 'pods', '-n', NAMESPACE, '-l', 'k8s-app=kube-dns', '-o', 'jsonpath={.items[0].metadata.name} {.items[0].spec.containers[0].name}'], { encoding: 'utf8' }).trim()
    const [pod, container] = out.split(' ')
    if (!pod || !container) throw new Error(`no coredns pod in ${NAMESPACE}: '${out}'`)
    return { pod, container }
}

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

// The resource selector's dropdowns, always mounted (disabled, not unmounted): stable positions.
const COMBO_CLUSTER = 0
const COMBO_VIEW = 1
const COMBO_NAMESPACE = 2

/** Cluster → View=namespace → kube-system → channel log → ADD. Left added and NOT started. */
export async function addLogTab(page: Page): Promise<void> {
    await pickCombo(page, COMBO_CLUSTER, CLUSTER)
    await pickCombo(page, COMBO_VIEW, 'namespace')
    // the namespace dropdown is a multiple select: one click ticks it, Escape closes it
    await page.getByRole('combobox').nth(COMBO_NAMESPACE).click()
    await page.getByRole('listbox').waitFor({ state: 'visible', timeout: 5000 })
    await page.getByRole('option', { name: NAMESPACE, exact: true }).click()
    await page.keyboard.press('Escape')
    await page.waitForTimeout(600)
    const count = await page.getByRole('combobox').count()
    await page.getByRole('combobox').nth(count - 1).click()
    await page.getByRole('listbox').waitFor({ state: 'visible', timeout: 5000 })
    await page.getByRole('option').filter({ hasText: new RegExp(`^${CHANNEL}$`, 'i') }).first().click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'ADD' }).click()
    await page.waitForTimeout(1500)
}

/** Start from the not-started screen; the setup dialog opens, `otlp` and `timestamp` set their switches, OK. */
export async function startLog(page: Page, otlp: boolean, timestamp = true): Promise<void> {
    await page.getByTestId('channel-not-started').getByRole('button', { name: 'Start' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10000 })
    const toggle = dialog.getByRole('switch', { name: 'Include OpenTelemetry logs' })
    await expect(toggle).toBeChecked()      // on by default (PRD D2)
    if (!otlp) await toggle.click()
    // the timestamp switch has no label of its own: the text next to it, in the same row
    const stamp = dialog.getByText('Add timestamp to messages', { exact: true }).locator('..').getByRole('switch')
    await expect(stamp).toBeChecked()       // on by default
    if (!timestamp) await stamp.click()
    await dialog.getByRole('button', { name: 'OK', exact: true }).click()
    await expect(dialog).toBeHidden()
}

// ── OTLP ───────────────────────────────────────────────────────────────────────────────────────────

export interface ILogSpec {
    body: string
    severityNumber?: number
    severityText?: string
    traceId?: string                        // 32 hex
    attributes?: Record<string, string>     // the record's own
}

const attr = (k: string, v: string) => ({ key: k, value: { stringValue: v } })

/*
    Exports log records of one resource in OTLP/HTTP JSON, straight to the back, as an SDK does. Its k8s attributes
    only name the lines (D15): each one left undefined is left out. `service` is service.name, e2e-<run> by default.
*/
export async function exportLogs(resource: { namespace?: string, pod?: string, container?: string, service?: string }, records: ILogSpec[]): Promise<void> {
    const ns = (BigInt(Date.now()) * 1_000_000n).toString()
    const attributes = [attr('service.name', resource.service ?? `e2e-${RUN}`)]
    if (resource.namespace) attributes.push(attr('k8s.namespace.name', resource.namespace))
    if (resource.pod) attributes.push(attr('k8s.pod.name', resource.pod))
    if (resource.container) attributes.push(attr('k8s.container.name', resource.container))
    const body = {
        resourceLogs: [{
            resource: { attributes },
            scopeLogs: [{
                scope: { name: 'log-e2e' },
                logRecords: records.map(r => ({
                    timeUnixNano: ns,
                    ...(r.severityNumber ? { severityNumber: r.severityNumber } : {}),
                    ...(r.severityText ? { severityText: r.severityText } : {}),
                    ...(r.traceId ? { traceId: r.traceId } : {}),
                    ...(r.attributes ? { attributes: Object.entries(r.attributes).map(([k, v]) => attr(k, v)) } : {}),
                    body: { stringValue: r.body }
                }))
            }]
        }]
    }
    const res = await fetch(`${BACK}/provider/otlp/v1/logs`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect(res.status, `export to ${BACK}: HTTP ${res.status}`).toBe(200)
}
