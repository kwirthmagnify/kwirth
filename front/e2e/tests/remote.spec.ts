import { test, expect, Page, APIRequestContext, FrameLocator, Frame, Request } from '@playwright/test'
import { sha256 } from 'js-sha256'
import { clickMenuItem, login, CARGA } from './helpers'

/*
    The 'remote' channel (plans/remote): the whole front of ANOTHER Kwirth inside a tab of this one. It is installed
    only in the user's own Kwirth: the other one just answers its API.

    It needs TWO Kwirths, so it is skipped unless the second is given.
      KWIRTH_E2E_URL, KWIRTH_E2E_PASS                  the user's own Kwirth, with the 'remote' plugin: where its page is
      KWIRTH_E2E_BACK_URL                              (optional) its back end, when it is not where the page is: in the
                                                       development environment the page is :3000 and the back :3883
      KWIRTH_E2E_REMOTE_URL, KWIRTH_E2E_REMOTE_PASS    the other one, observing a cluster
      KWIRTH_E2E_REMOTE_PEER_URL                       (optional) the other one's url as the first one's BACK sees it:
                                                       with it, the cases through the 'bridge' router run too
      KWIRTH_E2E_LONG=1                                (optional) the case that outlives a route ticket: 11 minutes

    It creates its own keys in the remote and its own entries in the first one's cluster list, and leaves both as they were.
*/

const PAGE = process.env.KWIRTH_E2E_URL ?? 'http://localhost:3000'
const OWN = process.env.KWIRTH_E2E_BACK_URL ?? PAGE
const REMOTE = process.env.KWIRTH_E2E_REMOTE_URL ?? ''
const REMOTE_PASS = process.env.KWIRTH_E2E_REMOTE_PASS ?? ''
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
const NO_USER = 'no user behind this session'

interface IKey { id: string, type: string, resources: string }
interface IStoredKey { accessKey: IKey, description: string }
interface IStoredCluster { name: string, accessString: string }
const serialize = (key: IKey): string => `${key.id}|${key.type}|${key.resources}`

test.describe.configure({ mode: 'serial', retries: 0 })
test.skip(!REMOTE, 'needs a second Kwirth: KWIRTH_E2E_REMOTE_URL')

