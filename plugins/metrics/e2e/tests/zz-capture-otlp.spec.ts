import { test, expect, Page } from '@playwright/test'
import { readdirSync } from 'fs'
import path from 'path'
import { login, pickCombo, openChannelCombo, channelOption, openTabMenu, COMBO_CLUSTER, COMBO_VIEW, COMBO_NAMESPACE, CLUSTER } from './helpers'

/*
    Screenshots of the OpenTelemetry section of the guide (docs/<live version>/_media/guide/), DARK theme and 1600x900
    like the rest. Not part of the normal suite (a zz- file, launched by hand).
    Three sources export OTLP/HTTP JSON every 3 s, as an SDK does: 'checkout' with two replicas in pods (k8s.* attributes)
    and 'billing' on a Linux VM (host.name only). Each sends a gauge, a cumulative counter and a cumulative histogram,
    with values that move, so the lines are not flat. NON-DESTRUCTIVE: the metrics expire on their own (D8).
*/
test.use({ trace: 'off', screenshot: 'off', video: 'off' })

const DOCS = path.resolve(__dirname, '..', '..', '..', '..', 'docs')
const liveDocsVersion = (): string =>
    readdirSync(DOCS, { withFileTypes: true })
        .filter(d => d.isDirectory() && /^\d+\.\d+\.\d+$/.test(d.name))
        .map(d => d.name)
        .sort((a, b) => {
            const pa = a.split('.').map(Number)
            const pb = b.split('.').map(Number)
            return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2]
        })
        .pop() ?? ''
const MEDIA = path.join(DOCS, liveDocsVersion(), '_media', 'guide').replace(/\\/g, '/')

const BACK = process.env.METRICS_E2E_BACK ?? 'http://localhost:3883'
const STEP_MS = 3000
const NAMESPACES = ['kube-system', 'kwirth']

interface ISourceState {
    attributes: { key: string, value: { stringValue: string } }[]
    load: number            // how busy it is: scales everything it exports
    orders: number          // cumulative counter
    count: number           // cumulative histogram
    sum: number
    buckets: number[]
}

const attr = (key: string, value: string) => ({ key, value: { stringValue: value } })
const BOUNDS = [0.025, 0.05, 0.1, 0.25, 0.5, 1]
const sources: ISourceState[] = [
    { attributes: [attr('service.name', 'checkout'), attr('service.instance.id', 'checkout-7d9f-a'), attr('k8s.namespace.name', 'shop'), attr('k8s.pod.name', 'checkout-7d9f-a'), attr('k8s.container.name', 'checkout')], load: 1, orders: 0, count: 0, sum: 0, buckets: BOUNDS.map(() => 0).concat(0) },
    { attributes: [attr('service.name', 'checkout'), attr('service.instance.id', 'checkout-7d9f-b'), attr('k8s.namespace.name', 'shop'), attr('k8s.pod.name', 'checkout-7d9f-b'), attr('k8s.container.name', 'checkout')], load: 0.6, orders: 0, count: 0, sum: 0, buckets: BOUNDS.map(() => 0).concat(0) },
    { attributes: [attr('service.name', 'billing'), attr('host.name', 'billing-vm-01')], load: 0.35, orders: 0, count: 0, sum: 0, buckets: BOUNDS.map(() => 0).concat(0) }
]
const start = (BigInt(Date.now() - 60_000) * 1_000_000n).toString()
let tick = 0

async function exportOnce(): Promise<void> {
    tick++
    const now = (BigInt(Date.now()) * 1_000_000n).toString()
    const resourceMetrics = sources.map((s, i) => {
        const wave = 1 + 0.45 * Math.sin(tick / 5 + i * 1.7) + 0.15 * Math.random()
        const requests = Math.round(30 * s.load * wave)
        s.orders += Math.round(requests * 0.4)
        for (let r = 0; r < requests; r++) {
            const latency = 0.02 + Math.random() * 0.12 * wave + (Math.random() < 0.05 ? 0.4 : 0)
            s.count++
            s.sum += latency
            const bucket = BOUNDS.findIndex(b => latency <= b)
            s.buckets[bucket < 0 ? BOUNDS.length : bucket]++
        }
        return {
            resource: { attributes: s.attributes },
            scopeMetrics: [{
                scope: { name: 'shop-app' },
                metrics: [
                    { name: 'orders.queue.size', unit: '{order}', description: 'Orders waiting to be processed', gauge: { dataPoints: [{ timeUnixNano: now, asDouble: Math.round(40 * s.load * wave) }] } },
                    { name: 'orders.processed', unit: '{order}', description: 'Orders processed', sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: start, timeUnixNano: now, asInt: String(s.orders) }] } },
                    { name: 'http.server.request.duration', unit: 's', description: 'Duration of HTTP server requests', histogram: { aggregationTemporality: 2, dataPoints: [{
                        startTimeUnixNano: start, timeUnixNano: now, count: String(s.count), sum: s.sum,
                        bucketCounts: s.buckets.map(String), explicitBounds: BOUNDS
                    }] } }
                ]
            }]
        }
    })
    const res = await fetch(`${BACK}/provider/otlp/v1/metrics`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ resourceMetrics }) })
    expect(res.status, `export to ${BACK}: HTTP ${res.status}`).toBe(200)
}

