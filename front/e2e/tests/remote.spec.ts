import { test, expect, Page, APIRequestContext, FrameLocator, Request } from '@playwright/test'
import { sha256 } from 'js-sha256'
import { clickMenuItem, login, CARGA } from './helpers'

/*
    The 'remote' channel (plans/remote): the whole front of ANOTHER Kwirth inside a tab of this one.

    It needs TWO Kwirths, so it does not run against the development one: it is skipped unless the second is given.
      KWIRTH_E2E_URL, KWIRTH_E2E_PASS                  the user's own Kwirth, with the 'remote' plugin
      KWIRTH_E2E_REMOTE_URL, KWIRTH_E2E_REMOTE_PASS    the other one, observing a cluster
      KWIRTH_E2E_REMOTE_PEER_URL                       (optional) the other one's url as the first one's BACK sees it:
                                                       with it, the cases through the 'bridge' router run too
      KWIRTH_E2E_LONG=1                                (optional) the case that outlives a route ticket: 11 minutes

    It creates its own keys in the remote and its own entries in the first one's cluster list, and leaves both as they were.
*/

const OWN = process.env.KWIRTH_E2E_URL ?? ''
const REMOTE = process.env.KWIRTH_E2E_REMOTE_URL ?? ''
const PEER = process.env.KWIRTH_E2E_REMOTE_PEER_URL ?? ''
const USER = 'admin'
const DIRECT = 'e2e-direct'
const VIEWER = 'e2e-viewer'
const REVOKED = 'e2e-revoked'
const BRIDGED = 'e2e-bridged'
const SIGNED = 'e2e-signed'
const EXTRA_ID = 'sender-debug'      // the plugin that is installed in the remote and uninstalled from the tab
const EXTRA_NAME = 'Sender Debug'
const EXTRA_URL = 'https://registry.npmjs.org/@kwirthmagnify/kwirth-plugin-sender-debug/-/kwirth-plugin-sender-debug-0.2.2.tgz'

interface IKey { id: string, type: string, resources: string }
interface IStoredCluster { name: string, accessString: string }
const serialize = (key: IKey): string => `${key.id}|${key.type}|${key.resources}`

test.describe.configure({ mode: 'serial', retries: 0 })
test.skip(!REMOTE, 'needs a second Kwirth: KWIRTH_E2E_REMOTE_URL')

