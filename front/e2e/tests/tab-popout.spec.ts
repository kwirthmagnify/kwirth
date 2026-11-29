import { test, expect } from './fixtures'
import { Page } from '@playwright/test'
import { pickCombo, pickLastCombo, dismissOpenDialogs, CARGA } from './helpers'

/*
    A tab in a window of its own (plans/completed/tab-popout).

    What this defends:
      · 'Pop out' (tab menu → Tab) opens a window with only the channel's content and a minimal bar (tab, cluster,
        Pop in); in the main window the tab is marked and its place says where it is (D2, D5);
      · the channel is the SAME, alive: started from its window it receives there — Magnify, which embeds other
        channels, loads and runs in it (D1, D4);
      · Pop in — the button or the window's own close — brings it back (D6); a channel that embeds others comes back
        restarted and running (D10);
      · with nothing out, the tab menu only gains 'Pop out', enabled (the "nothing changes" requirement).

    NON-destructive: it works on tabs of its OWN and removes them at the end.
*/

test.describe.configure({ mode: 'serial' })

test.describe('Tabs in a window of their own', () => {
    let page: Page

    // Cluster view on inCluster, the given channel, ADD: the new tab is the selected one
    const addTab = async (channel: string) => {
        await dismissOpenDialogs(page)
        await pickCombo(page, 0, 'inCluster')
        await page.waitForTimeout(600)
        await pickCombo(page, 1, 'cluster')
        await page.waitForTimeout(600)
        await pickLastCombo(page, channel)
        await page.getByRole('button', { name: 'ADD' }).click()
        await page.waitForTimeout(2500)
        await dismissOpenDialogs(page)
    }

    // The selected tab's menu, with its Tab submenu open
    const openTabMenu = async () => {
        await page.getByRole('tab', { selected: true }).getByRole('button').click()
        await page.getByRole('menuitem', { name: 'Tab' }).click()
    }

    const popOut = async (): Promise<Page> => {
        await openTabMenu()
        const [popup] = await Promise.all([
            page.context().waitForEvent('page'),
            page.getByRole('menuitem', { name: 'Pop out' }).click()
        ])
        await popup.waitForLoadState('domcontentloaded')
        await expect(popup.getByTestId('popout-popin')).toBeVisible({ timeout: CARGA })
        return popup
    }

    const removeSelectedTab = async () => {
        await dismissOpenDialogs(page)
        await openTabMenu()
        await page.getByRole('menuitem', { name: 'Remove' }).click()
        await page.waitForTimeout(800)
    }

    test.beforeAll(async ({ kwirth }) => { page = kwirth })

    test('with nothing out, the tab menu only gains Pop out, enabled', async () => {
        await addTab('topology')
        await openTabMenu()
        await expect(page.getByRole('menuitem', { name: 'Pop out' })).toBeEnabled()
        await page.keyboard.press('Escape')
        await expect(page.getByTestId('popout-placeholder')).toHaveCount(0)
    })

    test('Pop out shows the channel alone in its window; the main window says where it is; Pop in brings it back', async () => {
        const popup = await popOut()
        // the minimal bar: which tab, which cluster
        await expect(popup.getByText('inCluster', { exact: true })).toBeVisible()
        await expect(popup.getByText('Topology', { exact: true })).toBeVisible({ timeout: CARGA })
        // the main window: the place of the tab says where it is, and Pop out is disabled while it is out
        await expect(page.getByTestId('popout-placeholder')).toBeVisible()
        await openTabMenu()
        await expect(page.getByRole('menuitem', { name: 'Pop out' })).toBeDisabled()
        await page.keyboard.press('Escape')

        await popup.getByTestId('popout-popin').click()
        await expect.poll(() => popup.isClosed(), { timeout: CARGA }).toBe(true)
        await expect(page.getByTestId('popout-placeholder')).toHaveCount(0)
        await expect(page.getByText('Topology', { exact: true })).toBeVisible()
    })

    test('closing the window with its own close is a Pop in (D6)', async () => {
        const popup = await popOut()
        await expect(page.getByTestId('popout-placeholder')).toBeVisible()
        await popup.close({ runBeforeUnload: true })
        await expect(page.getByTestId('popout-placeholder')).toHaveCount(0, { timeout: CARGA })
        await removeSelectedTab()
    })

    test('Magnify runs in its window, started from there, and comes back restarted and running (D10)', async () => {
        await addTab('magnify')
        const popup = await popOut()
        // the plugin loads in the new window first: its not-started screen, and Start from THERE
        const start = popup.getByRole('button', { name: /^start$/i })
        await expect(start).toBeVisible({ timeout: CARGA })
        await start.click()
        // its own content, alive in the new window: the overview with the cluster's data
        await expect(popup.getByText('Overview', { exact: true }).first()).toBeVisible({ timeout: CARGA })
        await expect(popup.getByText('Platform:', { exact: false }).first()).toBeVisible({ timeout: CARGA })

        await popup.getByTestId('popout-popin').click()
        await expect.poll(() => popup.isClosed(), { timeout: CARGA }).toBe(true)
        await expect(page.getByText('Overview', { exact: true }).first()).toBeVisible({ timeout: CARGA })
        await expect(page.getByText('Platform:', { exact: false }).first()).toBeVisible({ timeout: CARGA })
        await removeSelectedTab()
    })
})
