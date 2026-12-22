import { test, expect, Page } from '@playwright/test'
import { exportSpans, ISpanSpec, newSpanId, newTraceId, openTraces } from './helpers'

/*
    Image capture for the guide (docs/0.6.31/_media/guide/channel-traces*.png). It runs against the live dev
    environment. It is NOT an assertion test: it exports a realistic shop (frontend → cart, payments) and takes
    screenshots of the tab. The tab is started with those three services only, so nothing else on screen.

    Named zz- so that it runs last. trace/screenshot/video 'off' and a goto('about:blank') at the end: the SPA
    leaves a WebSocket open and, with the trace on, the teardown hangs.
*/
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 900 } })

const IMG = '../../../docs/0.6.31/_media/guide'   // relative to plugins/traces/e2e (Playwright's cwd)
const SERVICES = ['frontend', 'cart', 'payments']

const settle = (page: Page): Promise<void> => page.waitForTimeout(900)

// One shop request across the three services; every 5th fails in the database, every 7th is slow.
const shopRequest = async (n: number, base: number): Promise<void> => {
    const traceId = newTraceId()
    const fail = n % 5 === 0
    const slow = n % 7 === 0
    const route = ['/checkout', '/cart', '/orders'][n % 3]
    const ids = { root: newSpanId(), cart: newSpanId(), cartSrv: newSpanId(), redis: newSpanId(), pay: newSpanId(), paySrv: newSpanId(), db: newSpanId() }
    const front: ISpanSpec[] = [
        { spanId: ids.root, name: `POST ${route}`, startMs: 0, durMs: slow ? 1800 : 240, attributes: { 'http.route': route, 'http.method': 'POST', 'http.status_code': fail ? 500 : 200 }, ...(fail ? { error: 'charge failed' } : {}) },
        { spanId: ids.cart, parentSpanId: ids.root, name: 'GET cart', startMs: 5, durMs: 40 },
        { spanId: ids.pay, parentSpanId: ids.root, name: 'POST payments', startMs: 60, durMs: slow ? 1700 : 160 }
    ]
    const cart: ISpanSpec[] = [
        { spanId: ids.cartSrv, parentSpanId: ids.cart, name: 'GET /cart/:id', startMs: 8, durMs: 34, attributes: { 'cart.items': 3 } },
        { spanId: ids.redis, parentSpanId: ids.cartSrv, name: 'redis GET', startMs: 10, durMs: 2, attributes: { 'db.system': 'redis' } }
    ]
    const payments: ISpanSpec[] = [
        { spanId: ids.paySrv, parentSpanId: ids.pay, name: 'POST /charge', startMs: 65, durMs: slow ? 1690 : 150, attributes: { 'payment.method': 'card' }, event: 'card authorized', ...(fail ? { error: 'charge failed' } : {}) },
        { spanId: ids.db, parentSpanId: ids.paySrv, name: 'INSERT payments', startMs: 80, durMs: slow ? 1600 : 60, attributes: { 'db.system': 'postgresql', 'db.statement': 'insert into payments values ($1, $2)' }, ...(fail ? { error: 'deadlock detected', event: 'exception' } : {}) }
    ]
    await exportSpans('frontend', traceId, front, base)
    await exportSpans('cart', traceId, cart, base)
    await exportSpans('payments', traceId, payments, base)
}

test('capture: traces guide images', async ({ page }) => {
    test.setTimeout(240_000)
    await page.addInitScript(() => { try { localStorage.setItem('kwirth.mode', 'dark') } catch { /* noop */ } })
    await openTraces(page)

    await page.getByTestId('channel-not-started').getByRole('button', { name: 'Start' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10000 })
    const services = dialog.getByLabel('Services')
    for (const s of SERVICES) { await services.fill(s); await services.press('Enter') }
    await settle(page)
    await dialog.screenshot({ path: `${IMG}/channel-traces-setup.png` })
    await dialog.getByRole('button', { name: 'OK', exact: true }).click()

    // the empty screen: where to export
    await expect(page.getByTestId('traces-empty')).toBeVisible({ timeout: 20000 })
    await settle(page)
    await page.getByTestId('traces-tab').screenshot({ path: `${IMG}/channel-traces-empty.png` })

    // the shop, a request every 2 s of its time, the last one a failure
    const now = Date.now()
    for (let n = 1; n <= 15; n++) await shopRequest(n, now - (15 - n) * 2000)
    await expect(page.getByTestId('traces-row')).toHaveCount(15, { timeout: 20000 })
    const failed = page.getByTestId('traces-row').filter({ has: page.getByTestId('traces-row-error') }).first()
    await failed.click()
    await page.getByTestId('traces-waterfall-row').filter({ hasText: 'INSERT payments' }).click()
    await settle(page)
    await page.getByTestId('traces-tab').screenshot({ path: `${IMG}/channel-traces.png` })

    await page.goto('about:blank')
})