test.describe('remote: another Kwirth in a tab', () => {
    let page: Page
    let api: APIRequestContext
    let ownKey = ''
    let remoteKey = ''
    let savedClusters: IStoredCluster[] | undefined
    const created: Record<string, string> = {}       // cluster name → id of the key made for it in the remote
    const requests: Request[] = []
    const sockets: string[] = []

    const call = async (base: string, key: string, method: 'get' | 'post' | 'put' | 'delete', path: string, data?: unknown) =>
        await api[method](`${base}${path}`, { headers: { Authorization: `Bearer ${key}`, 'X-Kwirth-App': 'true' }, ...(data === undefined ? {} : { data }) })

    /** The cluster list as this Kwirth keeps it: JSON inside JSON. A user who never had one has none to give back. */
    const storedClusters = async (): Promise<IStoredCluster[]> => {
        const response = await call(OWN, ownKey, 'get', `/store/${USER}/clusters/list`)
        if (!response.ok()) return []
        const body: unknown = await response.json()
        const list: unknown = typeof body === 'string' ? JSON.parse(body) : body
        return Array.isArray(list) ? list as IStoredCluster[] : []
    }

    const signIn = async (base: string, password: string): Promise<string> => {
        const response = await api.post(`${base}/login`, { data: { user: USER, password: sha256(password) } })
        expect(response.status(), `login in ${base}`).toBe(200)
        return serialize((await response.json() as { accessKey: IKey }).accessKey)
    }

    const makeKey = async (name: string, resources: string): Promise<string> => {
        const accessKey: IKey = { id: crypto.randomUUID(), type: 'permanent', resources }
        const response = await call(REMOTE, remoteKey, 'post', '/key', { description: name, expire: Date.now() + 86_400_000, days: 1, accessKey })
        expect(response.status(), `key ${name}`).toBe(200)
        created[name] = accessKey.id
        return serialize(accessKey)
    }

    const combo = (index: number) => page.getByRole('combobox').nth(index)
    const pickClusterOnly = async (name: string) => {
        await combo(0).click()
        await page.getByRole('option').filter({ hasText: name }).click()
    }
    const pickCluster = async (name: string) => {
        await pickClusterOnly(name)
        await expect(page.getByRole('listbox')).toBeHidden()
    }

    /** Opens a 'remote' tab on that cluster and returns what it has inside. */
    const openRemote = async (name: string) => {
        await pickCluster(name)
        await combo(6).click()
        await page.getByRole('option', { name: 'remote' }).click()
        await page.getByRole('button', { name: 'ADD', exact: true }).click()
    }
    const inside = (name: string): FrameLocator => page.frameLocator(`iframe[title="Kwirth of ${name}"]`)
    const shown = () => page.getByTestId('kept-tab').filter({ visible: true })
    const state = () => shown().getByTestId('remote-state')
    const tabMenu = async (entry: RegExp) => {
        await page.getByRole('tab', { selected: true }).locator('svg').last().click()
        const item = page.getByRole('menuitem', { name: entry })
        // the entries about the tab itself are folded under 'Tab'
        if (!await item.isVisible()) await page.getByRole('menuitem', { name: /^Tab/ }).click()
        await item.click()
        await expect(page.getByRole('menu')).toBeHidden()
    }
    const closeTab = async () => {
        await tabMenu(/Remove/)
        await expect(page.getByTestId('kept-tab').filter({ visible: true })).toHaveCount(0)
    }

    const openMagnifyIn = async (front: FrameLocator) => {
        await front.getByRole('combobox').nth(0).click()
        await front.getByRole('option').first().click()
        await front.getByRole('combobox').nth(1).click()
        await front.getByRole('option', { name: 'cluster' }).click()
        await front.getByRole('combobox').nth(6).click()
        await front.getByRole('option', { name: 'magnify' }).click()
        await front.getByRole('button', { name: 'ADD', exact: true }).click()
        await front.getByRole('button', { name: 'Start' }).click()
        await expect(front.getByText('Workload', { exact: true }).first()).toBeVisible({ timeout: CARGA })      // with that cluster's data
    }

    test.beforeAll(async ({ browser, playwright }) => {
        api = await playwright.request.newContext()
        ownKey = await signIn(OWN, process.env.KWIRTH_E2E_PASS ?? '')
        remoteKey = await signIn(REMOTE, process.env.KWIRTH_E2E_REMOTE_PASS ?? '')

        savedClusters = await storedClusters()

        const entry = (name: string, accessString: string) => ({ name, url: REMOTE, accessString, enabled: true })
        const admin = await makeKey(DIRECT, 'admin,cluster::::')
        const list: object[] = [
            entry(DIRECT, admin),
            entry(VIEWER, await makeKey(VIEWER, 'cluster::::')),
            entry(REVOKED, await makeKey(REVOKED, 'admin,cluster::::')),
            { ...entry(SIGNED, ''), credentials: 'login' }
        ]
        if (PEER) {
            const peer = await makeKey('e2e-peer', 'bridge$peer::::')
            const linked = await call(OWN, ownKey, 'put', '/core/routers/bridge/config', { peerUrl: PEER, peerAccessKey: peer, reconnectSeconds: 5, heartbeatSeconds: 30 })
            expect(linked.status(), 'bridge config').toBe(200)
            await expect.poll(async () => JSON.stringify(await (await call(OWN, ownKey, 'get', '/core/routers/bridge/status')).json()), { timeout: 30_000 }).toContain('linked to')
            const { id } = await (await call(REMOTE, admin, 'get', '/config/cluster')).json() as { id: string }
            list.push({ ...entry(BRIDGED, admin), route: { resolver: 'bridge', clusterUid: id } })
        }
        expect((await call(OWN, ownKey, 'post', `/store/${USER}/clusters/list`, list)).ok(), 'save the cluster list').toBeTruthy()

        const context = await browser.newContext({ baseURL: OWN, viewport: { width: 1500, height: 900 } })
        page = await context.newPage()
        page.on('request', request => requests.push(request))
        page.on('websocket', socket => sockets.push(socket.url()))
        await login(page, USER, process.env.KWIRTH_E2E_PASS)
    })

    test.afterAll(async () => {
        if (savedClusters !== undefined) await call(OWN, ownKey, 'post', `/store/${USER}/clusters/list`, savedClusters)
        if (PEER) await call(OWN, ownKey, 'put', '/core/routers/bridge/config', {})
        for (const id of Object.values(created)) await call(REMOTE, remoteKey, 'delete', `/key/${id}`)
        await page?.context().close()
        await api?.dispose()
    })

    test('it is not for this very Kwirth: disabled, with the reason', async () => {
        await combo(0).click()
        await page.getByRole('option').last().click()       // the home cluster is the last one
        await combo(6).click()
        const option = page.getByRole('option', { name: /remote/ })
        await expect(option).toHaveAttribute('aria-disabled', 'true')
        await expect(option).toContainText('this is your own Kwirth')
        await page.keyboard.press('Escape')
    })

    test('the other Kwirth opens, with its menu, and everything it asks goes to it', async () => {
        requests.length = 0
        await openRemote(DIRECT)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expect(inside(DIRECT).locator('header').getByText(`Kwirth`).first()).toBeVisible({ timeout: CARGA })

        const frame = page.frames().find(f => f.url().includes('remote=1'))
        const asked = requests.filter(r => r.frame() === frame && !r.isNavigationRequest()).map(r => r.url()).filter(url => !url.startsWith('data:') && !url.startsWith('blob:'))
        expect(asked.filter(url => url.startsWith(REMOTE)).length, 'it asks the remote').toBeGreaterThan(5)
        const toOwn = asked.filter(url => url.startsWith(OWN) && !url.startsWith(`${OWN}/front/`))
        expect(toOwn, 'nothing but the page itself is asked of this Kwirth').toEqual([])
    })

    test('it is isolated: it can read nothing of this Kwirth', async () => {
        const frame = page.frames().find(f => f.url().includes('remote=1'))!
        expect(await frame.evaluate(() => window.origin)).toBe('null')
        expect(await frame.evaluate(() => { try { return String(window.parent.document.title) } catch { return 'blocked' } })).toBe('blocked')
    })

    test('what belongs to the own Kwirth is disabled inside, with the reason', async () => {
        const front = inside(DIRECT)
        await front.locator('header button').first().click()
        for (const name of [/^Workspaces/, /^User settings/, /^Manage cluster list/, /^Exit Kwirth/]) {
            const item = front.getByRole('menuitem', { name })
            await expect(item).toHaveAttribute('aria-disabled', 'true')
            await expect(item).toContainText('not in a remote tab')
        }
        await expect(front.getByRole('menuitem', { name: /Manage extensions/ })).not.toHaveAttribute('aria-disabled', 'true')
        await front.locator('body').press('Escape')
        await expect(front.getByRole('menuitem', { name: /^Workspaces/ })).toBeHidden()
    })

    test('its extensions are managed there: uninstalling one leaves this Kwirth alone', async () => {
        const installed = async (base: string, key: string) => (await (await call(base, key, 'get', '/core/plugins')).json() as { id: string }[]).map(p => p.id).sort()
        const before = await installed(OWN, ownKey)
        // one from the marketplace: those that come in the image cannot be uninstalled
        test.skip((await installed(REMOTE, remoteKey)).includes(EXTRA_ID), `${EXTRA_ID} is already in the remote: it is somebody's`)
        expect((await call(REMOTE, remoteKey, 'post', '/core/plugins/install', { url: EXTRA_URL })).ok(), `install ${EXTRA_ID} in the remote`).toBeTruthy()
        const front = inside(DIRECT)
        await front.locator('header button').first().click()
        await front.getByRole('menuitem', { name: /Manage extensions/ }).click()
        await front.getByRole('menuitem', { name: 'Plugins', exact: true }).click()
        const dialog = front.getByRole('dialog').first()
        // the only one installed in this test, so the only one that can be uninstalled
        await expect(dialog.getByText(EXTRA_NAME, { exact: true }).first()).toBeVisible({ timeout: CARGA })
        await dialog.getByRole('button', { name: 'Uninstall', exact: true }).click()
        await front.getByRole('dialog').filter({ hasText: `uninstall plugin ${EXTRA_NAME}` }).getByRole('button', { name: /yes/i }).click()
        await expect.poll(() => installed(REMOTE, remoteKey), { timeout: CARGA }).not.toContain(EXTRA_ID)
        expect(await installed(OWN, ownKey)).toEqual(before)
        await dialog.getByRole('button', { name: /close/i }).last().click()
        await expect(dialog).toBeHidden()
    })

    test('a channel opened inside goes on when another tab is shown', async () => {
        const front = inside(DIRECT)
        await openMagnifyIn(front)

        const frame = page.frames().find(f => f.url().includes('remote=1'))!
        await frame.evaluate(() => { (window as unknown as { e2eMark: number }).e2eMark = 7 })
        await page.getByRole('tab').first().click()      // the home page
        await expect(page.getByTestId('kept-tab').filter({ visible: true })).toHaveCount(0)
        await page.getByRole('tab', { name: /remote-1/i }).click()
        await expect(front.getByText('Workload', { exact: true }).first()).toBeVisible()
        expect(await frame.evaluate(() => (window as unknown as { e2eMark?: number }).e2eMark), 'the page was not loaded again').toBe(7)
    })

    test('light and dark follow this Kwirth', async () => {
        const background = () => inside(DIRECT).locator('body').evaluate(body => getComputedStyle(body).backgroundColor)
        const before = await background()
        await page.locator('header').first().getByRole('switch').click({ force: true })
        await expect.poll(background).not.toBe(before)
        await page.locator('header').first().getByRole('switch').click({ force: true })
        await expect.poll(background).toBe(before)
    })

    test('a second cluster at the same time, with a credential that is not an administrator', async () => {
        await openRemote(VIEWER)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        const front = inside(VIEWER)
        await front.locator('header button').first().click({ timeout: CARGA })
        await expect(front.getByRole('menuitem', { name: /Manage extensions/ })).toHaveCount(0)
        await front.locator('body').press('Escape')
        // and the first one goes on as it was
        await page.getByRole('tab', { name: /remote-1/i }).click()
        await expect(inside(DIRECT).getByText('Workload', { exact: true }).first()).toBeVisible()
        // moving a tab does not load either of them again: an iframe that moves in the page would
        const mark = () => page.frames().filter(f => f.url().includes('remote=1'))
        for (const frame of mark()) await frame.evaluate(() => { (window as unknown as { e2eMark: number }).e2eMark = 8 })
        await page.getByRole('tab', { name: /remote-2/i }).click()
        await tabMenu(/Move to left/)
        await expect(page.getByRole('tab').nth(1)).toHaveText(/remote-2/i)
        expect(await Promise.all(mark().map(frame => frame.evaluate(() => (window as unknown as { e2eMark?: number }).e2eMark)))).toEqual([8, 8])
        await page.getByRole('tab', { name: /remote-2/i }).click()
        await closeTab()
    })

    test('stop ends it, and start opens it again', async () => {
        await page.getByRole('tab', { name: /remote-1/i }).click()
        await tabMenu(/^Stop/)
        await expect(shown().getByTestId('channel-not-started')).toBeVisible()
        await expect(page.locator('iframe')).toHaveCount(0)
        await shown().getByRole('button', { name: 'Start' }).click()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await closeTab()
    })

    test('a Kwirth that stops answering says so, keeps what was open, and recovers by itself', async () => {
        // one that is down from the start cannot even be chosen: that is the selector's, as with any channel
        await openRemote(DIRECT)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        const cut = `${REMOTE}/config/cluster`
        await page.route(cut, route => route.abort())
        await expect(state()).toHaveText('No connection', { timeout: 40_000 })
        await expect(shown().getByText('Its Kwirth does not answer')).toBeVisible()
        await expect(inside(DIRECT).locator('header button').first()).toBeVisible()
        await page.unroute(cut)
        await expect(state()).toHaveText('Connected', { timeout: 40_000 })
        await closeTab()
    })

    test('a key revoked while it is open: access refused', async () => {
        await openRemote(REVOKED)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        expect((await call(REMOTE, remoteKey, 'delete', `/key/${created[REVOKED]}`)).ok()).toBeTruthy()
        await expect(state()).toHaveText('Access refused', { timeout: 40_000 })
        await closeTab()
    })

    test('an entry that signs in: the session ends, and Reconnect asks for it again', async () => {
        const signInDialog = () => page.getByRole('dialog').filter({ hasText: `Sign in to ${SIGNED}` })
        const enter = async () => {
            await signInDialog().getByLabel('Remote user').fill(USER)
            await signInDialog().getByLabel('Remote password').fill(process.env.KWIRTH_E2E_REMOTE_PASS ?? '')
            await signInDialog().getByRole('button', { name: 'SIGN IN', exact: true }).click()
            await expect(signInDialog()).toBeHidden()
        }
        // the key the remote handed out, as this Kwirth keeps it
        const session = async (): Promise<string> => {
            return (await storedClusters()).find(c => c.name === SIGNED)?.accessString.split('|')[0] ?? ''
        }
        await pickClusterOnly(SIGNED)
        await enter()
        await combo(6).click()
        await page.getByRole('option', { name: 'remote' }).click()
        await page.getByRole('button', { name: 'ADD', exact: true }).click()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })

        await expect.poll(session).not.toBe('')
        const first = await session()
        expect((await call(REMOTE, remoteKey, 'delete', `/key/${first}`)).ok()).toBeTruthy()
        await expect(state()).toHaveText('Access refused', { timeout: 40_000 })
        await expect(shown().getByText(/session in this cluster has expired/)).toBeVisible()

        await shown().getByRole('button', { name: 'Reconnect' }).click()
        await expect(signInDialog().getByTestId('cluster-login-reason')).toContainText('has expired')
        await enter()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expect.poll(session).not.toBe(first)
        created[SIGNED] = await session()       // deleted at the end, with the others
        await closeTab()
    })

    test('through a router: every request goes by this Kwirth', async () => {
        test.skip(!PEER, 'needs KWIRTH_E2E_REMOTE_PEER_URL')
        requests.length = 0
        await openRemote(BRIDGED)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expect(inside(BRIDGED).locator('header button').first()).toBeVisible({ timeout: CARGA })
        const frame = page.frames().find(f => f.url().includes('remote=1'))
        const asked = requests.filter(r => r.frame() === frame).map(r => r.url())
        expect(asked.filter(url => url.startsWith(`${OWN}/router/bridge/`)).length).toBeGreaterThan(5)
        expect(asked.filter(url => url.startsWith(REMOTE)), 'nothing goes straight to the remote').toEqual([])
    })

    test('through a router, beyond the life of a route ticket', async () => {
        test.skip(!PEER || !process.env.KWIRTH_E2E_LONG, 'needs KWIRTH_E2E_LONG')
        test.setTimeout(14 * 60_000)
        const ticketOf = (url: string) => new URL(url).pathname.split('/')[3]
        const live: { ticket: string, cut: () => Promise<void> }[] = []
        await page.routeWebSocket(/\/router\/bridge\//, socket => {
            socket.connectToServer()
            live.push({ ticket: ticketOf(socket.url()), cut: () => socket.close() })
        })
        const front = inside(BRIDGED)
        // routeWebSocket only reaches the pages loaded after it
        await shown().getByRole('button', { name: 'Reconnect' }).click()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await openMagnifyIn(front)
        expect(live.length).toBeGreaterThan(0)
        const frame = page.frames().find(f => f.url().includes('remote=1'))!
        await frame.evaluate(() => { (window as unknown as { e2eMark: number }).e2eMark = 7 })
        await page.waitForTimeout(11 * 60_000)
        await expect(state()).toHaveText('Connected')
        expect(await frame.evaluate(() => (window as unknown as { e2eMark?: number }).e2eMark)).toBe(7)
        // a connection cut now is opened again with the ticket of the moment: the first one no longer works
        const before = live.length
        const first = live[before - 1].ticket
        await live[before - 1].cut()
        await expect.poll(() => live.length, { timeout: 60_000 }).toBeGreaterThan(before)
        expect(live[live.length - 1].ticket).not.toBe(first)
        // and so is what is asked
        requests.length = 0
        await front.locator('header button').first().click()
        await front.getByRole('menuitem', { name: /Manage extensions/ }).click()
        await front.getByRole('menuitem', { name: 'Plugins', exact: true }).click()
        await expect(front.getByRole('dialog').getByText('Echo', { exact: true }).first()).toBeVisible({ timeout: CARGA })
        const asked = requests.filter(r => r.frame() === frame && r.url().includes('/router/bridge/')).map(r => ticketOf(r.url()))
        expect(asked.length).toBeGreaterThan(0)
        expect(asked).not.toContain(first)
    })

    test('the menu of this Kwirth acts on this Kwirth, whatever cluster is chosen', async () => {
        await pickCluster(DIRECT)
        requests.length = 0
        await clickMenuItem(page, 'Kwirth settings')
        const dialog = page.getByRole('dialog').filter({ hasText: 'Kwirth settings' })
        await expect(dialog).toBeVisible()
        await page.waitForLoadState('networkidle')
        const asked = requests.filter(r => r.frame() === page.mainFrame()).map(r => r.url())
        expect(asked.filter(url => url.includes('/settings') && url.startsWith(OWN)).length, 'it reads its own settings').toBeGreaterThan(0)
        expect(asked.filter(url => url.includes('/settings') && url.startsWith(REMOTE))).toEqual([])
        await dialog.getByRole('button', { name: /cancel|close/i }).last().click()
        await expect(dialog).toBeHidden()
    })

    test('Magnify on another cluster does not offer to manage extensions that are not its own', async () => {
        await pickCluster(DIRECT)
        await combo(1).click()
        await page.getByRole('option', { name: 'cluster' }).click()
        await combo(6).click()
        await page.getByRole('option', { name: 'magnify' }).click()
        await page.getByRole('button', { name: 'ADD', exact: true }).click()
        await page.getByRole('button', { name: 'Start' }).click()
        await expect(page.getByText('Workload', { exact: true }).first()).toBeVisible({ timeout: CARGA })
        await page.getByText('Preferences', { exact: true }).first().click()
        await page.getByText('Extensions', { exact: true }).first().click()
        await expect(page.getByTestId('extensions-elsewhere')).toContainText("with the 'remote' channel")
        for (const button of await page.getByRole('button', { name: 'Manage', exact: true }).all()) await expect(button).toBeDisabled()
        await closeTab()
    })

    test('no credential travels in a url', async () => {
        const secrets = [ownKey, remoteKey, ...Object.values(created)].map(key => key.split('|')[0])
        const leaked = page.frames().map(f => f.url()).concat(requests.map(r => r.url()), sockets).filter(url => secrets.some(secret => url.includes(secret)))
        expect(leaked).toEqual([])
    })

    test('the page for remote tabs does not start on its own', async ({ browser }) => {
        const alone = await browser.newPage()
        await alone.goto(`${OWN}/front/?remote=1`)
        await expect(alone.getByText('This page only works inside a Remote tab of Kwirth.')).toBeVisible()
        await alone.close()
    })
})
