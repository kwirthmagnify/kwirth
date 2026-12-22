import { test, expect, Page } from '@playwright/test'
import { addLogTab, exportLogs, login, NAMESPACE, realPod, RUN, startLog } from './helpers'

/*
    The switch of the start dialog off (PRD D2, criterion 5): the tab does not subscribe, so no OTLP log arrives even
    for the containers it follows. Its own page, so the tab of 01 cannot get in the way. Non-destructive, as 01.
*/
test.describe.configure({ mode: 'serial' })

let page: Page
const target = realPod()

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

test('with "Include OpenTelemetry logs" off, no OTLP log reaches the tab', async () => {
    await startLog(page, false)
    await expect(page.getByTestId('channel-not-started')).toBeHidden({ timeout: 20000 })
    const text = `${RUN} must not be seen`
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: text, severityText: 'ERROR' }])
    // nothing to wait for by its arrival: give it several flushes (500 ms each) and check it never came
    await page.waitForTimeout(3000)
    await expect(page.getByText(text)).toHaveCount(0)
    await expect(page.getByTestId('log-otlp-mark')).toHaveCount(0)
})

test('with the OTLP logs off, the OpenTelemetry filters are there but disabled', async () => {
    await expect(page.getByRole('combobox', { name: 'Source' })).toBeDisabled()
    await expect(page.getByRole('combobox', { name: 'Severity' })).toBeDisabled()
    await expect(page.getByRole('combobox', { name: 'Service' })).toBeDisabled()
    await expect(page.getByRole('textbox', { name: 'Trace ID' })).toBeDisabled()
    await expect(page.getByPlaceholder('Filter...')).toBeEnabled()
    // the Kubernetes ones work: the tab shows Kubernetes lines
    for (const name of ['Namespace', 'Controller', 'Pod']) await expect(page.getByRole('combobox', { name })).toBeEnabled()
})
