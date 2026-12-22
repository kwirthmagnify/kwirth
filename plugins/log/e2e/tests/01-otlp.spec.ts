import { test, expect, Page } from '@playwright/test'
import { addLogTab, exportLogs, login, NAMESPACE, realPod, RUN, startLog } from './helpers'

/*
    E2E of the OTLP logs in the Log channel (plans/completed/otlp-logs), the PRD acceptance criteria against the running dev
    environment (the otel provider installed).

    ⛔ Non-destructive: it only EXPORTS log records to the provider, carrying the k8s attributes of the coredns pod (as
    an application in that pod would), and only reads the pod's name. Nothing is done to the pod and nothing is
    stored: the provider keeps nothing. Every text carries the run id, so nothing else ever counts.

    One page for the whole run (serial + beforeAll): opening the SPA is the slow part.
*/
test.describe.configure({ mode: 'serial' })

let page: Page
const target = realPod()

// A line of the tab by its text, and the marks drawn in front of it.
const line = (text: string) => page.locator('div').filter({ hasText: text }).filter({ hasNot: page.locator('div div') }).last()
const otlpLine = (text: string) => line(text).filter({ has: page.getByTestId('log-otlp-mark') })

test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000)
    page = await browser.newPage()
    await login(page)
    await addLogTab(page)
})

test.afterAll(async () => {
    await page?.goto('about:blank').catch(() => { })
    await page?.close()
})

test('the start dialog offers the OpenTelemetry logs, on by default', async () => {
    await startLog(page, true)
    await expect(page.getByTestId('channel-not-started')).toBeHidden({ timeout: 20000 })
})

test('an OTLP log of a followed container shows up live, marked OTLP and with its severity', async () => {
    const text = `${RUN} payment failed: card declined`
    const l = otlpLine(text)
    /*
        The first export after Start: the container's stream may not be open yet, and until it is the record belongs
        to no followed container and is dropped (PRD D3). Export again until the line is there.
    */
    await expect(async () => {
        await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: text, severityNumber: 17, severityText: 'ERROR' }])
        await expect(l).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20000 })
    await expect(l.getByTestId('log-otlp-severity')).toHaveText('[ERROR] ')
    // with timestamps (the default) the time goes first, as in a stdout line, and the marks after it
    await expect(l).toHaveText(new RegExp(`^\\d{4}-\\d{2}-\\d{2}T\\S+ OTLP\\[ERROR\\] ${text}$`))
})

test('the severity comes from its number when there is no text; a body of several lines stays one line', async () => {
    const text = `${RUN} queue almost full`
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [
        { body: text, severityNumber: 13 },
        { body: `${RUN} first\nsecond`, severityNumber: 9 }
    ])
    await expect(otlpLine(text).getByTestId('log-otlp-severity')).toHaveText('[WARN] ', { timeout: 15000 })
    await expect(otlpLine(`${RUN} first ⏎ second`)).toBeVisible()
})

test('a record without k8s.container.name goes to the container of its pod', async () => {
    const text = `${RUN} no container attribute`
    await exportLogs({ namespace: NAMESPACE, pod: target.pod }, [{ body: text, severityText: 'INFO' }])
    await expect(otlpLine(text)).toBeVisible({ timeout: 15000 })
})

