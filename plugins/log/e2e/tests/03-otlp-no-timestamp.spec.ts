import { test, expect, Page } from '@playwright/test'
import { addLogTab, exportLogs, login, NAMESPACE, realPod, RUN, startLog } from './helpers'

/*
    "Add timestamp to messages" off: an OTLP line has no time to put first, so its marks lead the line. Its own page,
    so the tabs of 01 and 02 cannot get in the way. Non-destructive, as 01.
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

test('without timestamps, an OTLP line starts with its marks', async () => {
    await startLog(page, true, false)
    await expect(page.getByTestId('channel-not-started')).toBeHidden({ timeout: 20000 })
    const text = `${RUN} no time in front`
    const l = page.locator('div').filter({ hasText: text }).filter({ hasNot: page.locator('div div') }).filter({ has: page.getByTestId('log-otlp-mark') }).last()
    /*
        Right after Start the container's stream may not be open yet, and until it is the record belongs to no
        followed container and is dropped (PRD D3). Export again until the line is there.
    */
    await expect(async () => {
        await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: text, severityText: 'ERROR' }])
        await expect(l).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20000 })
    await expect(l).toHaveText(`OTLP[ERROR] ${text}`)
})
