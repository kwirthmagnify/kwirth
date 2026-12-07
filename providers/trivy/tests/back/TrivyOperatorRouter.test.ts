import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TrivyProvider } from '../../src/index'
import { fakeCluster, fakeSubscriber, settle, IFakeSubscriber } from '../helpers'
import { ITrivyOperatorStatus, ETrivyEventKind } from '../../src/TrivyTypes'

/*
    The config router: managing the Trivy Operator, which moved here from the trivy plugin in 0.4.0.

    🔴 What is really under test is the DOOR. The core mounts configRouter at
    '/core/providerconfig/trivy' behind `validKey`, and that is AUTHENTICATION: it proves the caller
    holds a valid Kwirth key, not that the key may install or delete a deployment, its CRDs and its RBAC
    across the whole cluster. The providers manager is an admin-only screen, but a screen is not a door:
    these routes answer to curl with any valid key.

    The plugin had this hole and `trivy-endpoint-auth` closed it on 2026-10-17. Moving the feature is no
    reason to reopen it, so the check came along — and these tests are what keeps it from being dropped
    by somebody tidying up later.

    The router is exercised directly, with no express server: a Router is a function (req, res, next),
    and that is all that is needed to prove who gets through.
*/

/** An accessKey as it travels in the header: `id|type|resources`. */
const key = (resources: string) => `11111111-2222-3333-4444-555555555555|permanent|${resources}`

interface IFakeResponse {
    code: number
    body: unknown
    status: (c: number) => IFakeResponse
    send: (b?: unknown) => IFakeResponse
    json: (b?: unknown) => IFakeResponse
}

const fakeRes = (): IFakeResponse => {
    const res: IFakeResponse = {
        code: 0,
        body: undefined,
        status (c: number) { res.code = c; return res },
        send (b?: unknown) { res.body = b; return res },
        json (b?: unknown) { res.body = b; return res }
    }
    return res
}

/** Drives the provider's configRouter as express would, and resolves when the response is written. */
const call = async (provider: any, method: string, url: string, authorization?: string): Promise<IFakeResponse> => {
    const res = fakeRes()
    const req: any = { method: method.toUpperCase(), url, originalUrl: url, baseUrl: '', path: url, headers: authorization ? { authorization } : {}, query: {}, body: {} }
    await new Promise<void>((resolve) => {
        const done = () => resolve()
        // express writes through res.send/res.json: resolve when either has been called
        const origSend = res.send, origJson = res.json
        res.send = (b?: unknown) => { origSend(b); done(); return res }
        res.json = (b?: unknown) => { origJson(b); done(); return res }
        provider.configRouter(req, res, () => resolve())
    })
    return res
}

test('🔴 without admin, installing the operator is refused — the core only authenticates', async () => {
    const { clusterInfo } = fakeCluster()
    const provider: any = new TrivyProvider(clusterInfo, {})
    for (const resources of ['trivy$user::::', 'cluster::::', 'view:default:::']) {
        const res = await call(provider, 'post', '/install', `Bearer ${key(resources)}`)
        assert.equal(res.code, 403, `'${resources}' got through to install`)
    }
})

test('🔴 without admin, removing the operator is refused too', async () => {
    const { clusterInfo } = fakeCluster()
    const provider: any = new TrivyProvider(clusterInfo, {})
    const res = await call(provider, 'post', '/remove', `Bearer ${key('trivy$user::::')}`)
    assert.equal(res.code, 403)
})

test('no key at all, or one that cannot be read, authorises nothing', async () => {
    const { clusterInfo } = fakeCluster()
    const provider: any = new TrivyProvider(clusterInfo, {})
    assert.equal((await call(provider, 'get', '/status')).code, 403, 'no Authorization header got through')
    assert.equal((await call(provider, 'get', '/status', 'Bearer not-a-key')).code, 403, 'garbage got through')
    assert.equal((await call(provider, 'get', '/status', 'Basic abc')).code, 403, 'a non-bearer scheme got through')
})

test('with admin, the status says the operator is installed', async () => {
    const { clusterInfo } = fakeCluster()
    const provider: any = new TrivyProvider(clusterInfo, {})
    const res = await call(provider, 'get', '/status', `Bearer ${key('cluster,admin::::')}`)
    assert.equal(res.code, 200)
    assert.equal((res.body as ITrivyOperatorStatus).installed, true)
})

test('🔴 the status carries the versions RUNNING in the cluster, not the bundled one', async () => {
    // Until 0.4.3 the detail printed the bundled version as if it were the installed one, so an
    // operator installed by an older provider looked up to date and nothing offered to upgrade it.
    const { clusterInfo } = fakeCluster()   // deployment image trivy-operator:0.24.1, trivy.tag 0.58.1
    const provider: any = new TrivyProvider(clusterInfo, {})
    const status = (await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)).body as ITrivyOperatorStatus
    assert.equal(status.installedVersion, '0.24.1')
    assert.equal(status.trivyVersion, '0.58.1')
    assert.equal(status.bundledVersion, '0.36.1')
    assert.match(status.detail, /operator 0\.24\.1/)
    assert.match(status.detail, /Trivy 0\.58\.1/)
    assert.match(status.detail, /installs 0\.36\.1/)
})

