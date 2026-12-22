import { test, expect, Page } from '@playwright/test'
import { addLogTab, exportLogs, login, NAMESPACE, realPod, RUN } from './helpers'

/*
    The Kubernetes switch of the start dialog (log 0.3.1): off, the tab only shows the OpenTelemetry logs. In the
    dialog the Kubernetes-only options are disabled, while Max messages, Show names and the timestamp, which also
    apply to the OTLP lines, stay active; with both sources off there is nothing to start.

    ⛔ Non-destructive, as 01: it only exports log records carrying the k8s attributes of a real pod. Its own page.
*/
test.describe.configure({ mode: 'serial' })

let page: Page
const target = realPod()

// The switch whose text sits next to it, in the same row (they have no label of their own).
const rowSwitch = (text: string) => page.getByRole('dialog').getByText(text, { exact: true }).locator('..').getByRole('switch')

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

test('the start dialog: both sources on by default; Kubernetes off disables only what is Kubernetes', async () => {
    await page.getByTestId('channel-not-started').getByRole('button', { name: 'Start' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10000 })
    const kubernetes = dialog.getByRole('switch', { name: 'Include Kubernetes logs' })
    const otlp = dialog.getByRole('switch', { name: 'Include OpenTelemetry logs' })
    await expect(kubernetes).toBeChecked()
    await expect(otlp).toBeChecked()

    // the box does not move: same size with Kubernetes on and off, and on the other tab
    const paper = dialog        // the dialog role is MUI's Paper itself
    const before = await paper.boundingBox()
    await dialog.getByRole('tab', { name: 'Start Diagnostics' }).click()
    expect(await paper.boundingBox()).toEqual(before)

    await kubernetes.click()
    await expect(kubernetes).not.toBeChecked()
    expect(await paper.boundingBox()).toEqual(before)
    // back to Log Stream, with Start Diagnostics out of reach
    await expect(dialog.getByRole('tab', { name: 'Log Stream' })).toHaveAttribute('aria-selected', 'true')
    await expect(dialog.getByRole('tab', { name: 'Start Diagnostics' })).toBeDisabled()
    for (const text of ['Get messages from now on', 'Get messages from container start time', 'Get messages of previous container', 'Follow new messages']) {
        await expect(rowSwitch(text)).toBeDisabled()
    }
    await expect(dialog.getByLabel('Start time')).toBeDisabled()
    // what also applies to the OTLP lines stays active
    await expect(rowSwitch('Add timestamp to messages')).toBeEnabled()
    await expect(dialog.getByRole('spinbutton', { name: 'Max messages' })).toBeEnabled()
    await expect(dialog.getByRole('checkbox', { name: 'Show names' })).toBeEnabled()

    // no source, nothing to start
    const ok = dialog.getByRole('button', { name: 'OK', exact: true })
    await otlp.click()
    await expect(ok).toBeDisabled()
    await otlp.click()
    await expect(ok).toBeEnabled()
    await ok.click()
    await expect(dialog).toBeHidden()
    await expect(page.getByTestId('channel-not-started')).toBeHidden({ timeout: 20000 })
})

test('with Kubernetes off the OTLP logs arrive, and no line of the containers\' stdout', async () => {
    const text = `${RUN} only otlp here`
    await expect(async () => {
        await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: text, severityText: 'INFO' }])
        await expect(page.getByText(text).first()).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20000 })
    // kube-system always has stdout in its last 30 minutes: with Kubernetes on, those lines would be here by now
    await page.waitForTimeout(3000)
    // the tab's own notices of the containers it follows ("Container ADDED: …") are not stdout: they stay
    const lines = page.locator('pre > div').filter({ hasNotText: /^Container (ADDED|DELETED): / })
    const total = await lines.count()
    expect(total).toBeGreaterThan(0)
    const others = await lines.filter({ hasNot: page.getByTestId('log-otlp-mark') }).allInnerTexts()
    expect(others, 'lines that are not OTLP').toEqual([])
})
