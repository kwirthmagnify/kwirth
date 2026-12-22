import { test, expect, Page } from '@playwright/test'
import { randomBytes } from 'crypto'
import { login, selectNamespaceForMetrics, openTabMenu } from './helpers'

/**
 * OpenTelemetry metrics in the metrics channel (plans/otlp-metrics, S6), against the running dev with the otel
 * provider: fake applications export OTLP/HTTP JSON to the back, as an SDK does, and the tab is checked.
 *
 *   - 'api' (a pod: k8s.* attributes, instance api-1): a gauge with two points (5 + 2.5), a cumulative counter growing
 *     10 every 5 s, and a cumulative histogram growing count 2 / sum 0.4 / buckets [1,1,0,0] every 5 s.
 *   - 'vm' (a Linux VM: host.name, NO k8s.* attribute): the same gauge, 3.
 * So the tab must draw exactly: gauge 7.5 and 3, counter 2/s, avg 0.2, rate 0.4/s, p95 0.46 (0.1 + 0.4 × 0.9).
 *
 * The exporter keeps sending every 5 s while the file runs: a source stops being drawn 2 × its interval after its last
 * point (D8). The names carry a run id, so nothing collides with what other runs left in the provider.
 * NON-DESTRUCTIVE: it only exports metrics to the provider (they expire on their own) and reads.
 */
test.describe.configure({ mode: 'serial' })
test.use({ trace: 'off', screenshot: 'off', video: 'off' })

const BACK = process.env.METRICS_E2E_BACK ?? 'http://localhost:3883'
const RUN = randomBytes(3).toString('hex')
const QUEUE = `e2e${RUN}.queue`
const REQUESTS = `e2e${RUN}.requests`
const DURATION = `e2e${RUN}.duration`
const API = `e2e-${RUN}-api`
const VM = `e2e-${RUN}-vm`
const API_ASSET = `${API} · api-1`
const VM_ASSET = `${VM} · vm-${RUN}`
const STEP_MS = 5000

let page: Page
let exporter: NodeJS.Timeout | undefined
let step = 0
const start = BigInt(Date.now() - 60_000) * 1_000_000n

const attr = (key: string, value: string) => ({ key, value: { stringValue: value } })

