import { test, expect, Page } from '@playwright/test'
import { addLogTab, exportLogs, login, NAMESPACE, realPod } from './helpers'

/*
    Image capture for the guide (docs/0.6.31/_media/guide/channel-log-*.png). It runs against the live dev
    environment. It is NOT an assertion test: it exports a few OTLP logs with the k8s attributes of the coredns pod
    (as an application in that pod would) and takes screenshots of the start dialog, the tab with them mixed into
    the container's lines, and the OpenTelemetry filters. Non-destructive, as the other specs.

    Named zz- so that it runs last. trace/screenshot/video 'off' and a goto('about:blank') at the end: the SPA
    leaves a WebSocket open and, with the trace on, the teardown hangs.
*/
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 900 } })

const IMG = '../../../docs/0.6.31/_media/guide'   // relative to plugins/log/e2e (Playwright's cwd)

const settle = (page: Page): Promise<void> => page.waitForTimeout(900)

test('capture: log guide images', async ({ page }) => {
    test.setTimeout(240_000)
    const target = realPod()
    await page.addInitScript(() => { try { localStorage.setItem('kwirth.mode', 'dark') } catch { /* noop */ } })
    await login(page)
    // the dev environment has clusters that are down, and their notices would end up in the guide
    await page.addStyleTag({ content: '.MuiSnackbar-root { display: none !important; }' })
    await addLogTab(page)

    await page.getByTestId('channel-not-started').getByRole('button', { name: 'Start' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10000 })
    await expect(dialog.getByRole('switch', { name: 'Include OpenTelemetry logs' })).toBeChecked()
    await settle(page)
    await dialog.screenshot({ path: `${IMG}/channel-log-setup.png` })
    // the guide's example of a multi-container stream asks for Show names on
    await dialog.getByRole('checkbox', { name: 'Show names' }).check()
    await dialog.getByRole('button', { name: 'OK', exact: true }).click()
    await expect(page.getByTestId('channel-not-started')).toBeHidden({ timeout: 20000 })

    // an application in the pod exporting its logs: right after Start the stream may not be open yet, so retry
    const pod = { namespace: NAMESPACE, pod: target.pod, container: target.container }
    const last = 'zone transfer refused: client not allowed'
    await expect(async () => {
        await exportLogs(pod, [{ body: 'upstream resolver 10.43.0.10 answered in 3 ms', severityText: 'INFO', attributes: { 'dns.zone': 'cluster.local' } }])
        await expect(page.getByText('upstream resolver 10.43.0.10 answered in 3 ms').first()).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20000 })
    /*
        The half hour of history keeps arriving for a while, and lines are shown as they arrive: the logs exported
        now would land among it. Wait until the line count holds for 3 s.
    */
    const lines = page.getByText(/^Lines:/).locator('..')
    let previous = ''
    await expect(async () => {
        const now = await lines.innerText()
        const held = now === previous
        previous = now
        expect(held).toBe(true)
    }).toPass({ timeout: 60000, intervals: [3000] })
    // the containers' lines alone, before the OpenTelemetry logs below: the running channel of the guide
    await settle(page)
    await page.screenshot({ path: `${IMG}/channel-log-running.png` })
    await exportLogs(pod, [
        { body: 'cache size above 90%, evicting the oldest entries', severityText: 'WARN', attributes: { 'dns.zone': 'cluster.local' } },
        { body: 'forward to 1.1.1.1 failed: i/o timeout', severityText: 'ERROR', traceId: '4bf92f3577b34da6a3ce929d0e0e4736', attributes: { 'dns.zone': 'example.com' } },
        { body: 'reloaded the Corefile', severityText: 'INFO' },
        { body: last, severityText: 'WARNING', attributes: { 'dns.zone': 'example.com' } }
    ])
    await expect(page.getByText(last)).toBeVisible({ timeout: 15000 })
    // the half hour of history before them pushes the view: down to the last line
    await page.getByText(last).scrollIntoViewIfNeeded()
    await expect(page.getByTestId('log-count-error')).toHaveText(/[1-9]/)      // the OTLP errors count
    await settle(page)
    await page.screenshot({ path: `${IMG}/channel-log-otlp.png` })

    // the filters: only OpenTelemetry, WARN and ERROR, with the severity list open
    const source = page.getByRole('combobox', { name: 'Source' })
    await source.click()
    await page.getByRole('option', { name: 'Kubernetes', exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(source).toHaveText('OpenTelemetry')
    const severity = page.getByRole('combobox', { name: 'Severity' })
    await severity.click()
    for (const s of ['TRACE', 'DEBUG', 'INFO', 'FATAL']) await page.getByRole('option', { name: s, exact: true }).click()
    await expect(page.getByText('reloaded the Corefile')).toHaveCount(0)
    await settle(page)
    await page.screenshot({ path: `${IMG}/channel-log-otlp-filters.png` })
    await page.keyboard.press('Escape')

    // ⋮ → Settings: what to export, read-only
    await page.getByTestId('log-menu').click()
    await page.getByTestId('log-menu-settings').click()
    const settings = page.getByTestId('log-settings')
    await expect(page.getByTestId('log-settings-variables')).toContainText('OTEL_RESOURCE_ATTRIBUTES')
    await settle(page)
    await settings.locator('.MuiDialog-paper').screenshot({ path: `${IMG}/channel-log-settings.png` })
    await settings.getByRole('button', { name: 'CLOSE' }).click()

    await page.goto('about:blank')
})
