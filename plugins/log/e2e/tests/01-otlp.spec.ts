import { test, expect, Page } from '@playwright/test'
import { addLogTab, exportLogs, login, NAMESPACE, realPod, RUN, startLog } from './helpers'

/*
    E2E of the OTLP logs in the Log channel (plans/completed/otlp-logs), the PRD acceptance criteria against the running dev
    environment (the otel provider installed).

    ⛔ Non-destructive: it only EXPORTS log records to the provider, carrying the k8s attributes of the coredns pod (as
    an application in that pod would), and only reads the pod's name. Nothing is done to the pod and nothing is
    stored: the provider keeps nothing. Every text carries the run id, so nothing else ever counts.

    One page for the whole run (serial + beforeAll): opening the SPA is the slow part.
*/
test.describe.configure({ mode: 'serial' })

let page: Page
const target = realPod()

// A line of the tab by its text, and the marks drawn in front of it.
const line = (text: string) => page.locator('div').filter({ hasText: text }).filter({ hasNot: page.locator('div div') }).last()
const otlpLine = (text: string) => line(text).filter({ has: page.getByTestId('log-otlp-mark') })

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

test('the start dialog offers the OpenTelemetry logs, on by default', async () => {
    await startLog(page, true)
    await expect(page.getByTestId('channel-not-started')).toBeHidden({ timeout: 20000 })
})

test('an OTLP log of a followed container shows up live, marked OTLP and with its severity', async () => {
    const text = `${RUN} payment failed: card declined`
    const l = otlpLine(text)
    /*
        The first export after Start: the container's stream may not be open yet, and until it is the record belongs
        to no followed container and is dropped (PRD D3). Export again until the line is there.
    */
    await expect(async () => {
        await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: text, severityNumber: 17, severityText: 'ERROR' }])
        await expect(l).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20000 })
    await expect(l.getByTestId('log-otlp-severity')).toHaveText('[ERROR] ')
    // with timestamps (the default) the time goes first, as in a stdout line, and the marks after it
    await expect(l).toHaveText(new RegExp(`^\\d{4}-\\d{2}-\\d{2}T\\S+ OTLP\\[ERROR\\] ${text}$`))
})

test('the severity comes from its number when there is no text; a body of several lines stays one line', async () => {
    const text = `${RUN} queue almost full`
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [
        { body: text, severityNumber: 13 },
        { body: `${RUN} first\nsecond`, severityNumber: 9 }
    ])
    await expect(otlpLine(text).getByTestId('log-otlp-severity')).toHaveText('[WARN] ', { timeout: 15000 })
    await expect(otlpLine(`${RUN} first ⏎ second`)).toBeVisible()
})

test('OTLP is not Kubernetes (D15): a log of a pod nobody follows, or with no k8s attributes at all, reaches the tab', async () => {
    const ghost = `${RUN} from a pod nobody follows`
    const orphan = `${RUN} with no k8s attributes`
    const noContainer = `${RUN} no container attribute`
    await exportLogs({ namespace: NAMESPACE, pod: `e2e-${RUN}-ghost`, container: 'x' }, [{ body: ghost }])
    await exportLogs({}, [{ body: orphan }])
    await exportLogs({ namespace: NAMESPACE, pod: target.pod }, [{ body: noContainer, severityText: 'INFO' }])
    for (const t of [ghost, orphan, noContainer]) await expect(otlpLine(t)).toBeVisible({ timeout: 15000 })
})