async function exportOnce(): Promise<void> {
    step++
    const now = (BigInt(Date.now()) * 1_000_000n).toString()
    const startNs = start.toString()
    const gauge = (points: { value: number, queue: string }[]) => ({
        name: QUEUE, unit: '{item}', description: 'Items waiting',
        gauge: { dataPoints: points.map(p => ({ timeUnixNano: now, asDouble: p.value, attributes: [attr('queue', p.queue)] })) }
    })
    const body = {
        resourceMetrics: [
            {
                resource: { attributes: [attr('service.name', API), attr('service.instance.id', 'api-1'), attr('k8s.namespace.name', 'shop'), attr('k8s.pod.name', `api-${RUN}`), attr('k8s.container.name', 'app')] },
                scopeMetrics: [{
                    scope: { name: 'metrics-e2e' },
                    metrics: [
                        gauge([{ value: 5, queue: 'orders' }, { value: 2.5, queue: 'mail' }]),
                        { name: REQUESTS, unit: '{request}', sum: { aggregationTemporality: 2, isMonotonic: true, dataPoints: [{ startTimeUnixNano: startNs, timeUnixNano: now, asInt: String(100 + 10 * step) }] } },
                        { name: DURATION, unit: 's', description: 'Request duration', histogram: { aggregationTemporality: 2, dataPoints: [{
                            startTimeUnixNano: startNs, timeUnixNano: now, count: String(2 * step), sum: 0.4 * step,
                            bucketCounts: [String(step), String(step), '0', '0'], explicitBounds: [0.1, 0.5, 1]
                        }] } }
                    ]
                }]
            },
            {
                resource: { attributes: [attr('service.name', VM), attr('host.name', `vm-${RUN}`)] },
                scopeMetrics: [{ scope: { name: 'metrics-e2e' }, metrics: [gauge([{ value: 3, queue: 'jobs' }])] }]
            }
        ]
    }
    const res = await fetch(`${BACK}/provider/otlp/v1/metrics`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    expect(res.status, `export to ${BACK}: HTTP ${res.status}`).toBe(200)
}

/** The chart of one metric of one source, with the Value chart type: its card shows the title, the value and the name. */
const card = (title: string, asset: string) => page.locator('.MuiCard-root').filter({ hasText: title }).filter({ hasText: asset })

test.beforeAll(async ({ browser }) => {
    await exportOnce()
    await exportOnce()          // two points: counters and histograms have an interval from the start
    exporter = setInterval(() => { exportOnce().catch(() => { }) }, STEP_MS)
    page = await browser.newPage()
    await login(page)
})

test.afterAll(async () => {
    if (exporter) clearInterval(exporter)
    await page?.goto('about:blank').catch(() => { })
    await page?.context().close().catch(() => { })
})

test.afterEach(async ({}, testInfo) => {
    if (testInfo.status !== testInfo.expectedStatus && page) {
        // saved next to error-context.md too: the line reporter does not write attachments anywhere
        await testInfo.attach('screenshot', { body: await page.screenshot({ path: testInfo.outputPath('failure.png') }), contentType: 'image/png' })
    }
})

test('the Setup lists the OTLP metrics in a group of their own, a histogram as avg, rate and p95', async () => {
    await selectNamespaceForMetrics(page)
    await page.getByRole('button', { name: 'ADD' }).click()
    await page.waitForTimeout(1500)
    await openTabMenu(page)
    // the menu's: the not-started screen has a Start button too
    await page.getByRole('menuitem', { name: 'Start' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Configure metrics for namespace')).toBeVisible()

    // whatever defaults the user saved are taken out: this run chooses only its own
    const chipDeletes = dialog.locator('.MuiChip-deleteIcon')
    while (await chipDeletes.count() > 0) await chipDeletes.first().click()

    // two tabs, each with how many metrics pass the filter: it opens on Kubernetes, with its cAdvisor metrics
    const k8sTab = dialog.getByTestId('metrics-setup-tab-kubernetes')
    const otlpTab = dialog.getByTestId('metrics-setup-tab-opentelemetry')
    await expect(k8sTab).toHaveText(/^Kubernetes \(cAdvisor\) · [1-9]\d*$/)
    await expect(k8sTab).toHaveAttribute('aria-selected', 'true')
    await expect(dialog.getByRole('button', { name: 'kwirth_container_cpu_percentage', exact: true })).toBeVisible()
    await dialog.getByLabel('Filter').fill(`e2e${RUN}`)
    // filtered by this run's names: no cAdvisor metric matches, and the five of this run are counted on their tab
    await expect(k8sTab).toHaveText('Kubernetes (cAdvisor) · 0')
    await expect(otlpTab).toHaveText('OpenTelemetry · 5', { timeout: 15000 })
    await otlpTab.click()
    for (const name of [QUEUE, REQUESTS, `${DURATION} (avg)`, `${DURATION} (rate)`, `${DURATION} (p95)`]) {
        await expect(dialog.getByRole('button', { name, exact: true }), `${name} in the OpenTelemetry tab`).toBeVisible({ timeout: 15000 })
    }
})

test('chosen and started, each kind is drawn with its exact value, and the VM without k8s attributes is a source too', async () => {
    const dialog = page.getByRole('dialog')
    for (const name of [QUEUE, REQUESTS, `${DURATION} (avg)`, `${DURATION} (rate)`, `${DURATION} (p95)`]) await dialog.getByRole('button', { name, exact: true }).click()
    await expect(dialog.locator('.MuiChip-label', { hasText: `otlp:${DURATION}:p95` })).toBeVisible()
    // the Value chart shows the last value as a number: what is checked
    await dialog.locator('.MuiFormControl-root', { has: page.getByText('Chart', { exact: true }) }).getByRole('combobox').click()
    await page.getByRole('option', { name: 'Value', exact: true }).click()
    await dialog.getByRole('button', { name: 'OK', exact: true }).click()

    await expect(card(`OTLP · ${QUEUE}`, API_ASSET)).toContainText('7.500', { timeout: 60000 })
    await expect(card(`OTLP · ${QUEUE}`, VM_ASSET)).toContainText('3.000')
    await expect(card(`OTLP · ${REQUESTS}`, API_ASSET)).toContainText('2.000')
    await expect(card(`OTLP · ${DURATION} (avg)`, API_ASSET)).toContainText('0.200')
    await expect(card(`OTLP · ${DURATION} (rate)`, API_ASSET)).toContainText('0.400')
    await expect(card(`OTLP · ${DURATION} (p95)`, API_ASSET)).toContainText('0.460')
    // no cAdvisor metric was chosen: the namespace's pods draw nothing
    await expect(page.locator('.MuiCard-root').filter({ hasText: 'kube-system' })).toHaveCount(0)
})

test('the filter is Service only, as in Traces and Log: it lists the services the sources bring, and unticking hides them', async () => {
    const service = page.getByRole('combobox', { name: 'Service' })
    await expect(service).toBeEnabled()
    // OTLP is not Kubernetes (D3): the Kubernetes filters are cAdvisor's, and this tab draws no cAdvisor metric, so they
    // are disabled; and with one origin only there is nothing to choose in Source
    for (const name of ['Source', 'Namespace', 'Controller', 'Pod']) {
        await expect(page.getByRole('combobox', { name }), name).toHaveAttribute('aria-disabled', 'true')
    }

    // the pod's service and the VM's, both listed
    await service.click()
    await expect(page.getByRole('option', { name: API })).toBeVisible()
    await expect(page.getByRole('option', { name: VM })).toBeVisible()
    // unticking the api leaves only the VM
    await page.getByRole('option', { name: API }).click()
    await page.keyboard.press('Escape')
    await expect(card(`OTLP · ${QUEUE}`, API_ASSET)).toHaveCount(0)
    await expect(card(`OTLP · ${QUEUE}`, VM_ASSET)).toBeVisible()
    // and ticking it again brings it back
    await service.click()
    await page.getByRole('option', { name: API }).click()
    await page.keyboard.press('Escape')
    await expect(card(`OTLP · ${QUEUE}`, API_ASSET)).toBeVisible()
})

test('⋮ → Settings shows, read-only, what the applications need to export their metrics here', async () => {
    await page.getByTestId('metrics-menu').click()
    await page.getByTestId('metrics-menu-settings').click()
    const variables = page.getByTestId('metrics-settings-variables')
    await expect(variables).toContainText('OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf')
    await expect(variables).toContainText(/OTEL_EXPORTER_OTLP_ENDPOINT=\S+\/provider\/otlp/)
    await expect(variables).toContainText('OTEL_SERVICE_NAME=<your-service>')
    await expect(variables).toContainText('OTEL_METRIC_EXPORT_INTERVAL=15000')
    await expect(variables).not.toContainText('OTEL_RESOURCE_ATTRIBUTES')
    await expect(page.getByTestId('metrics-settings-note')).not.toBeEmpty()
    await page.getByRole('button', { name: 'CLOSE' }).click()
    await expect(page.getByTestId('metrics-settings')).toHaveCount(0)
})

test('stop leaves the tab stopped', async () => {
    // the gear of the selected tab itself: after Settings, the first SettingsIcon of the page is not always that one
    const tabGear = () => page.getByRole('tab', { selected: true }).locator('svg').last().click()
    await tabGear()
    await page.getByRole('menuitem', { name: 'Stop' }).click()
    await page.waitForTimeout(1200)
    await tabGear()
    await expect(page.getByRole('menuitem', { name: 'Start' })).toBeEnabled()
    await page.keyboard.press('Escape')
})
