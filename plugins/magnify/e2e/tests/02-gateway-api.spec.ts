import { test, expect, Page, Locator } from '@playwright/test'
import { execFileSync } from 'child_process'
import { login, openMagnify } from './helpers'

/**
 * Gateway API in Magnify (plans/magnify-gateway-api): its ten standard kinds live in Network, live, with
 * their columns, details and links.
 *
 * It installs what it needs and leaves the cluster as it found it:
 * - the Gateway API CRDs (standard channel): installed only if they are not there, and removed in afterAll
 *   only if it installed them. If it installs them, it first checks the "not installed" notice (PRD D4).
 * - its objects: in its own namespace (e2e-gwapi) plus one GatewayClass (e2e-gwapi-class), created with
 *   kubectl and deleted in afterAll.
 *
 * 🔴 The creation templates are NOT applied: they create 'sample-*' objects in 'default', and a server-side
 * apply over one of the user's with the same name would change it. Only that the editor opens with the
 * template is checked.
 *
 * It uses the kubeconfig's current context, which is the one the dev back uses.
 */
test.describe.configure({ mode: 'serial' })
test.use({ trace: 'off', screenshot: 'off', video: 'off' })

const GATEWAY_API_VERSION = 'v1.7.1'
const CRDS_URL = `https://github.com/kubernetes-sigs/gateway-api/releases/download/${GATEWAY_API_VERSION}/standard-install.yaml`
const NS = 'e2e-gwapi'
const CLASS = 'e2e-gwapi-class'

const kubectl = (args: string[], input?: string): string =>
    execFileSync('kubectl', args, { encoding: 'utf8', input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] })
const exists = (args: string[]): boolean => { try { kubectl(args); return true } catch { return false } }

const OBJECTS = `
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: e2e-gw
  namespace: ${NS}
spec:
  gatewayClassName: ${CLASS}
  listeners:
    - name: http
      protocol: HTTP
      port: 80
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: e2e-httproute
  namespace: ${NS}
spec:
  parentRefs:
    - name: e2e-gw
  hostnames:
    - e2e.example.com
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /e2e
      backendRefs:
        - name: e2e-svc
          port: 8080
---
apiVersion: gateway.networking.k8s.io/v1
kind: TCPRoute
metadata:
  name: e2e-tcproute
  namespace: ${NS}
spec:
  parentRefs:
    - name: e2e-gw
  rules:
    - backendRefs:
        - name: e2e-svc
          port: 5432
`
const GATEWAY_CLASS = `
apiVersion: gateway.networking.k8s.io/v1
kind: GatewayClass
metadata:
  name: ${CLASS}
spec:
  controllerName: kwirthmagnify.github.io/e2e-controller
`

let page: Page
let installedCrds = false        // the CRDs were not there and this spec put them
let createdNamespace = false
let createdClass = false

const folder = (title: string): Locator => page.locator(`.sb-folder-name[title="${title}"]`).filter({ visible: true }).first()
const open = async (...path: string[]): Promise<void> => { for (const title of path) await folder(title).click() }
const row = (name: string): Locator => page.locator('.file-item-container').filter({ hasText: name }).filter({ visible: true }).first()
// the actions of the selected object and of the folder are buttons of the file manager's toolbar
const action = (text: string): Locator => page.locator('.item-action').filter({ hasText: new RegExp(`^${text}$`) }).filter({ visible: true }).first()

test.beforeAll(async ({ browser }) => {
    installedCrds = !exists(['get', 'crd', 'gateways.gateway.networking.k8s.io'])
    page = await browser.newPage()
    await page.setViewportSize({ width: 1600, height: 1000 })
    await login(page)
    await openMagnify(page)
    await expect(page.getByRole('button', { name: 'MORE EVENTS' })).toBeVisible({ timeout: 60000 })
})

test.afterAll(async () => {
    // only what this spec created; the order matters: objects before the CRDs that define them
    if (createdNamespace) { try { kubectl(['delete', 'namespace', NS, '--wait=true', '--timeout=120s']) } catch { /* best effort */ } }
    if (createdClass) { try { kubectl(['delete', 'gatewayclass', CLASS]) } catch { /* best effort */ } }
    if (installedCrds) { try { kubectl(['delete', '-f', CRDS_URL, '--ignore-not-found']) } catch { /* best effort */ } }
    await page?.goto('about:blank').catch(() => { })
    await page?.context().close().catch(() => { })
})

test('Network has the ten folders of Gateway API, the object before its class', async () => {
    await open('Network')
    const titles = await page.locator('.sb-folder-name').filter({ visible: true }).evaluateAll(els => els.map(e => e.getAttribute('title')))
    const expected = ['Gateways', 'Gateway classes', 'Listener sets', 'HTTP routes', 'gRPC routes', 'TLS routes', 'TCP routes', 'UDP routes', 'Reference grants', 'Backend TLS policies']
    const start = titles.indexOf('Ingress classes')
    expect(start, 'Ingress classes is in Network').toBeGreaterThanOrEqual(0)
    expect(titles.slice(start + 1, start + 1 + expected.length)).toEqual(expected)
})

// 🔴 PRD D4. Only when the CRDs were not there: this spec does not remove the user's to see it.
test('🔴 without its CRDs, a folder says Gateway API is not installed instead of showing an empty list', async () => {
    test.skip(!installedCrds, 'the Gateway API CRDs were already installed: this spec does not remove them')
    await open('Gateways')
    await expect(page.getByText(/Gateway is not installed in this cluster/)).toBeVisible({ timeout: 30000 })
})

