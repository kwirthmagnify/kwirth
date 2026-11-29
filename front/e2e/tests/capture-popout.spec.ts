import { test, expect, Page } from '@playwright/test'
import { login, dismissOpenDialogs, pickCombo, pickLastCombo, GUIDE_MEDIA, capturePedida, CARGA } from './helpers'

/*
    Screenshots of 'A tab in a window of its own' (docs/<version>/guide/user/05-channels): a Magnify tab running in
    its own window, and the main window with the tab marked and its place saying where it is. Run by hand:
        CAPTURES=1 npx playwright test tests/capture-popout.spec.ts
    It works on a tab of its own and removes it at the end.
*/

const MEDIA = GUIDE_MEDIA

const openTabMenu = async (page: Page) => {
    await page.getByRole('tab', { selected: true }).getByRole('button').click()
    await page.getByRole('menuitem', { name: 'Tab' }).click()
}

test('capture the pop-out guide (dark)', async ({ page }) => {
    test.setTimeout(180000)
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.addInitScript(() => { try { localStorage.setItem('kwirth.mode', 'dark') } catch { /* */ } })
    await login(page)
    await page.addStyleTag({ content: '.MuiSnackbar-root { display: none !important; }' })
    await dismissOpenDialogs(page)
    await pickCombo(page, 0, 'inCluster')
    await page.waitForTimeout(600)
    await pickCombo(page, 1, 'cluster')
    await page.waitForTimeout(600)
    await pickLastCombo(page, 'magnify')
    await page.getByRole('button', { name: 'ADD' }).click()
    await page.waitForTimeout(2500)
    await dismissOpenDialogs(page)
    /*
        The user's saved mode arrives some seconds after the login and wins over localStorage: dark is set here,
        through Kwirth's own switch (its label, as with every MUI Switch), and the pop-out window follows it.
    */
    const modeLabel = page.getByRole('banner').getByText(/^(light|dark)$/)
    await page.waitForTimeout(8000)
    await expect.poll(async () => {
        if ((await modeLabel.textContent()) === 'light') await modeLabel.click()
        await page.waitForTimeout(1500)
        return modeLabel.textContent()
    }, { timeout: CARGA }).toBe('dark')

    try {
        await openTabMenu(page)
        const [popup] = await Promise.all([
            page.context().waitForEvent('page'),
            page.getByRole('menuitem', { name: 'Pop out' }).click()
        ])
        await popup.waitForLoadState('domcontentloaded')
        await popup.setViewportSize({ width: 1280, height: 760 })
        await popup.addStyleTag({ content: '.MuiSnackbar-root { display: none !important; }' })
        const start = popup.getByRole('button', { name: /^start$/i })
        await expect(start).toBeVisible({ timeout: CARGA })
        await start.click()
        await expect(popup.getByText('Platform:', { exact: false }).first()).toBeVisible({ timeout: CARGA })
        await popup.waitForTimeout(4000)
        // Magnify applies its own palette preference to Kwirth when it paints: dark again, which the window follows
        await expect.poll(async () => {
            if ((await modeLabel.textContent()) === 'light') await modeLabel.click()
            await page.waitForTimeout(1500)
            return popup.evaluate(() => localStorage.getItem('kwirth.mode'))
        }, { timeout: CARGA }).toBe('dark')
        await popup.mouse.move(0, 0)
        await popup.waitForTimeout(1500)
        if (capturePedida('tab-popout-window')) await popup.screenshot({ path: `${MEDIA}/tab-popout-window.png` })

        await page.mouse.move(0, 0)
        await page.waitForTimeout(800)
        if (capturePedida('tab-popout-main')) await page.screenshot({ path: `${MEDIA}/tab-popout-main.png` })

        await popup.getByTestId('popout-popin').click()
        await expect.poll(() => popup.isClosed(), { timeout: CARGA }).toBe(true)
    }
    finally {
        await dismissOpenDialogs(page)
        await openTabMenu(page)
        await page.getByRole('menuitem', { name: 'Remove' }).click()
    }
})