test('the OpenTelemetry filters: source, severity (normalized), trace id and attribute (the resource\'s too)', async () => {
    const error = `${RUN} filter error`
    const warning = `${RUN} filter warning`
    const info = `${RUN} filter info`
    const traceId = '5b8efff798038103d269b633813fc60c'
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [
        { body: error, severityText: 'ERROR', traceId, attributes: { 'order.id': 'A-1' } },
        { body: warning, severityText: 'WARNING' },
        { body: info, severityText: 'INFO', attributes: { 'order.id': 'B-2' } }
    ])
    for (const t of [error, warning, info]) await expect(otlpLine(t)).toBeVisible({ timeout: 15000 })
    const shown = async (visible: string[], hidden: string[]) => {
        for (const t of visible) await expect(otlpLine(t)).toBeVisible()
        for (const t of hidden) await expect(page.getByText(t)).toHaveCount(0)
    }
    const rows = page.locator('pre > div').filter({ hasText: /\S/ })
    const mark = page.getByTestId('log-otlp-mark')

    const source = page.getByRole('combobox', { name: 'Source' })
    const severity = page.getByRole('combobox', { name: 'Severity' })
    const trace = page.getByRole('textbox', { name: 'Trace ID' })
    const attribute = page.getByRole('textbox', { name: 'Attribute' })
    for (const c of [source, severity, trace, attribute]) await expect(c).toBeEnabled()

    // sources, ticked like the severities: both at the start; only OpenTelemetry hides the stdout lines, only
    // Kubernetes the OTLP ones, none of them everything
    const sources = async (toggle: string[], expected: string) => {
        await source.click()
        for (const s of toggle) await page.getByRole('option', { name: s, exact: true }).click()
        await page.keyboard.press('Escape')
        await expect(source).toHaveText(expected)
    }
    await expect(source).toHaveText('All sources')
    await expect(rows.filter({ hasNot: mark }).first()).toBeVisible()
    await sources(['Kubernetes'], 'OpenTelemetry')
    await expect(rows.filter({ hasNot: mark })).toHaveCount(0)
    await shown([error, warning, info], [])
    await sources(['Kubernetes', 'OpenTelemetry'], 'Kubernetes')
    await expect(mark).toHaveCount(0)
    await expect(rows.first()).toBeVisible()
    await sources(['Kubernetes'], 'No source')
    await expect(rows).toHaveCount(0)
    await sources(['Kubernetes', 'OpenTelemetry'], 'All sources')
    await shown([error, warning, info], [])
    await expect(rows.filter({ hasNot: mark }).first()).toBeVisible()

    // severity: WARN and ERROR ticked; 'WARNING' is WARN; the stdout lines go
    await severity.click()
    for (const s of ['TRACE', 'DEBUG', 'INFO', 'FATAL']) await page.getByRole('option', { name: s, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(severity).toHaveText('WARN, ERROR')
    await shown([error, warning], [info])
    await expect(rows.filter({ hasNot: mark })).toHaveCount(0)
    await severity.click()
    for (const s of ['TRACE', 'DEBUG', 'INFO', 'FATAL']) await page.getByRole('option', { name: s, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(severity).toHaveText('All severities')
    await shown([error, warning, info], [])

    // trace id: a part of it, case ignored
    await trace.fill('5B8EFFF')
    await shown([error], [warning, info])
    await trace.fill('')

    // attribute: the record's (key=value, key alone) and the resource's
    await attribute.fill('order.id=b-2')
    await shown([info], [error, warning])
    await attribute.fill('order.id')
    await shown([error, info], [warning])
    await attribute.fill(`service.name=e2e-${RUN}`)
    await shown([error, warning, info], [])
    await expect(rows.filter({ hasNot: mark })).toHaveCount(0)
    await attribute.fill('')
    await expect(rows.filter({ hasNot: mark }).first()).toBeVisible()
})

test('⋮ → Settings shows, read-only, what the applications need to export their logs here', async () => {
    await page.getByTestId('log-menu').click()
    await page.getByTestId('log-menu-settings').click()
    const settings = page.getByTestId('log-settings')
    await expect(settings).toBeVisible()
    const variables = page.getByTestId('log-settings-variables')
    await expect(variables).toContainText('OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf')
    await expect(variables).toContainText('/provider/otlp')
    await expect(variables).toContainText('OTEL_RESOURCE_ATTRIBUTES=k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD),k8s.container.name=<container>')
    await expect(page.getByTestId('log-settings-attributes')).toContainText('downward API')
    await expect(page.getByTestId('log-settings-note')).toContainText('The OpenTelemetry provider must be installed')
    // informative: nothing to edit
    await expect(settings.locator('input, textarea')).toHaveCount(0)
    await settings.getByRole('button', { name: 'CLOSE' }).click()
    await expect(settings).toBeHidden()
})

test('in full screen the ⋮ becomes the hamburger of the common bar, with a drawer: Settings and the versions', async () => {
    await page.keyboard.press('Control+Shift+Enter')
    const menu = page.getByTestId('log-menu')
    await expect(menu).toHaveCount(1)
    await menu.click()
    const drawer = page.getByTestId('log-drawer')
    await expect(drawer).toBeVisible()
    await expect(page.getByTestId('log-drawer-versions')).toContainText(/^Log v\d+\.\d+\.\d+/)
    await drawer.getByTestId('log-menu-settings').click()
    await expect(page.getByTestId('log-settings')).toBeVisible()
    await page.getByTestId('log-settings').getByRole('button', { name: 'CLOSE' }).click()
    await expect(page.getByTestId('log-settings')).toBeHidden()
    await page.keyboard.press('Control+Shift+Enter')
    await expect(page.getByTestId('log-drawer')).toHaveCount(0)
    await expect(menu).toBeVisible()        // back in the tab, the ⋮ at the end of its bar
})

test('a log of another pod, or without k8s attributes, never reaches the tab', async () => {
    const ghost = `${RUN} from a pod nobody follows`
    const orphan = `${RUN} with no k8s attributes`
    const sentinel = `${RUN} sentinel after the others`
    await exportLogs({ namespace: NAMESPACE, pod: `e2e-${RUN}-ghost`, container: 'x' }, [{ body: ghost }])
    await exportLogs({}, [{ body: orphan }])
    await exportLogs({ namespace: 'default', pod: target.pod, container: target.container }, [{ body: `${RUN} same pod name, other namespace` }])
    // the sentinel is exported LAST: once it is on screen, the others had their chance to arrive
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: sentinel }])
    await expect(otlpLine(sentinel)).toBeVisible({ timeout: 15000 })
    await expect(page.getByText(ghost)).toHaveCount(0)
    await expect(page.getByText(orphan)).toHaveCount(0)
    await expect(page.getByText(`${RUN} same pod name, other namespace`)).toHaveCount(0)
})