test('with the CRDs installed, the folder becomes a list, live (no reload)', async () => {
    if (installedCrds) {
        kubectl(['apply', '--server-side', '-f', CRDS_URL])
        kubectl(['wait', '--for=condition=Established', 'crd/gateways.gateway.networking.k8s.io', 'crd/httproutes.gateway.networking.k8s.io', 'crd/tcproutes.gateway.networking.k8s.io', 'crd/gatewayclasses.gateway.networking.k8s.io', '--timeout=60s'])
    }
    if (!exists(['get', 'namespace', NS])) { kubectl(['create', 'namespace', NS]); createdNamespace = true }
    if (!exists(['get', 'gatewayclass', CLASS])) { kubectl(['apply', '-f', '-'], GATEWAY_CLASS); createdClass = true }
    kubectl(['apply', '-f', '-'], OBJECTS)

    await open('Gateways')
    await expect(page.getByText(/is not installed in this cluster/)).toHaveCount(0, { timeout: 30000 })
    // no controller: the CRD's own default status says Programmed=Unknown
    await expect(row('e2e-gw')).toBeVisible({ timeout: 30000 })
    await expect(row('e2e-gw')).toContainText(CLASS)
    await expect(row('e2e-gw')).toContainText('Unknown')
})

test('the routes show their hostnames, parents and Accepted=Pending (no Gateway has answered)', async () => {
    await open('HTTP routes')
    await expect(row('e2e-httproute')).toBeVisible({ timeout: 30000 })
    await expect(row('e2e-httproute')).toContainText('e2e.example.com')
    await expect(row('e2e-httproute')).toContainText('e2e-gw')
    await expect(row('e2e-httproute')).toContainText('Pending')

    await open('TCP routes')
    await expect(row('e2e-tcproute')).toBeVisible({ timeout: 30000 })
    await expect(row('e2e-tcproute')).toContainText('Pending')
})

test('🔴 D5: Gateway API is not under Custom', async () => {
    await open('Custom')
    for (const kind of ['Gateway', 'GatewayClass', 'HTTPRoute', 'TCPRoute'])
        await expect(page.locator(`.sb-folder-name[title="${kind}"]`).filter({ visible: true }), kind).toHaveCount(0)
})

test('details of a route: its parent is a link that opens the Gateway, which lists the route back', async () => {
    await open('Network', 'HTTP routes')
    await row('e2e-httproute').click()
    await action('Details').click()
    const routeWindow = page.locator('.MuiDialog-root').filter({ hasText: 'e2e-httproute' }).last()
    await expect(routeWindow.getByText('Parents', { exact: true })).toBeVisible({ timeout: 15000 })
    // the rules: what it matches and where it sends it, as a link
    await expect(routeWindow.getByText('/e2e (PathPrefix)')).toBeVisible()
    await expect(routeWindow.getByRole('link', { name: 'e2e-svc', exact: true })).toBeVisible()

    await routeWindow.getByRole('link', { name: 'e2e-gw', exact: true }).first().click()
    const gatewayWindow = page.locator('.MuiDialog-root').filter({ hasText: 'Gateway class' }).last()
    await expect(gatewayWindow.getByRole('link', { name: CLASS, exact: true })).toBeVisible({ timeout: 15000 })
    await expect(gatewayWindow.getByRole('link', { name: 'e2e-httproute', exact: true })).toBeVisible()
    await expect(gatewayWindow.getByRole('link', { name: 'e2e-tcproute', exact: true })).toBeVisible()

    // a link may open in the same window or in a new one: close whatever details windows are open
    const windows = page.locator('.MuiDialog-root')
    while (await windows.count() > 0) await windows.last().locator('[data-testid="CloseIcon"]').last().click()
    await expect(windows).toHaveCount(0)
})

test('a change made outside Magnify arrives live: a second listener', async () => {
    await open('Gateways')
    kubectl(['-n', NS, 'patch', 'gateway', 'e2e-gw', '--type', 'merge', '-p',
        JSON.stringify({ spec: { listeners: [{ name: 'http', protocol: 'HTTP', port: 80 }, { name: 'http2', protocol: 'HTTP', port: 8080 }] } })])
    await expect.poll(async () => (await row('e2e-gw').innerText()).split(/\s+/).includes('2'), { timeout: 30000 }).toBe(true)
})

test('the overview counts them: TCP routes is a number, not "not installed"', async () => {
    // Network → Overview (/network/overview), not the top-level Overview. Network is open (previous test):
    // its Overview is the last visible one
    await expect(folder('Gateways')).toBeVisible()
    await page.locator('.sb-folder-name[title="Overview"]').filter({ visible: true }).last().click()
    const expected = kubectl(['get', 'tcproutes', '-A', '--no-headers']).trim().split('\n').filter(Boolean).length
    await expect(page.getByText(`TCP routes: ${expected}`, { exact: true }).filter({ visible: true })).toBeVisible({ timeout: 15000 })
})

test('Create opens the editor with the kind\'s template (not applied: it would write in default)', async () => {
    await open('TCP routes')
    await action('Create').click()
    const editor = page.locator('.MuiDialog-root').filter({ hasText: 'Create TCPRoute' }).last()
    await expect(editor).toBeVisible({ timeout: 15000 })
    await expect(editor).toContainText('kind: TCPRoute')
    await expect(editor).toContainText('sample-tcproute')
    await editor.locator('[data-testid="CloseIcon"]').last().click()
    await expect(editor).toHaveCount(0)
})

test('Delete from Magnify removes it from the cluster and from the list, live', async () => {
    await open('TCP routes')
    await row('e2e-tcproute').click()
    await action('Delete').click()
    await page.getByRole('button', { name: 'Yes' }).click()
    await expect(row('e2e-tcproute')).toHaveCount(0, { timeout: 30000 })
    expect(exists(['-n', NS, 'get', 'tcproute', 'e2e-tcproute'])).toBe(false)
})