test('an installed operator whose deployment cannot be read says unknown instead of failing', async () => {
    const { clusterInfo } = fakeCluster()
    clusterInfo.appsApi.readNamespacedDeployment = async () => { throw new Error('deployments "trivy-operator" not found') }
    const provider: any = new TrivyProvider(clusterInfo, {})
    const res = await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)
    const status = res.body as ITrivyOperatorStatus
    assert.equal(res.code, 200)
    assert.equal(status.installed, true)
    assert.equal(status.installedVersion, undefined)
    assert.match(status.detail, /operator unknown/)
})

const metaVersions = (s: IFakeSubscriber): (string | undefined)[] =>
    s.events.filter(e => e.event?.eventKind === ETrivyEventKind.META).map(e => e.event.meta.trivyVersion)

test('🔴 installing or upgrading sends the NEW version to the subscribers that were already there', async () => {
    // Seen with 0.4.3 on security-pro and frs: after UPGRADE, Excubitor — subscribed since the back
    // started — kept saying 'Trivy 0.69.3', because the meta only travelled on subscribing.
    const { clusterInfo } = fakeCluster()
    let tag = '0.69.3'
    clusterInfo.coreApi.readNamespacedConfigMap = async () => ({ data: { 'trivy.tag': tag, 'trivy.command': 'filesystem' } })
    clusterInfo.objectsApi = { patch: async () => { tag = '0.76.1'; return {} } }   // the apply is what changes it
    const provider: any = new TrivyProvider(clusterInfo, {})
    const subscriber = fakeSubscriber()
    await provider.addSubscriber(subscriber, {})
    await settle()
    assert.deepEqual(metaVersions(subscriber), ['0.69.3'])

    const res = await call(provider, 'post', '/install', `Bearer ${key('admin::::')}`)
    assert.equal(res.code, 200)
    assert.deepEqual(metaVersions(subscriber), ['0.69.3', '0.76.1'], 'the subscriber never heard of the upgrade')
})

test('a subscriber that falls over keeps neither the others without the version nor the install from succeeding', async () => {
    const { clusterInfo } = fakeCluster()
    clusterInfo.objectsApi = { patch: async () => ({}) }
    const provider: any = new TrivyProvider(clusterInfo, {})
    const broken = fakeSubscriber(true)
    const healthy = fakeSubscriber()
    await provider.addSubscriber(broken, {}).catch(() => undefined)
    await provider.addSubscriber(healthy, {})
    await settle()
    const before = metaVersions(healthy).length

    const res = await call(provider, 'post', '/install', `Bearer ${key('admin::::')}`)
    assert.equal(res.code, 200, 'one broken subscriber turned the install into a failure')
    assert.equal(metaVersions(healthy).length, before + 1, 'the healthy subscriber was left without the version')
})

test('🔴 the bundled manifest IS the version the status announces, with Trivy 0.76.1 and the local changes', async () => {
    // TRIVY_OPERATOR_BUNDLED_VERSION and the imported manifest have to move together: if only one is
    // bumped, the dialog offers an upgrade that installs something else — or never offers it.
    const { clusterInfo } = fakeCluster()
    const provider: any = new TrivyProvider(clusterInfo, {})
    const { bundledVersion } = (await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)).body as ITrivyOperatorStatus
    const yaml: string = provider.operatorYaml()
    assert.ok(yaml.includes(`image: "mirror.gcr.io/aquasec/trivy-operator:${bundledVersion}"`), 'the manifest installs another operator version')
    assert.ok(yaml.includes('trivy.tag: "0.76.1"'), 'the manifest does not carry Trivy 0.76.1')
    // the four local changes over upstream's static manifest
    assert.ok(yaml.includes('\\"runAsUser\\":0'), 'scan jobs lost runAsUser 0')
    assert.ok(yaml.includes('OPERATOR_CONCURRENT_SCAN_JOBS_LIMIT: "5"'), 'concurrent scan jobs are not 5')
    assert.ok(yaml.includes('trivy.command: "filesystem"'), "trivy.command is not 'filesystem'")
    assert.ok(yaml.includes('trivy.ignoreUnfixed: "true"'), 'ignoreUnfixed is not on')
})

test('🔴 0.4.5: the scan Jobs may use up to 2Gi — at 500M they were OOMKilled on big images (security-pro)', () => {
    const provider: any = new TrivyProvider(fakeCluster().clusterInfo, {})
    assert.ok(provider.operatorYaml().includes('trivy.resources.limits.memory: "2Gi"'))
})

