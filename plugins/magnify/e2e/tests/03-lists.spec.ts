import { test, expect, Page, Locator } from '@playwright/test'
import { login, openMagnify } from './helpers'

/**
 * The object lists (the table on the right of the explorer): every one is configurable (columns resizable,
 * shown and hidden from the header's selector), sorts on the columns whose value is text, and has no column
 * that is always empty. Read-only: it creates nothing.
 */
test.describe.configure({ mode: 'serial' })
test.use({ trace: 'off', screenshot: 'off', video: 'off' })

let page: Page

const folder = (title: string): Locator => page.locator(`.sb-folder-name[title="${title}"]`).filter({ visible: true }).first()
const open = async (...path: string[]): Promise<void> => { for (const title of path) await folder(title).click() }
const header = (text: string): Locator => page.locator('.files-header .column-header-divider').filter({ hasText: new RegExp(`^${text}`) }).filter({ visible: true }).first()
const row = (name: string): Locator => page.locator('.file-item-container').filter({ hasText: name }).filter({ visible: true }).first()

test.beforeAll(async ({ browser }) => {
    page = await browser.newPage()
    await page.setViewportSize({ width: 1600, height: 1000 })
    await login(page)
    await openMagnify(page)
    await expect(page.getByRole('button', { name: 'MORE EVENTS' })).toBeVisible({ timeout: 60000 })
})

test.afterAll(async () => {
    await page?.goto('about:blank').catch(() => { })
    await page?.context().close().catch(() => { })
})

test('🔴 Namespace: the Labels column has the labels (it was always empty)', async () => {
    await open('Cluster', 'Namespaces')
    // every namespace carries kubernetes.io/metadata.name=<its name>
    await expect(row('kube-system')).toContainText('kubernetes.io/metadata.name=kube-system', { timeout: 30000 })
})

test('a list other than Pods is configurable: its header has the column selector, which hides and shows a column', async () => {
    // Namespaces is open (previous test)
    const selector = page.locator('.files-header span.column-header').filter({ visible: true }).first()
    await expect(selector).toBeVisible()
    await selector.locator('svg').click()
    const menu = page.locator('.category-view[role="dropdown"]').filter({ visible: true })
    await menu.getByRole('menuitem', { name: 'Labels' }).click()
    await expect(header('Labels')).toHaveCount(0)
    await selector.locator('svg').click()
    await menu.getByRole('menuitem', { name: 'Labels' }).click()
    await expect(header('Labels')).toBeVisible()
})

test('Config Maps sort by Keys (a text column that did not sort)', async () => {
    await open('Config', 'Config Maps')
    await expect(row('kube-root-ca.crt')).toBeVisible({ timeout: 30000 })
    await header('Keys').click()
    await expect(header('Keys')).toContainText(/[▲▼]/)
})

test('a column of a list other than Pods is taken away with its x, the namespace has none, and the selector brings it back', async () => {
    // Config Maps is open (previous test)
    const cross = (text: string): Locator => header(text).locator('span').filter({ hasText: /^x$/ })
    await expect(cross('Namespace')).toHaveCount(0)
    await cross('Keys').click()
    await expect(header('Keys')).toHaveCount(0)
    const selector = page.locator('.files-header span.column-header').filter({ visible: true }).first()
    await selector.locator('svg').click()
    await page.locator('.category-view[role="dropdown"]').filter({ visible: true }).getByRole('menuitem', { name: 'Keys' }).click()
    await expect(header('Keys')).toBeVisible()
})