const setChartType = async (page: Page, title: string, menuItem: string): Promise<void> => {
    await page.locator('.MuiCard-root').filter({ hasText: title }).locator('[data-testid="MoreVertIcon"]').click()
    await page.getByRole('menuitem', { name: menuItem }).click()
    await page.waitForTimeout(600)
}

test('OpenTelemetry: the setup in two groups, a tab of OTLP metrics with its filters, and Settings', async ({ page }) => {
    test.setTimeout(300_000)
    await exportOnce()
    await exportOnce()
    const exporter = setInterval(() => { exportOnce().catch(() => { }) }, STEP_MS)
    try {
        await page.setViewportSize({ width: 1600, height: 900 })
        await login(page)
        if (await page.getByText('light', { exact: true }).isVisible().catch(() => false)) {
            await page.locator('.MuiSwitch-input').first().click()
            await expect(page.getByText('dark', { exact: true })).toBeVisible()
            await page.waitForTimeout(800)
        }

        await pickCombo(page, COMBO_CLUSTER, CLUSTER)
        await pickCombo(page, COMBO_VIEW, 'namespace')
        await page.getByRole('combobox').nth(COMBO_NAMESPACE).click()
        await page.getByRole('listbox').waitFor({ state: 'visible', timeout: 5000 })
        for (const namespace of NAMESPACES) await page.getByRole('option', { name: namespace, exact: true }).click()
        await page.keyboard.press('Escape')
        await page.waitForTimeout(600)
        await openChannelCombo(page)
        await channelOption(page).click()
        await page.getByRole('button', { name: 'ADD' }).click()
        await page.waitForTimeout(1500)

        await openTabMenu(page)
        await page.getByRole('menuitem', { name: 'Start' }).click()
        const dialog = page.getByRole('dialog')
        const chipDeletes = dialog.locator('.MuiChip-deleteIcon')
        while (await chipDeletes.count() > 0) {
            await chipDeletes.first().click()
            await page.waitForTimeout(100)
        }
        await dialog.getByLabel('Interval').fill('3')
        await dialog.getByTestId('metrics-setup-tab-opentelemetry').click()
        for (const name of ['orders.queue.size', 'orders.processed', 'http.server.request.duration (p95)', 'http.server.request.duration (rate)']) {
            await dialog.getByRole('button', { name, exact: true }).click()
        }
        if (await dialog.getByLabel('Aggregate').isChecked()) await dialog.getByLabel('Aggregate').uncheck()
        await dialog.getByLabel('Merge').check()
        await page.mouse.move(5, 5)
        await page.waitForTimeout(600)
        await page.screenshot({ path: `${MEDIA}/channel-metrics-otlp-setup.png` })
        await page.getByRole('button', { name: 'OK', exact: true }).click()

        await expect(page.locator('.recharts-line-curve').first()).toBeVisible({ timeout: 60000 })
        await page.waitForTimeout(70000)
        await setChartType(page, 'OTLP · orders.queue.size', 'Area chart')
        await page.mouse.move(5, 5)
        await page.waitForTimeout(1500)
        await page.screenshot({ path: `${MEDIA}/channel-metrics-otlp.png` })

        await page.getByTestId('metrics-menu').click()
        await page.getByTestId('metrics-menu-settings').click()
        await expect(page.getByTestId('metrics-settings')).toBeVisible()
        await page.waitForTimeout(600)
        await page.screenshot({ path: `${MEDIA}/channel-metrics-settings.png` })
    }
    finally {
        clearInterval(exporter)
        await page.goto('about:blank').catch(() => { })
        await page.context().close().catch(() => { })
    }
})