test('the OpenTelemetry filters: source, severity (normalized), service and trace id', async () => {
    const error = `${RUN} filter error`
    const warning = `${RUN} filter warning`
    const info = `${RUN} filter info`
    const payments = `${RUN} from payments`
    const traceId = '5b8efff798038103d269b633813fc60c'
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [
        { body: error, severityText: 'ERROR', traceId },
        { body: warning, severityText: 'WARNING' },
        { body: info, severityText: 'INFO' }
    ])
    await exportLogs({ service: `e2e-${RUN}-payments` }, [{ body: payments, severityText: 'INFO' }])
    for (const t of [error, warning, info, payments]) await expect(otlpLine(t)).toBeVisible({ timeout: 15000 })
    const shown = async (visible: string[], hidden: string[]) => {
        for (const t of visible) await expect(otlpLine(t)).toBeVisible()
        for (const t of hidden) await expect(page.getByText(t)).toHaveCount(0)
    }
    const rows = page.locator('pre > div').filter({ hasText: /\S/ })
    const mark = page.getByTestId('log-otlp-mark')

    const source = page.getByRole('combobox', { name: 'Source' })
    const severity = page.getByRole('combobox', { name: 'Severity' })
    const trace = page.getByRole('textbox', { name: 'Trace ID' })
    const service = page.getByRole('combobox', { name: 'Service' })
    const kube = ['Namespace', 'Controller', 'Pod'].map(name => page.getByRole('combobox', { name }))
    for (const c of [source, severity, service, trace, ...kube]) await expect(c).toBeEnabled()
    await expect(page.getByRole('textbox', { name: 'Attribute' })).toHaveCount(0)

    // sources, ticked like the severities: both at the start; only OpenTelemetry hides the stdout lines, only
    // Kubernetes the OTLP ones, none of them everything
    const sources = async (toggle: string[], expected: string) => {
        await source.click()
        for (const s of toggle) await page.getByRole('option', { name: s, exact: true }).click()
        await page.keyboard.press('Escape')
        await expect(source).toHaveText(expected)
    }
    await expect(source).toHaveText('All sources')
    await expect(rows.filter({ hasNot: mark }).first()).toBeVisible()
    await sources(['Kubernetes'], 'OpenTelemetry')
    await expect(rows.filter({ hasNot: mark })).toHaveCount(0)
    await shown([error, warning, info], [])
    // not showing Kubernetes lines: their filters are disabled
    for (const c of kube) await expect(c).toBeDisabled()
    await sources(['Kubernetes', 'OpenTelemetry'], 'Kubernetes')
    await expect(mark).toHaveCount(0)
    await expect(rows.first()).toBeVisible()
    // not showing OTLP lines: theirs are
    for (const c of [severity, service, trace]) await expect(c).toBeDisabled()
    for (const c of kube) await expect(c).toBeEnabled()
    await sources(['Kubernetes'], 'No source')
    await expect(rows).toHaveCount(0)
    await sources(['Kubernetes', 'OpenTelemetry'], 'All sources')
    await shown([error, warning, info], [])
    await expect(rows.filter({ hasNot: mark }).first()).toBeVisible()

    // severity: WARN and ERROR ticked; 'WARNING' is WARN; the stdout lines go
    await severity.click()
    for (const s of ['TRACE', 'DEBUG', 'INFO', 'FATAL']) await page.getByRole('option', { name: s, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(severity).toHaveText('WARN, ERROR')
    await shown([error, warning], [info])
    await expect(rows.filter({ hasNot: mark })).toHaveCount(0)
    await severity.click()
    for (const s of ['TRACE', 'DEBUG', 'INFO', 'FATAL']) await page.getByRole('option', { name: s, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(severity).toHaveText('All severities')
    await shown([error, warning, info], [])

    // trace id: a part of it, case ignored
    await trace.fill('5B8EFFF')
    await shown([error], [warning, info])
    await trace.fill('')

    // service: the services that came, all ticked; unticking one hides it, and the stdout lines go
    await service.click()
    await expect(page.getByRole('option', { name: `e2e-${RUN}-payments`, exact: true })).toBeVisible()
    await page.getByRole('option', { name: `e2e-${RUN}`, exact: true }).click()
    await page.keyboard.press('Escape')
    await shown([payments], [error, warning, info])
    await expect(rows.filter({ hasNot: mark })).toHaveCount(0)
    await service.click()
    await page.getByRole('option', { name: `e2e-${RUN}`, exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(service).toHaveText('All services')
    await shown([error, warning, info, payments], [])
    await expect(rows.filter({ hasNot: mark }).first()).toBeVisible()
})

test('the Kubernetes filters: namespace, controller (the pod\'s, read by the back) and pod', async () => {
    const rows = page.locator('pre > div').filter({ hasText: /\S/ })
    const mark = page.getByTestId('log-otlp-mark')
    const pick = async (name: string, option: string) => {
        await page.getByRole('combobox', { name }).click()
        await page.getByRole('option', { name: option, exact: true }).click()
        await page.keyboard.press('Escape')
    }
    // the values are those of the stdout lines received: whatever kube-system wrote in its last 30 minutes
    const options = async (name: string): Promise<string[]> => {
        await page.getByRole('combobox', { name }).click()
        const texts = await page.getByRole('option').allInnerTexts()
        await page.keyboard.press('Escape')
        return texts.map(t => t.trim())
    }
    expect(await options('Namespace')).toEqual([NAMESPACE])
    expect((await options('Pod')).length).toBeGreaterThan(0)
    // the controllers, read by the back off each pod's owner (a Deployment's pod through its ReplicaSet): Kind/name
    const controllers = (await options('Controller')).filter(c => /^(Deployment|DaemonSet|StatefulSet|ReplicaSet|Job)\/./.test(c))
    expect(controllers.length, 'some pod of kube-system wrote with its controller').toBeGreaterThan(0)

    // unticking a value: only Kubernetes lines remain (like the OTLP filters with stdout), and fewer than before
    const controller = page.getByRole('combobox', { name: 'Controller' })
    const before = await rows.filter({ hasNot: mark }).count()
    await pick('Controller', controllers[0])
    await expect(controller).not.toHaveText('All controllers')
    await expect(mark).toHaveCount(0)
    await expect.poll(() => rows.count()).toBeLessThan(before)
    await pick('Controller', controllers[0])
    await expect(controller).toHaveText('All controllers')
    await expect(mark.first()).toBeVisible()
})

test('the cascade: an unticked namespace disables its controllers and pods; an unticked controller, its pods', async () => {
    const pick = async (name: string, option: string) => {
        await page.getByRole('combobox', { name }).click()
        await page.getByRole('option', { name: option, exact: true }).click()
        await page.keyboard.press('Escape')
    }
    // the options of a list, and which of them are disabled
    const disabled = async (name: string): Promise<{ all: string[], off: string[] }> => {
        await page.getByRole('combobox', { name }).click()
        const all = (await page.getByRole('option').allInnerTexts()).map(t => t.trim())
        const off = (await page.locator('[role="option"][aria-disabled="true"]').allInnerTexts()).map(t => t.trim())
        await page.keyboard.press('Escape')
        return { all, off }
    }
    expect((await disabled('Controller')).off).toEqual([])
    expect((await disabled('Pod')).off).toEqual([])

    // kube-system is the only namespace of the tab: unticked, every controller and every pod are disabled
    await pick('Namespace', NAMESPACE)
    for (const name of ['Controller', 'Pod']) {
        const { all, off } = await disabled(name)
        expect(off, `${name}: all disabled`).toEqual(all)
    }
    await pick('Namespace', NAMESPACE)
    expect((await disabled('Controller')).off).toEqual([])

    // a Deployment or DaemonSet unticked: its pods (named after it) are disabled, the rest are not
    const controller = (await disabled('Controller')).all.find(c => /^(Deployment|DaemonSet)\/./.test(c))
    expect(controller, 'some Deployment or DaemonSet wrote in kube-system').toBeTruthy()
    const owner = controller!.split('/')[1]
    await pick('Controller', controller!)
    const pods = await disabled('Pod')
    expect(pods.off.length).toBeGreaterThan(0)
    for (const p of pods.off) expect(p.startsWith(`${owner}-`), `${p} is a pod of ${controller}`).toBe(true)
    // and the pods of other controllers stay enabled (if kube-system has any writing right now)
    for (const p of pods.all.filter(p => !p.startsWith(`${owner}-`))) expect(pods.off, `${p} is not of ${controller}`).not.toContain(p)
    await pick('Controller', controller!)
    expect((await disabled('Pod')).off).toEqual([])
})

test('⋮ → Settings shows, read-only, what the applications need to export their logs here', async () => {
    await page.getByTestId('log-menu').click()
    await page.getByTestId('log-menu-settings').click()
    const settings = page.getByTestId('log-settings')
    await expect(settings).toBeVisible()
    const variables = page.getByTestId('log-settings-variables')
    await expect(variables).toContainText('OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf')
    await expect(variables).toContainText('/provider/otlp')
    await expect(variables).toContainText('OTEL_RESOURCE_ATTRIBUTES=k8s.namespace.name=$(K8S_NAMESPACE),k8s.pod.name=$(K8S_POD),k8s.container.name=<container>')
    await expect(page.getByTestId('log-settings-attributes')).toContainText('downward API')
    await expect(page.getByTestId('log-settings-note')).toContainText('The OpenTelemetry provider must be installed')
    // informative: nothing to edit
    await expect(settings.locator('input, textarea')).toHaveCount(0)
    await settings.getByRole('button', { name: 'CLOSE' }).click()
    await expect(settings).toBeHidden()
})

test('in full screen the ⋮ becomes the hamburger of the common bar, with a drawer: Settings and the versions', async () => {
    await page.keyboard.press('Control+Shift+Enter')
    const menu = page.getByTestId('log-menu')
    await expect(menu).toHaveCount(1)
    await menu.click()
    const drawer = page.getByTestId('log-drawer')
    await expect(drawer).toBeVisible()
    await expect(page.getByTestId('log-drawer-versions')).toContainText(/^Log v\d+\.\d+\.\d+/)
    await drawer.getByTestId('log-menu-settings').click()
    await expect(page.getByTestId('log-settings')).toBeVisible()
    await page.getByTestId('log-settings').getByRole('button', { name: 'CLOSE' }).click()
    await expect(page.getByTestId('log-settings')).toBeHidden()
    await page.keyboard.press('Control+Shift+Enter')
    await expect(page.getByTestId('log-drawer')).toHaveCount(0)
    await expect(menu).toBeVisible()        // back in the tab, the ⋮ at the end of its bar
})

test('the counters: icon and number only, three groups covering every line, each line in one', async () => {
    const count = async (id: string) => Number((await page.getByTestId(id).innerText()).trim())
    await expect(page.getByTestId('log-count-info')).toHaveText(/^\s*\d+$/)
    // the total, left of everything, is exactly the three counters added up
    await expect(page.getByTestId('log-count-lines')).toHaveText(/^Lines:\s\d+$/)
    // read in one go: lines keep arriving, and four reads one after another could catch different moments
    const [total, info, warning, error] = await page.evaluate(() =>
        ['log-count-lines', 'log-count-info', 'log-count-warning', 'log-count-error'].map(id => Number((document.querySelector(`[data-testid="${id}"]`) as HTMLElement).innerText.replace('Lines:', '').trim())))
    expect(info + warning + error).toBe(total)
    const errors = await count('log-count-error')
    await exportLogs({ namespace: NAMESPACE, pod: target.pod, container: target.container }, [{ body: `${RUN} one more error`, severityText: 'FATAL' }])
    await expect.poll(() => count('log-count-error'), { timeout: 15000 }).toBe(errors + 1)
})
