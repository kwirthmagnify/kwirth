import { test, expect } from '@playwright/test'
import { login, dismissOpenDialogs, pickCombo, pickLastCombo, GUIDE_MEDIA, CARGA } from './helpers'

/*
    Screenshot of Magnify's About with its two versions, the application's and the connected Kwirth's
    (docs/<version>/guide/extensions/plugins/magnify, 'Two versions in About').

        npx playwright test --config playwright.capture.config.ts tests/capture-magnify-about.spec.ts

    The second version is only shown when it differs, and in development both are the same Kwirth: the
    version that /config/info answers is replaced by an older one, in the browser alone.
    It works on a tab of its own and removes it at the end.
*/

const CONNECTED_VERSION = '0.6.140'

test('capture About with two versions (dark)', async ({ page }) => {
    test.setTimeout(120000)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript(() => { try { localStorage.setItem('kwirth.mode', 'dark') } catch { /* */ } })
    await page.route(/\/config\/info(\?|$)/, async route => {
        const response = await route.fetch()
        await route.fulfill({ response, json: { ...await response.json(), version: CONNECTED_VERSION } })
    })
    await login(page)
    await dismissOpenDialogs(page)
    await pickCombo(page, 0, 'inCluster')
    await page.waitForTimeout(600)
    await pickCombo(page, 1, 'cluster')
    await page.waitForTimeout(600)
    await pickLastCombo(page, 'magnify')
    await page.getByRole('button', { name: 'ADD' }).click()
    await page.waitForTimeout(2500)
    await dismissOpenDialogs(page)

    try {
        const start = page.getByRole('button', { name: /^start$/i })
        await expect(start).toBeVisible({ timeout: CARGA })
        await start.click()
        await expect(page.getByText('Platform:', { exact: false }).first()).toBeVisible({ timeout: CARGA })
        // Magnify applies its own palette preference when it paints: dark is set afterwards, with Kwirth's switch
        const modeLabel = page.getByRole('banner').getByText(/^(light|dark)$/)
        await page.waitForTimeout(6000)
        await expect.poll(async () => {
            if ((await modeLabel.textContent()) === 'light') await modeLabel.click()
            await page.waitForTimeout(1500)
            return modeLabel.textContent()
        }, { timeout: CARGA }).toBe('dark')
        await page.getByText('Preferences', { exact: true }).first().click()
        await page.getByRole('button', { name: 'About', exact: true }).click()
        const about = page.getByRole('dialog').filter({ hasText: 'About Kwirth' }).last()
        await expect(about.getByText('CONNECTED KWIRTH')).toBeVisible()
        await page.waitForTimeout(1500)   // MUI's animations
        await about.screenshot({ path: `${GUIDE_MEDIA}/channel-magnify-about.png` })
    }
    finally {
        await dismissOpenDialogs(page)
        await page.getByRole('tab', { selected: true }).getByRole('button').click()
        await page.getByRole('menuitem', { name: 'Tab' }).click()
        await page.getByRole('menuitem', { name: 'Remove' }).click()
    }
})