test.describe('remote: another Kwirth in a tab', () => {
    let page: Page
    let api: APIRequestContext
    let ownKey = ''
    let remoteKey = ''
    let guestPage = ''          // the page of the embedded front, as the plugin builds it: this page's, with ?embedded=1
    let savedClusters: IStoredCluster[] | undefined
    let extraInstalled = false      // EXTRA_ID was installed in the remote by this run: if the test fails, afterAll takes it away
    const created: Record<string, string> = {}       // what it is for → id of a key made in the remote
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

    /** The ids of the keys the remote hands out at each sign-in of this user. */
    const loginKeys = async (): Promise<string[]> => {
        const keys = await (await call(REMOTE, remoteKey, 'get', '/key')).json() as IStoredKey[]
        return keys.filter(k => k.description.startsWith(`Login user '${USER}'`)).map(k => k.accessKey.id)
    }

    const installed = async (base: string, key: string) => (await (await call(base, key, 'get', '/core/plugins')).json() as { id: string }[]).map(p => p.id).sort()

    const combo = (index: number) => page.getByRole('combobox').nth(index)
    const pickClusterOnly = async (name: string) => {
        await combo(0).click()
        await page.getByRole('option').filter({ hasText: name }).click()
    }
    const pickCluster = async (name: string) => {
        await pickClusterOnly(name)
        await expect(page.getByRole('listbox')).toBeHidden()
    }
    const addRemote = async () => {
        await combo(6).click()
        await page.getByRole('option', { name: 'remote' }).click()
        await page.getByRole('button', { name: 'ADD', exact: true }).click()
    }

    // the start dialog: which credential the tab enters the other Kwirth with
    const startDialog = (name: string) => page.getByRole('dialog').filter({ hasText: `Start Remote — ${name}` })
    const entryCredential = (name: string) => startDialog(name).getByRole('radio', { name: 'Use the credential of the cluster entry' })
    const userCredential = (name: string) => startDialog(name).getByRole('radio', { name: 'Sign in as a user of that Kwirth' })
    const dialogUser = (name: string) => startDialog(name).getByRole('textbox', { name: 'User', exact: true })
    const dialogPassword = (name: string) => startDialog(name).getByLabel('Password', { exact: true })
    const startButton = (name: string) => startDialog(name).getByRole('button', { name: 'Start', exact: true })

    /** Opens a 'remote' tab on that cluster with the cluster entry's credential. */
    const openRemote = async (name: string) => {
        await pickCluster(name)
        await addRemote()
        await expect(entryCredential(name)).toBeChecked()
        await startButton(name).click()
        await expect(startDialog(name)).toBeHidden()
    }

    const inside = (name: string): FrameLocator => page.frameLocator(`iframe[title="Kwirth of ${name}"]`)
    const guestFrame = (): Frame => page.frames().find(f => f.url().includes('embedded=1'))!
    const shown = () => page.getByTestId('kept-tab').filter({ visible: true })
    const state = () => shown().getByTestId('remote-state')
    /** The tab menu of this Kwirth, or of the Kwirth inside a Remote tab. */
    const tabMenu = async (entry: RegExp, front: Page | FrameLocator = page) => {
        await front.getByRole('tab', { selected: true }).locator('svg').last().click()
        const item = front.getByRole('menuitem', { name: entry })
        // the entries about the tab itself are folded under 'Tab'
        if (!await item.isVisible()) await front.getByRole('menuitem', { name: /^Tab/ }).click()
        await item.click()
        await expect(front.getByRole('menu')).toBeHidden()
    }
    const closeTab = async () => {
        await tabMenu(/Remove/)
        await expect(shown()).toHaveCount(0)
    }

    /** The menu of the Kwirth inside: what is only the user's is there when there is a user behind the credential. */
    const expectUserItems = async (front: FrameLocator, withUser: boolean) => {
        await front.locator('header button').first().click({ timeout: CARGA })
        for (const name of [/^Workspaces/, /^User settings/, /^Manage cluster list/]) {
            const item = front.getByRole('menuitem', { name })
            if (withUser) {
                await expect(item).not.toHaveAttribute('aria-disabled', 'true')
                await expect(item).not.toContainText(NO_USER)
            }
            else {
                await expect(item).toHaveAttribute('aria-disabled', 'true')
                await expect(item).toContainText(NO_USER)
            }
        }
        await expect(front.getByRole('menuitem', { name: /^Exit Kwirth/ })).not.toHaveAttribute('aria-disabled', 'true')
        await front.locator('body').press('Escape')
        await expect(front.getByRole('menuitem', { name: /^Workspaces/ })).toBeHidden()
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
        remoteKey = await signIn(REMOTE, REMOTE_PASS)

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

        const context = await browser.newContext({ baseURL: PAGE, viewport: { width: 1500, height: 900 } })
        page = await context.newPage()
        page.on('request', request => requests.push(request))
        page.on('websocket', socket => sockets.push(socket.url()))
        await login(page, USER, process.env.KWIRTH_E2E_PASS)
        const here = new URL(page.url())
        guestPage = `${here.origin}${here.pathname}?embedded=1`
    })

    test.afterAll(async () => {
        if (savedClusters !== undefined) await call(OWN, ownKey, 'post', `/store/${USER}/clusters/list`, savedClusters)
        if (PEER) await call(OWN, ownKey, 'put', '/core/routers/bridge/config', {})
        if (extraInstalled && (await installed(REMOTE, remoteKey)).includes(EXTRA_ID)) await call(REMOTE, remoteKey, 'delete', `/core/plugins/${EXTRA_ID}`)
        for (const id of Object.values(created)) await call(REMOTE, remoteKey, 'delete', `/key/${id}`)
        await page?.context().close()
        await api?.dispose()
    })

    test('it is not for this very Kwirth: the tab says so, and asks nothing', async () => {
        await combo(0).click()
        await page.getByRole('option').last().click()       // the home cluster is the last one
        await expect(page.getByRole('listbox')).toBeHidden()
        await addRemote()
        await expect(shown().getByTestId('remote-refusal')).toContainText('is your own Kwirth')
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await expect(page.locator('iframe')).toHaveCount(0)
        await closeTab()
    })

    test('the other Kwirth opens, with its menu, and everything it asks goes to it', async () => {
        requests.length = 0
        await openRemote(DIRECT)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expect(inside(DIRECT).locator('header').getByText(`Kwirth`).first()).toBeVisible({ timeout: CARGA })

        const frame = guestFrame()
        const pageBase = frame.url().split('?')[0].replace(/[^/]*$/, '')
        const asked = requests.filter(r => r.frame() === frame && !r.isNavigationRequest()).map(r => r.url()).filter(url => !url.startsWith('data:') && !url.startsWith('blob:'))
        expect(asked.filter(url => url.startsWith(REMOTE)).length, 'it asks the remote').toBeGreaterThan(5)
        const toOwn = asked.filter(url => url.startsWith(OWN) && !url.startsWith(pageBase))
        expect(toOwn, 'nothing but the page itself is asked of this Kwirth').toEqual([])
    })

    test('it is isolated: it can read nothing of this Kwirth', async () => {
        const frame = guestFrame()
        expect(await frame.evaluate(() => window.origin)).toBe('null')
        expect(await frame.evaluate(() => { try { return String(window.parent.document.title) } catch { return 'blocked' } })).toBe('blocked')
    })

    test('with a key there is no user behind: what is only a user\'s is disabled inside, with the reason', async () => {
        await expectUserItems(inside(DIRECT), false)
        const front = inside(DIRECT)
        await front.locator('header button').first().click()
        await expect(front.getByRole('menuitem', { name: /Manage extensions/ })).not.toHaveAttribute('aria-disabled', 'true')
        await front.locator('body').press('Escape')
    })

    /*
        The front inside is THIS Kwirth's (PRD D3), working against the remote's back: what its menu shows and does has
        to be the remote's. Each option is opened and what it asked is looked at: the remote, and never this Kwirth.
    */
    test('its menu acts on the remote: About, API security, User security and Restart', async () => {
        const front = inside(DIRECT)
        const frame = guestFrame()
        const askedSince = (from: number) => requests.slice(from).filter(r => r.frame() === frame && !r.isNavigationRequest()).map(r => r.url())
        const openMenu = async (name: RegExp) => {
            await front.locator('header button').first().click()
            await front.getByRole('menuitem', { name }).click()
        }

        // About: the remote's version, and the front's apart (they are two Kwirth)
        const remoteVersion = (await (await call(REMOTE, remoteKey, 'get', '/config/info')).json() as { version: string }).version
        const ownVersion = (await (await call(OWN, ownKey, 'get', '/config/info')).json() as { version: string }).version
        await openMenu(/^About Kwirth/)
        const about = front.getByRole('dialog').filter({ hasText: 'About Kwirth' })
        await expect(about.getByText('VERSION', { exact: true }).locator('xpath=following-sibling::*[1]')).toHaveText(remoteVersion)
        await expect(about.getByText('FRONT', { exact: true }).locator('xpath=following-sibling::*[1]')).toHaveText(ownVersion)
        await front.locator('body').press('Escape')
        await expect(about).toBeHidden()

        // API security: the remote's keys (the one this run made there is listed)
        let from = requests.length
        await openMenu(/^API Security/)
        const keys = front.getByRole('dialog').filter({ hasText: 'API Key management' })
        await expect(keys.getByText(DIRECT).first()).toBeVisible({ timeout: CARGA })
        expect(askedSince(from).filter(url => url.startsWith(`${REMOTE}/key`)).length, 'keys read from the remote').toBeGreaterThan(0)
        expect(askedSince(from).filter(url => url.startsWith(OWN)), 'nothing asked of this Kwirth').toEqual([])
        await keys.getByRole('button', { name: /close/i }).last().click()
        await expect(keys).toBeHidden()

        // User security: the remote's users
        from = requests.length
        await openMenu(/^User security/)
        const users = front.getByRole('dialog').filter({ hasText: 'User management' })
        await expect(users.getByText(USER, { exact: true }).first()).toBeVisible({ timeout: CARGA })
        expect(askedSince(from).filter(url => url.startsWith(`${REMOTE}/user`)).length, 'users read from the remote').toBeGreaterThan(0)
        expect(askedSince(from).filter(url => url.startsWith(OWN)), 'nothing asked of this Kwirth').toEqual([])
        await users.getByRole('button', { name: /close/i }).last().click()
        await expect(users).toBeHidden()

        // Restart: it goes to the remote. Caught on the way, so that nothing is really restarted
        const restarts: string[] = []
        await page.context().route('**/managekwirth/restart', route => { restarts.push(route.request().url()); return route.fulfill({ status: 200, body: '' }) })
        try {
            await openMenu(/^Restart Kwirth/)
            await front.getByRole('dialog').filter({ hasText: 'Restart Kwirth' }).getByRole('button', { name: /yes/i }).click()
            await expect.poll(() => restarts.length).toBe(1)
            expect(restarts[0]).toBe(`${REMOTE}/managekwirth/restart`)
        }
        finally {
            await page.context().unroute('**/managekwirth/restart')
        }
    })

    test('its extensions are managed there: uninstalling one leaves this Kwirth alone', async () => {
        const before = await installed(OWN, ownKey)
        // one from the marketplace: those that come in the image cannot be uninstalled
        test.skip((await installed(REMOTE, remoteKey)).includes(EXTRA_ID), `${EXTRA_ID} is already in the remote: it is somebody's`)
        expect((await call(REMOTE, remoteKey, 'post', '/core/plugins/install', { url: EXTRA_URL })).ok(), `install ${EXTRA_ID} in the remote`).toBeTruthy()
        extraInstalled = true
        const front = inside(DIRECT)
        await front.locator('header button').first().click()
        await front.getByRole('menuitem', { name: /Manage extensions/ }).click()
        await front.getByRole('menuitem', { name: 'Plugins', exact: true }).click()
        const dialog = front.getByRole('dialog').first()
        // its own card's Uninstall: the others installed from a marketplace have one too
        const name = dialog.getByText(EXTRA_NAME, { exact: true }).first()
        await expect(name).toBeVisible({ timeout: CARGA })
        await name.locator('xpath=ancestor::*[.//span[@aria-label="Uninstall"] or .//button[@aria-label="Uninstall"]][1]')
            .locator('button[aria-label="Uninstall"], span[aria-label="Uninstall"] button').first().click()
        await front.getByRole('dialog').filter({ hasText: `uninstall plugin ${EXTRA_NAME}` }).getByRole('button', { name: /yes/i }).click()
        await expect.poll(() => installed(REMOTE, remoteKey), { timeout: CARGA }).not.toContain(EXTRA_ID)
        expect(await installed(OWN, ownKey)).toEqual(before)
        await dialog.getByRole('button', { name: /close/i }).last().click()
        await expect(dialog).toBeHidden()
    })

    test('a channel opened inside goes on when another tab is shown', async () => {
        const front = inside(DIRECT)
        await openMagnifyIn(front)

        const frame = guestFrame()
        await frame.evaluate(() => { (window as unknown as { e2eMark: number }).e2eMark = 7 })
        await page.getByRole('tab').first().click()      // the home page
        await expect(shown()).toHaveCount(0)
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

    test('inside a Remote tab, Remote is not opened again: the tab inside says so', async () => {
        // inside are the remote's extensions: Remote is offered there only when the remote has it too
        test.skip(!(await installed(REMOTE, remoteKey)).includes('remote'), 'the remote has no Remote installed')
        const front = inside(DIRECT)
        await front.getByRole('combobox').nth(0).click()
        await front.getByRole('option').first().click()
        await front.getByRole('combobox').nth(6).click()
        await front.getByRole('option', { name: 'remote' }).click()
        await front.getByRole('button', { name: 'ADD', exact: true }).click()
        await expect(front.getByTestId('remote-refusal').filter({ visible: true })).toContainText('cannot be opened inside another Remote tab')
        await expect(front.getByRole('dialog')).toHaveCount(0)
        await expect(front.locator('iframe')).toHaveCount(0)
        // removing it shows the home page inside: the Magnify tab opened before, the only one left, is shown again
        await tabMenu(/Remove/, front)
        await expect(front.getByTestId('remote-refusal')).toHaveCount(0)
        await front.getByRole('tab').last().click()
        await expect(front.getByText('Workload', { exact: true }).first()).toBeVisible()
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
        const mark = () => page.frames().filter(f => f.url().includes('embedded=1') && f.parentFrame() === page.mainFrame())
        for (const frame of mark()) await frame.evaluate(() => { (window as unknown as { e2eMark: number }).e2eMark = 8 })
        await page.getByRole('tab', { name: /remote-2/i }).click()
        await tabMenu(/Move to left/)
        await expect(page.getByRole('tab').nth(1)).toHaveText(/remote-2/i)
        expect(await Promise.all(mark().map(frame => frame.evaluate(() => (window as unknown as { e2eMark?: number }).e2eMark)))).toEqual([8, 8])
        await page.getByRole('tab', { name: /remote-2/i }).click()
        await closeTab()
    })

    test('stop ends it, and start asks for the credential again, with the last one chosen', async () => {
        await page.getByRole('tab', { name: /remote-1/i }).click()
        await tabMenu(/^Stop/)
        await expect(shown().getByTestId('channel-not-started')).toBeVisible()
        await expect(page.locator('iframe')).toHaveCount(0)
        await shown().getByRole('button', { name: 'Start' }).click()
        await expect(entryCredential(DIRECT)).toBeChecked()
        await startButton(DIRECT).click()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await closeTab()
    })

    test('a Kwirth that stops answering says so, keeps what was open, and recovers by itself', async () => {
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

    test('signing in from the start dialog: a wrong password keeps it open, and there is a user behind', async () => {
        const known = await loginKeys()
        await pickCluster(DIRECT)
        await addRemote()
        await userCredential(DIRECT).check()
        await dialogUser(DIRECT).fill(USER)
        await dialogPassword(DIRECT).fill(`${REMOTE_PASS}-not`)
        await startButton(DIRECT).click()
        await expect(startDialog(DIRECT).getByTestId('remote-signin-error')).toContainText('Invalid user or password')
        await expect(startDialog(DIRECT)).toBeVisible()

        await dialogPassword(DIRECT).fill(REMOTE_PASS)
        await startButton(DIRECT).click()
        await expect(startDialog(DIRECT)).toBeHidden()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expect(shown().getByText(`as ${USER}`, { exact: true })).toBeVisible()
        const fresh = (await loginKeys()).filter(id => !known.includes(id))
        expect(fresh, 'the sign-in handed out one key').toHaveLength(1)
        created['sign-in'] = fresh[0]
        await expectUserItems(inside(DIRECT), true)
    })

    test('a sign-in whose key is revoked: Sign in again opens the dialog, without the password', async () => {
        const known = await loginKeys()
        expect((await call(REMOTE, remoteKey, 'delete', `/key/${created['sign-in']}`)).ok()).toBeTruthy()
        await expect(state()).toHaveText('Access refused', { timeout: 40_000 })
        await shown().getByRole('button', { name: 'Sign in again' }).click()
        await expect(userCredential(DIRECT)).toBeChecked()
        await expect(dialogUser(DIRECT)).toHaveValue(USER)
        await expect(dialogPassword(DIRECT)).toHaveValue('')
        await dialogPassword(DIRECT).fill(REMOTE_PASS)
        await startButton(DIRECT).click()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        const fresh = (await loginKeys()).filter(id => !known.includes(id))
        expect(fresh).toHaveLength(1)
        created['sign-in-again'] = fresh[0]
    })

    test('Exit Kwirth inside asks first, and then closes the tab', async () => {
        const front = inside(DIRECT)
        const exit = async () => {
            await front.locator('header button').first().click()
            await front.getByRole('menuitem', { name: /^Exit Kwirth/ }).click()
        }
        const confirm = front.getByRole('dialog').filter({ hasText: 'Everything open in this Kwirth will be closed' })
        await exit()
        await confirm.getByRole('button', { name: /^no$/i }).click()
        await expect(confirm).toBeHidden()
        await expect(state()).toHaveText('Connected')
        await exit()
        await confirm.getByRole('button', { name: /^yes$/i }).click()
        await expect(shown()).toHaveCount(0)
        await expect(page.locator('iframe')).toHaveCount(0)
    })

    test('an entry that signs in: its credential is the session\'s, with its user behind', async () => {
        const signInDialog = page.getByRole('dialog').filter({ hasText: `Sign in to ${SIGNED}` })
        await pickClusterOnly(SIGNED)
        await signInDialog.getByLabel('Remote user').fill(USER)
        await signInDialog.getByLabel('Remote password').fill(REMOTE_PASS)
        await signInDialog.getByRole('button', { name: 'SIGN IN', exact: true }).click()
        await expect(signInDialog).toBeHidden()
        // the key the remote handed out, as this Kwirth keeps it: deleted at the end, with the others
        await expect.poll(async () => (await storedClusters()).find(c => c.name === SIGNED)?.accessString ?? '').not.toBe('')
        created[SIGNED] = (await storedClusters()).find(c => c.name === SIGNED)!.accessString.split('|')[0]

        await addRemote()
        await expect(entryCredential(SIGNED)).toBeChecked()
        await startButton(SIGNED).click()
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expectUserItems(inside(SIGNED), true)
        await closeTab()
    })

    test('through a router: every request goes by this Kwirth', async () => {
        test.skip(!PEER, 'needs KWIRTH_E2E_REMOTE_PEER_URL')
        requests.length = 0
        await openRemote(BRIDGED)
        await expect(state()).toHaveText('Connected', { timeout: CARGA })
        await expect(inside(BRIDGED).locator('header button').first()).toBeVisible({ timeout: CARGA })
        const frame = guestFrame()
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
        const frame = guestFrame()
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
        await closeTab()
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

    test('the embedded front does not start on its own', async ({ browser }) => {
        const alone = await browser.newPage()
        await alone.goto(guestPage)
        await expect(alone.getByText('This page only works embedded in another page, which tells it the Kwirth to work against.')).toBeVisible()
        await alone.close()
    })
})