test('🔴 the manifest is applied with its revision stamped on the operator Deployment, and that revision is the one the status announces', async () => {
    const provider: any = new TrivyProvider(fakeCluster().clusterInfo, {})
    const { bundledRevision } = (await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)).body as ITrivyOperatorStatus
    assert.match(bundledRevision, /^[0-9a-f]{12}$/)
    const yaml: string = provider.operatorYaml()
    assert.ok(yaml.includes(`kwirth.io/trivy-manifest-revision: "${bundledRevision}"`), 'the Deployment does not carry the revision')
    assert.ok(!yaml.includes('__KWIRTH_MANIFEST_REVISION__'), 'the placeholder reached the cluster')
})

test('🔴 the status reads the installed revision back, and says when the configuration differs with the same operator', async () => {
    const { clusterInfo } = fakeCluster()
    let annotations: Record<string, string> | undefined
    clusterInfo.appsApi.readNamespacedDeployment = async () => ({ metadata: { annotations }, spec: { template: { spec: { containers: [{ image: 'mirror.gcr.io/aquasec/trivy-operator:0.36.1' }] } } } })
    const provider: any = new TrivyProvider(clusterInfo, {})
    const status = async (): Promise<ITrivyOperatorStatus> => (await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)).body as ITrivyOperatorStatus

    // installed by the provider ≤0.4.4: no revision → it differs
    let s = await status()
    assert.equal(s.installedRevision, undefined)
    assert.ok(!('installedRevision' in s), 'an absent revision travels as a key with undefined')
    assert.match(s.detail, /with a different configuration/)

    // applied by this provider: the same revision → nothing differs
    annotations = { 'kwirth.io/trivy-manifest-revision': s.bundledRevision }
    s = await status()
    assert.equal(s.installedRevision, s.bundledRevision)
    assert.doesNotMatch(s.detail, /different configuration/)

    // applied by another version of the provider
    annotations = { 'kwirth.io/trivy-manifest-revision': '000000000000' }
    assert.match((await status()).detail, /with a different configuration/)
})

test('🔴 an operator installed by Helm: the status names its release, says to upgrade with helm, and does not claim a config difference', async () => {
    // QA 2026-12-07: DEV's operator was a Helm release, and UPGRADE changed its trivy.command and limits under Helm's feet.
    const { clusterInfo } = fakeCluster()
    clusterInfo.appsApi.readNamespacedDeployment = async () => ({ metadata: { annotations: { 'meta.helm.sh/release-name': 'trivy-operator' } }, spec: { template: { spec: { containers: [{ image: 'mirror.gcr.io/aquasec/trivy-operator:0.36.1' }] } } } })
    const provider: any = new TrivyProvider(clusterInfo, {})
    const s = (await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)).body as ITrivyOperatorStatus
    assert.equal(s.helmRelease, 'trivy-operator')
    assert.match(s.detail, /managed by Helm release 'trivy-operator' — upgrade it with helm/)
    assert.doesNotMatch(s.detail, /different configuration/)
})

test('🔴 /install refuses to apply over a Helm release — the door, not only the dialog', async () => {
    const { clusterInfo } = fakeCluster()
    let applied = false
    clusterInfo.objectsApi = { patch: async () => { applied = true; return {} } }
    clusterInfo.appsApi.readNamespacedDeployment = async () => ({ metadata: { annotations: { 'meta.helm.sh/release-name': 'trivy-operator' } } })
    const provider: any = new TrivyProvider(clusterInfo, {})
    const res = await call(provider, 'post', '/install', `Bearer ${key('admin::::')}`)
    assert.equal(res.code, 409)
    assert.equal(applied, false, 'something was applied over the Helm release')
})

test('a status without Helm carries no helmRelease key', async () => {
    const provider: any = new TrivyProvider(fakeCluster().clusterInfo, {})
    const s = (await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)).body as ITrivyOperatorStatus
    assert.ok(!('helmRelease' in s))
})

test('with admin and no operator in the cluster, the status says so instead of failing', async () => {
    // The configMap missing IS how 'not installed' looks: answering 500 would turn the normal case into
    // an error and leave the dialog unable to say why there is nothing to show.
    const { clusterInfo } = fakeCluster({ trivyMissing: true })
    const provider: any = new TrivyProvider(clusterInfo, {})
    const res = await call(provider, 'get', '/status', `Bearer ${key('admin::::')}`)
    assert.equal(res.code, 200)
    assert.equal((res.body as ITrivyOperatorStatus).installed, false)
    assert.equal((res.body as ITrivyOperatorStatus).bundledVersion, '0.36.1', 'the dialog cannot say what INSTALL would put there')
})
