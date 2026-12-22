import { test, expect, Page } from '@playwright/test'
import { exportSpans, exportTraces, newSpanId, newTraceId, openTraces, SVC_DB, SVC_FRONT, SVC_OTHER } from './helpers'

/*
    E2E of Traces, the PRD acceptance criteria against the running dev environment (the otel provider installed).

    ⛔ Non-destructive: it only EXPORTS traces of its own services (e2e-<run>-*), and the tab is started with those
    services as its whitelist, so neither it sees anybody else's traces nor anybody else's tab sees much of it
    beyond a few spans. Nothing is stored anywhere: the provider keeps nothing.

    One page for the whole run (serial + beforeAll): opening the SPA is the slow part.
*/
test.describe.configure({ mode: 'serial' })

let page: Page

const rows = () => page.getByTestId('traces-row')
const rowOf = (root: string) => rows().filter({ hasText: root })
const waterfallRows = () => page.getByTestId('traces-waterfall-row')
const detail = () => page.getByTestId('traces-span-detail')

test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000)
    page = await browser.newPage()
    await openTraces(page)
})

test.afterAll(async () => {
    await page?.goto('about:blank').catch(() => { })
    await page?.close()
})

test('stopped, it says so; Start asks for the services, and they are what it listens to', async () => {
    const notStarted = page.getByTestId('channel-not-started')
    await expect(notStarted).toContainText('Traces')
    await notStarted.getByRole('button', { name: 'Start' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible({ timeout: 10000 })
    const services = dialog.getByLabel('Services')
    await services.fill(SVC_FRONT)
    await services.press('Enter')
    // the last one without Enter: OK takes what is typed too
    await services.fill(SVC_DB)
    await dialog.getByRole('button', { name: 'OK', exact: true }).click()
    await expect(dialog).toBeHidden()
})

test('with nothing exported yet, it says where to export, in http/protobuf', async () => {
    const empty = page.getByTestId('traces-empty')
    await expect(empty).toBeVisible({ timeout: 20000 })
    const url = page.getByTestId('traces-empty-url')
    await expect(url).toContainText('OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf')
    await expect(url).toContainText('/provider/otlp')
})

test('⋮ → Settings shows, read-only, what the applications need to export here', async () => {
    await page.getByTestId('traces-menu').click()
    await page.getByTestId('traces-menu-settings').click()
    const settings = page.getByTestId('traces-settings')
    await expect(settings).toBeVisible()
    const variables = page.getByTestId('traces-settings-variables')
    await expect(variables).toContainText('OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf')
    await expect(variables).toContainText('/provider/otlp')
    // informative: nothing to edit
    await expect(settings.locator('input, textarea')).toHaveCount(0)
    await settings.getByRole('button', { name: 'CLOSE' }).click()
    await expect(settings).toBeHidden()
})

test('a distributed trace shows up live: root, duration, spans, services and the error mark', async () => {
    const traceId = newTraceId()
    const root = newSpanId(), call = newSpanId(), query = newSpanId()
    const base = Date.now()
    await exportSpans(SVC_FRONT, traceId, [
        { spanId: root, name: 'POST /e2e-order', startMs: 0, durMs: 120, attributes: { 'http.route': '/e2e-order' } },
        { spanId: call, parentSpanId: root, name: 'call db', startMs: 10, durMs: 80 }
    ], base)
    await exportSpans(SVC_DB, traceId, [
        { spanId: query, parentSpanId: call, name: 'SELECT orders', startMs: 20, durMs: 60, error: 'deadlock detected', attributes: { 'db.statement': 'select * from orders' }, event: 'retry' }
    ], base)
    const row = rowOf('POST /e2e-order')
    await expect(row).toHaveCount(1, { timeout: 15000 })
    await expect(row).toContainText('120 ms')
    await expect(row).toContainText(SVC_FRONT)
    await expect(row).toContainText(SVC_DB)
    await expect(row.getByTestId('traces-row-error')).toBeVisible()
    await expect(row.locator('td').nth(3)).toHaveText('3')
})

test('the waterfall nests the spans across services, and a span opens its detail', async () => {
    await rowOf('POST /e2e-order').click()
    await expect(waterfallRows()).toHaveCount(3)
    await expect(waterfallRows().nth(0)).toContainText('POST /e2e-order')
    await expect(waterfallRows().nth(1)).toContainText('call db')
    await expect(waterfallRows().nth(2)).toContainText('SELECT orders')
    // the root is picked on opening the trace
    await expect(detail()).toContainText('POST /e2e-order')
    await waterfallRows().nth(2).click()
    await expect(detail()).toContainText('SELECT orders')
    await expect(detail()).toContainText('error: deadlock detected')
    await expect(detail()).toContainText(SVC_DB)
    await expect(page.getByTestId('traces-span-attributes')).toContainText('select * from orders')
    await expect(page.getByTestId('traces-span-events')).toContainText('retry')
    await expect(page.getByTestId('traces-span-resource')).toContainText(`${SVC_DB}-pod`)
})

test('collapsing a span hides its descendants', async () => {
    await waterfallRows().nth(0).getByRole('button').click()
    await expect(waterfallRows()).toHaveCount(1)
    await waterfallRows().nth(0).getByRole('button').click()
    await expect(waterfallRows()).toHaveCount(3)
})

test('a span whose parent has not arrived waits as (no root) and finds its place when the parent comes', async () => {
    const traceId = newTraceId()
    const root = newSpanId(), child = newSpanId()
    const base = Date.now()
    await exportSpans(SVC_DB, traceId, [{ spanId: child, parentSpanId: root, name: 'late child', startMs: 5, durMs: 10 }], base)
    const orphan = rows().filter({ hasText: '(no root)' })
    await expect(orphan).toHaveCount(1, { timeout: 15000 })
    await orphan.click()
    await expect(waterfallRows()).toHaveCount(1)
    await exportSpans(SVC_FRONT, traceId, [{ spanId: root, name: 'GET /e2e-late', startMs: 0, durMs: 30 }], base)
    await expect(rowOf('GET /e2e-late')).toHaveCount(1, { timeout: 15000 })
    await expect(rows().filter({ hasText: '(no root)' })).toHaveCount(0)
    await expect(waterfallRows()).toHaveCount(2)
    await expect(waterfallRows().nth(0)).toContainText('GET /e2e-late')
    await expect(waterfallRows().nth(1)).toContainText('late child')
})

test('a service out of the start list never reaches the tab', async () => {
    await exportSpans(SVC_OTHER, newTraceId(), [{ spanId: newSpanId(), name: 'GET /e2e-not-mine', startMs: 0, durMs: 5 }])
    // a marker after it, from a listed service: once the marker is on screen, the other had its chance
    await exportSpans(SVC_FRONT, newTraceId(), [{ spanId: newSpanId(), name: 'GET /e2e-marker', startMs: 0, durMs: 400 }])
    await expect(rowOf('GET /e2e-marker')).toHaveCount(1, { timeout: 15000 })
    await expect(rowOf('GET /e2e-not-mine')).toHaveCount(0)
})

test('filters: errors only, minimum duration and text', async () => {
    await expect(rows()).toHaveCount(3)
    const errors = page.getByTestId('traces-filter-errors')
    await errors.click()
    await expect(rows()).toHaveCount(1)
    await expect(rows().first()).toContainText('POST /e2e-order')
    await errors.click()
    await expect(rows()).toHaveCount(3)

    const min = page.getByTestId('traces-filter-min')
    await min.fill('300')
    await expect(rows()).toHaveCount(1)
    await expect(rows().first()).toContainText('GET /e2e-marker')
    await min.fill('')
    await expect(rows()).toHaveCount(3)

    const text = page.getByTestId('traces-toolbar-filter')
    await text.fill('deadlock')
    await expect(rows()).toHaveCount(1)
    await text.fill('select * from')
    await expect(rows()).toHaveCount(1)
    await text.fill('')
    await expect(rows()).toHaveCount(3)
})

test('pause freezes the screen and counts what arrives; resume shows it', async () => {
    const pause = page.getByTestId('traces-pause')
    await pause.click()
    await expect(pause).toHaveText(/Resume/)
    await exportSpans(SVC_FRONT, newTraceId(), [{ spanId: newSpanId(), name: 'GET /e2e-while-paused', startMs: 0, durMs: 5 }])
    await expect(pause).toHaveText('Resume (1)', { timeout: 15000 })
    await expect(rowOf('GET /e2e-while-paused')).toHaveCount(0)
    await pause.click()
    await expect(pause).toHaveText('Pause')
    await expect(rowOf('GET /e2e-while-paused')).toHaveCount(1)
})

test('clear empties the screen and it keeps receiving', async () => {
    await page.getByTestId('traces-clear').click()
    await expect(page.getByTestId('traces-empty')).toBeVisible()
    await exportSpans(SVC_FRONT, newTraceId(), [{ spanId: newSpanId(), name: 'GET /e2e-after-clear', startMs: 0, durMs: 5 }])
    await expect(rowOf('GET /e2e-after-clear')).toHaveCount(1, { timeout: 15000 })
    await expect(rows()).toHaveCount(1)
})

test('past 1000 traces it keeps the last 1000 and still answers', async () => {
    const spans = Array.from({ length: 1100 }, (_, i) => ({ traceId: newTraceId(), spanId: newSpanId(), name: `GET /e2e-burst-${i}`, startMs: i, durMs: 3 }))
    await exportTraces(SVC_FRONT, spans)
    await expect(page.getByTestId('traces-toolbar-count')).toContainText('1000 rows', { timeout: 20000 })
    // the newest stayed, the oldest went (the trace of the previous test among them)
    await expect(rowOf('GET /e2e-burst-1099')).toHaveCount(1)
    await expect(rowOf('GET /e2e-after-clear')).toHaveCount(0)
    // and it still answers: the text box finds one among the thousand at once
    await page.getByTestId('traces-toolbar-filter').fill('e2e-burst-1050')
    await expect(rows()).toHaveCount(1, { timeout: 3000 })
    await page.getByTestId('traces-toolbar-filter').fill('')
})
