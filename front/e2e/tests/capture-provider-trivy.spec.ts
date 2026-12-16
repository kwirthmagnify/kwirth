import { test, expect } from '@playwright/test'
import { login, clickExtensionMenuItem, configureCogOf, dismissOpenDialogs, GUIDE_MEDIA } from './helpers'

/*
    Regenerates the screenshot of the Trivy provider's dialog (the operator's status and its buttons) for
    the guide.

    Excluded from the normal run, like every capture-*: it overwrites the guide's images.

        npx playwright test --config playwright.capture.config.ts tests/capture-provider-trivy.spec.ts

    NON-destructive: it opens the dialog, waits for the status and closes. It never presses INSTALL,
    UPGRADE or REMOVE, which act on the whole cluster.
*/
test('capture the Trivy operator dialog (dark)', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('kwirth.mode', 'dark') } catch { /* */ } })
    await login(page)
    await dismissOpenDialogs(page)

    await clickExtensionMenuItem(page, 'Providers')
    const manager = page.getByRole('dialog').filter({ hasText: /Manage providers/i })
    await manager.waitFor({ timeout: 10000 })
    await configureCogOf(manager, /trivy/i).click()

    const dialog = page.getByRole('dialog').filter({ hasText: 'Trivy Operator' }).last()
    await expect(dialog.getByText('Status:')).toBeVisible({ timeout: 15000 })
    // The status is read from the cluster: without it the picture would show a spinner
    await expect(dialog.getByRole('progressbar')).toHaveCount(0, { timeout: 30000 })
    await page.waitForTimeout(1500)   // MUI's animations
    await dialog.screenshot({ path: `${GUIDE_MEDIA}/provider-config-trivy.png` })
    await dialog.getByRole('button', { name: 'CLOSE' }).click()
})
