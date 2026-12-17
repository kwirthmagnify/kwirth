/*
    Harness of the `k8s-describe` toolset. Against the built dist and with FAKE clients: `npm test` has to
    pass on a machine with no cluster.

    What deserves a net here is not the calls, it is what the toolset DECIDES: resolving who owns a pod,
    telling a DaemonSet from a Deployment, ordering the revisions, and not choking when an optional piece
    is missing.
*/
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const commonAi = require('@kwirthmagnify/kwirth-common-ai')
const commonAiBack = require('@kwirthmagnify/kwirth-common-ai/back')

globalThis.__kwirth_back__ = { kwirthCommonAi: commonAi, kwirthCommonAiBack: commonAiBack }

const toolset = require('../dist/back.js').default
const tool = (name) => {
    const t = toolset.tools.find(x => x.name === name)
    assert.ok(t, `no existe la tool '${name}'`)
    return t
}

const fakeHost = (over = {}) => {
    const calls = []
    const traced = []
    const log = (name, ret) => async (p) => { calls.push({ name, p }); return typeof ret === 'function' ? ret(p) : ret }
    return {
        calls,
        traced,
        host: {
            trace: (t, a) => traced.push({ tool: t, args: a }),
            k8s: {
                name: 'k3d-test', flavour: 'k3d', vcpus: 4, memory: 1024, nodes: new Map(),
                coreApi: {
                    readNamespacedPod: log('readNamespacedPod', { metadata: {}, spec: {}, status: {} }),
                    readNamespacedService: log('readNamespacedService', { spec: {}, status: {} }),
                    readNamespacedEndpoints: log('readNamespacedEndpoints', { subsets: [] }),
                    readNamespace: log('readNamespace', { metadata: { name: 'prod' } }),
                    listNamespacedSecret: log('listNamespacedSecret', { items: [] }),
                    listNamespacedPersistentVolumeClaim: log('listNamespacedPersistentVolumeClaim', { items: [] }),
                    listNamespacedServiceAccount: log('listNamespacedServiceAccount', { items: [] })
                },
                appsApi: {
                    readNamespacedDeployment: log('readNamespacedDeployment', { spec: {}, status: {} }),
                    readNamespacedStatefulSet: log('readNamespacedStatefulSet', { spec: {}, status: {} }),
                    readNamespacedDaemonSet: log('readNamespacedDaemonSet', { spec: {}, status: {} }),
                    readNamespacedReplicaSet: log('readNamespacedReplicaSet', { metadata: {}, spec: {}, status: {} }),
                    listNamespacedReplicaSet: log('listNamespacedReplicaSet', { items: [] }),
                    listNamespacedStatefulSet: log('listNamespacedStatefulSet', { items: [] }),
                    listNamespacedDaemonSet: log('listNamespacedDaemonSet', { items: [] })
                },
                networkApi: {
                    readNamespacedIngress: log('readNamespacedIngress', { spec: {}, status: {} }),
                    listNamespacedIngress: log('listNamespacedIngress', { items: [] }),
                    listNamespacedNetworkPolicy: log('listNamespacedNetworkPolicy', { items: [] })
                },
                // CronJobs, Jobs and HPAs: the host lends no batch/autoscaling API, they come through the generic one.
                crdApi: {
                    getNamespacedCustomObject: log('getNamespacedCustomObject', { spec: {}, status: {} }),
                    listNamespacedCustomObject: log('listNamespacedCustomObject', { items: [] })
                }
            },
            ...over
        }
    }
}

// ── the contract ─────────────────────────────────────────────────────────────────────────────────────

test('declara sus trece tools, todas de lectura (0.2.4: read_objects, solo para el código)', () => {
    assert.equal(toolset.id, 'k8s-describe')
    assert.deepEqual(toolset.requires, [commonAi.ECapability.K8S])
    assert.equal(toolset.tools.length, 13)
    assert.deepEqual(toolset.tools.filter(t => t.codeOnly).map(t => t.name), ['read_objects'])
    // get_namespace_data came over from k8s-inventory on 2026-09-17: describing a namespace belongs to this package.
    assert.ok(toolset.tools.find(t => t.name === 'get_namespace_data'))
    // 0.2.2 · it was get_space_data, and a model asked for a get_workspace_data that does not exist: the old name is gone.
    assert.equal(toolset.tools.find(t => t.name === 'get_space_data'), undefined)
    assert.deepEqual([...new Set(toolset.tools.map(t => t.effect))], [commonAi.EToolEffect.READ])
})

test('lo que enseña variables de entorno en claro NO es public', () => {
    // A pod or controller manifest carries the env with their values; that is where people put passwords
    // without realising. A Service or a Namespace does not have that problem.
    const s = (n) => tool(n).sensitivity
    const { INTERNAL, PUBLIC } = commonAi.EToolSensitivity

    assert.deepEqual(
        ['get_pod_yaml', 'get_deployment_yaml', 'get_controller_yaml', 'get_rollout_history'].map(s),
        [INTERNAL, INTERNAL, INTERNAL, INTERNAL]
    )
    assert.deepEqual(
        ['describe_pod', 'describe_service', 'get_service_yaml', 'get_ingress_yaml', 'get_namespace_yaml'].map(s),
        [PUBLIC, PUBLIC, PUBLIC, PUBLIC, PUBLIC]
    )
})

test('sin cluster, la tool lo dice en vez de reventar por dentro', async () => {
    await assert.rejects(() => tool('describe_pod').execute({ namespace: 'n', name: 'p' }, { trace: () => {} }), /describe_pod.*cluster access/)
})

// ── describe_pod ─────────────────────────────────────────────────────────────────────────────────────

test('resuelve quien manda de verdad: pod -> ReplicaSet -> Deployment', async () => {
    // Without this hop, the model would receive the ReplicaSet's name and would call get_rollout_history
    // with a name that does not exist as a Deployment.
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = async () => ({
        metadata: { ownerReferences: [{ kind: 'ReplicaSet', name: 'api-7f66' }] }, spec: {}, status: {}
    })
    host.k8s.appsApi.readNamespacedReplicaSet = async () => ({
        metadata: { ownerReferences: [{ kind: 'Deployment', name: 'api' }] }
    })

    const res = await tool('describe_pod').execute({ namespace: 'prod', name: 'api-1' }, host)
    assert.deepEqual(res.controlledBy, { kind: 'Deployment', name: 'api' })
})

test('si el ReplicaSet no se puede leer, se informa del ReplicaSet y no se pierde el pod', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = async () => ({
        metadata: { ownerReferences: [{ kind: 'ReplicaSet', name: 'api-7f66' }] }, spec: {}, status: { phase: 'Running' }
    })
    host.k8s.appsApi.readNamespacedReplicaSet = async () => { throw new Error('403 forbidden') }

    const res = await tool('describe_pod').execute({ namespace: 'prod', name: 'api-1' }, host)
    assert.deepEqual(res.controlledBy, { kind: 'ReplicaSet', name: 'api-7f66' })
    assert.equal(res.phase, 'Running')   // un fallo al resolver el dueño no tumba el describe entero
})

test('un StatefulSet manda directamente, sin salto intermedio', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = async () => ({
        metadata: { ownerReferences: [{ kind: 'StatefulSet', name: 'db' }] }, spec: {}, status: {}
    })

    const res = await tool('describe_pod').execute({ namespace: 'prod', name: 'db-0' }, host)
    assert.deepEqual(res.controlledBy, { kind: 'StatefulSet', name: 'db' })
    assert.equal(calls.some(c => c.name === 'readNamespacedReplicaSet'), false)
})

test('la procedencia del codigo sale de las anotaciones OCI, con respaldo kwirth', async () => {
    const { host } = fakeHost()
    const conAnotaciones = (ann) => async () => ({ metadata: { annotations: ann }, spec: {}, status: {} })

    host.k8s.coreApi.readNamespacedPod = conAnotaciones({
        'org.opencontainers.image.source': 'https://github.com/acme/api',
        'org.opencontainers.image.revision': 'abc123'
    })
    assert.deepEqual((await tool('describe_pod').execute({ namespace: 'p', name: 'x' }, host)).source,
        { repo: 'https://github.com/acme/api', revision: 'abc123' })

    host.k8s.coreApi.readNamespacedPod = conAnotaciones({ 'kwirth.io/source-repo': 'acme/api', 'kwirth.io/source-ref': 'v2' })
    assert.deepEqual((await tool('describe_pod').execute({ namespace: 'p', name: 'x' }, host)).source,
        { repo: 'acme/api', revision: 'v2' })

    host.k8s.coreApi.readNamespacedPod = conAnotaciones({})
    assert.equal((await tool('describe_pod').execute({ namespace: 'p', name: 'x' }, host)).source, undefined)
})

test('el estado de un contenedor conserva por que murio el anterior', async () => {
    // exitCode 137 = OOMKilled. It is the datum that categorises the failure, and it lives in lastState, not in state.
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = async () => ({
        metadata: {}, spec: {},
        status: {
            containerStatuses: [{
                name: 'app', image: 'api:1.2', imageID: 'sha256:deadbeef', ready: false, restartCount: 5,
                state: { waiting: { reason: 'CrashLoopBackOff', message: 'back-off 5m' } },
                lastState: { terminated: { reason: 'OOMKilled', exitCode: 137, signal: 9, finishedAt: 'ayer' } }
            }]
        }
    })

    const c = (await tool('describe_pod').execute({ namespace: 'p', name: 'x' }, host)).containers[0]
    assert.deepEqual(c.state, { waiting: { reason: 'CrashLoopBackOff', message: 'back-off 5m' } })
    assert.deepEqual(c.lastTerminated, { reason: 'OOMKilled', exitCode: 137, signal: 9, finishedAt: 'ayer' })
    assert.equal(c.imageID, 'sha256:deadbeef')   // el digest delata una etiqueta mutable re-publicada
})

test('a CPU with no suffix says its unit: cores', async () => {
    // A bot read `cpu: "200"` as 200 millicores (2026-12-16). What carries its suffix, and the memory, stay as they are.
    const { host } = fakeHost()
    const containers = [
        { name: 'big', resources: { requests: { cpu: '200', memory: '1Gi' }, limits: { cpu: '250m' } } },
        { name: 'one', resources: { requests: { cpu: '1' }, limits: { cpu: '0.5' } } },
        { name: 'memory-only', resources: { limits: { memory: '64Mi' } } },
        { name: 'empty', resources: {} },
        { name: 'none' }
    ]
    const expected = [
        { requests: { cpu: '200 cores', memory: '1Gi' }, limits: { cpu: '250m' } },
        { requests: { cpu: '1 core' }, limits: { cpu: '0.5 cores' } },
        { limits: { memory: '64Mi' } },
        {},
        undefined
    ]
    host.k8s.coreApi.readNamespacedPod = async () => ({ metadata: {}, spec: { containers }, status: {} })
    host.k8s.appsApi.readNamespacedDeployment = async () => ({ spec: { template: { spec: { containers } } }, status: {} })
    host.k8s.appsApi.listNamespacedReplicaSet = async () => ({
        items: [{ metadata: { name: 'x-1', ownerReferences: [{ kind: 'Deployment', name: 'x' }] }, spec: { template: { spec: { containers } } } }]
    })

    const pod = await tool('describe_pod').execute({ namespace: 'p', name: 'x-1' }, host)
    const controller = await tool('describe_controller').execute({ namespace: 'p', kind: 'Deployment', name: 'x' }, host)
    const history = await tool('get_rollout_history').execute({ namespace: 'p', name: 'x' }, host)
    assert.deepEqual(pod.spec.containers.map(c => c.resources), expected)
    assert.deepEqual(controller.template.containers.map(c => c.resources), expected)
    assert.deepEqual(history.revisions[0].containers.map(c => c.resources), expected)
    // the object of the cluster is not written on
    assert.equal(containers[0].resources.requests.cpu, '200')
})

// ── describe_service ─────────────────────────────────────────────────────────────────────────────────

test('los endpoints distinguen los que sirven de los que no', async () => {
    // Empty endpoints, or all of them not-ready, is THE answer to "why is no traffic arriving".
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedService = async () => ({ spec: { type: 'ClusterIP', selector: { app: 'api' } }, status: {} })
    host.k8s.coreApi.readNamespacedEndpoints = async () => ({
        subsets: [{
            ports: [{ port: 8080 }],
            addresses: [{ ip: '10.1.0.1', targetRef: { kind: 'Pod', name: 'api-1' } }],
            notReadyAddresses: [{ ip: '10.1.0.2', targetRef: { kind: 'Pod', name: 'api-2' } }]
        }]
    })

    const res = await tool('describe_service').execute({ namespace: 'prod', name: 'api' }, host)

    assert.equal(res.endpointCount, 2)
    assert.deepEqual(res.endpoints.map(e => [e.ip, e.ready, e.targetRef]), [
        ['10.1.0.1', true, 'Pod/api-1'],
        ['10.1.0.2', false, 'Pod/api-2']
    ])
    assert.deepEqual(res.endpoints[0].ports, [8080])
})

test('si no se pueden leer los endpoints, el servicio se describe igual', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedService = async () => ({ spec: { type: 'NodePort' }, status: {} })
    host.k8s.coreApi.readNamespacedEndpoints = async () => { throw new Error('403 forbidden') }

    const res = await tool('describe_service').execute({ namespace: 'prod', name: 'api' }, host)
    assert.equal(res.error, undefined)
    assert.equal(res.type, 'NodePort')
    assert.equal(res.endpointCount, 0)
})

// ── describe_controller ──────────────────────────────────────────────────────────────────────────────

test('cada kind se lee con su llamada', async () => {
    const { host, calls } = fakeHost()
    for (const kind of ['Deployment', 'StatefulSet', 'DaemonSet', 'ReplicaSet']) {
        await tool('describe_controller').execute({ namespace: 'p', kind, name: 'x' }, host)
    }
    assert.deepEqual(calls.map(c => c.name), [
        'readNamespacedDeployment', 'readNamespacedStatefulSet', 'readNamespacedDaemonSet', 'readNamespacedReplicaSet'
    ])
})

test('0.2.3 · CronJob and Job are read through the generic API, with their own group/version/plural', async () => {
    // k8s-ops can suspend, trigger and rerun them: a kind a tool can change has to be readable.
    const { host, calls } = fakeHost()
    await tool('describe_controller').execute({ namespace: 'p', kind: 'CronJob', name: 'report' }, host)
    await tool('get_controller_yaml').execute({ namespace: 'p', kind: 'Job', name: 'import' }, host)
    assert.deepEqual(calls.map(c => c.p), [
        { group: 'batch', version: 'v1', plural: 'cronjobs', namespace: 'p', name: 'report' },
        { group: 'batch', version: 'v1', plural: 'jobs', namespace: 'p', name: 'import' }
    ])
})

test('0.2.3 · a CronJob is described by its schedule and runs, not by replicas', async () => {
    const { host } = fakeHost()
    host.k8s.crdApi.getNamespacedCustomObject = async () => ({
        spec: {
            schedule: '30 5 * * *', suspend: true, concurrencyPolicy: 'Forbid',
            jobTemplate: { spec: { template: { spec: { containers: [{ name: 'main', image: 'busybox:1.36' }] } } } }
        },
        status: { lastScheduleTime: '2026-12-11T05:30:00Z', active: [{ name: 'report-1' }] }
    })

    const res = await tool('describe_controller').execute({ namespace: 'p', kind: 'CronJob', name: 'report' }, host)

    assert.equal(res.schedule, '30 5 * * *')
    assert.equal(res.suspend, true)
    assert.equal(res.concurrencyPolicy, 'Forbid')
    assert.equal(res.lastScheduleTime, '2026-12-11T05:30:00Z')
    assert.deepEqual(res.activeJobs, ['report-1'])
    assert.equal(res.template.containers[0].image, 'busybox:1.36')
    assert.equal(res.replicas, undefined)
})

test('0.2.3 · a CronJob never suspended says so: false, not undefined', async () => {
    const { host } = fakeHost()
    host.k8s.crdApi.getNamespacedCustomObject = async () => ({ spec: { schedule: '0 3 * * *' }, status: {} })
    const res = await tool('describe_controller').execute({ namespace: 'p', kind: 'CronJob', name: 'report' }, host)
    assert.equal(res.suspend, false)
    assert.deepEqual(res.activeJobs, [])
})

test('0.2.3 · a Job says how its runs ended, why, and which CronJob created it', async () => {
    const { host } = fakeHost()
    host.k8s.crdApi.getNamespacedCustomObject = async () => ({
        metadata: { ownerReferences: [{ kind: 'CronJob', name: 'report' }] },
        spec: { backoffLimit: 0, completions: 1, template: { spec: { containers: [{ name: 'main', image: 'busybox:1.36' }] } } },
        status: { failed: 1, startTime: 't0', conditions: [{ type: 'Failed', status: 'True', reason: 'BackoffLimitExceeded', message: 'Job has reached the specified backoff limit' }] }
    })

    const res = await tool('describe_controller').execute({ namespace: 'p', kind: 'Job', name: 'report-1' }, host)

    assert.deepEqual(res.createdBy, { kind: 'CronJob', name: 'report' })
    assert.deepEqual(res.runs, { active: 0, succeeded: 0, failed: 1 })
    assert.equal(res.backoffLimit, 0)
    assert.equal(res.conditions[0].reason, 'BackoffLimitExceeded')
})

test('0.2.3 · a Job nobody scheduled has no createdBy', async () => {
    const { host } = fakeHost()
    host.k8s.crdApi.getNamespacedCustomObject = async () => ({ metadata: { ownerReferences: [] }, spec: {}, status: { succeeded: 1 } })
    const res = await tool('describe_controller').execute({ namespace: 'p', kind: 'Job', name: 'import' }, host)
    assert.equal(res.createdBy, undefined)
    assert.deepEqual(res.runs, { active: 0, succeeded: 1, failed: 0 })
})

test('0.2.3 · a CronJob that does not exist comes back as data', async () => {
    const { host } = fakeHost()
    host.k8s.crdApi.getNamespacedCustomObject = async () => { throw new Error('404 not found') }
    assert.deepEqual(await tool('describe_controller').execute({ namespace: 'p', kind: 'CronJob', name: 'ghost' }, host), { error: '404 not found' })
})

test('un DaemonSet informa de sus contadores, no de replicas a cero', async () => {
    // A DaemonSet has no replicas: it has nodes where it is meant to run. Reading spec.replicas would give 0 and
    // pareceria caido estando perfectamente.
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDaemonSet = async () => ({
        spec: { updateStrategy: { type: 'RollingUpdate' } },
        status: { desiredNumberScheduled: 3, currentNumberScheduled: 3, numberReady: 2, numberAvailable: 2, updatedNumberScheduled: 3 }
    })

    const res = await tool('describe_controller').execute({ namespace: 'p', kind: 'DaemonSet', name: 'agent' }, host)
    assert.deepEqual(res.replicas, { desired: 3, current: 3, ready: 2, available: 2, updated: 3 })
    assert.equal(res.strategy, 'RollingUpdate')
})

test('un Deployment informa de replicas, con ceros explicitos si no hay nada listo', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => ({
        spec: { replicas: 3, strategy: { type: 'RollingUpdate' } },
        status: { conditions: [{ type: 'Progressing', status: 'False', reason: 'ProgressDeadlineExceeded', message: 'timed out' }] }
    })

    const res = await tool('describe_controller').execute({ namespace: 'p', kind: 'Deployment', name: 'api' }, host)
    assert.deepEqual(res.replicas, { desired: 3, ready: 0, available: 0, updated: 0 })
    assert.deepEqual(res.conditions[0], { type: 'Progressing', status: 'False', reason: 'ProgressDeadlineExceeded', message: 'timed out' })
})

// ── get_rollout_history ──────────────────────────────────────────────────────────────────────────────

test('solo cuenta los ReplicaSets de ESE deployment, y los ordena del mas nuevo al mas viejo', async () => {
    const { host } = fakeHost()
    const rs = (revision, name, owner) => ({
        metadata: { name, annotations: { 'deployment.kubernetes.io/revision': String(revision) }, ownerReferences: [{ kind: 'Deployment', name: owner }] },
        spec: { replicas: 1, template: { spec: { containers: [{ name: 'app', image: `api:${revision}` }] } } },
        status: { readyReplicas: 1 }
    })
    host.k8s.appsApi.listNamespacedReplicaSet = async () => ({ items: [rs(1, 'api-a', 'api'), rs(3, 'api-c', 'api'), rs(2, 'api-b', 'otro')] })

    const res = await tool('get_rollout_history').execute({ namespace: 'prod', name: 'api' }, host)

    assert.equal(res.revisionCount, 2)                            // el de 'otro' no entra
    assert.deepEqual(res.revisions.map(r => r.revision), [3, 1])  // la mas nueva primero
    assert.equal(res.revisions[0].containers[0].image, 'api:3')
})

test('every revision says which code it ran (OCI annotations of its pod template); without them, none', async () => {
    // Without this, a regression that came in with a deploy has no "previous commit" to compare against: describe_pod
    // only gives the source of the pod running NOW.
    const { host } = fakeHost()
    const rs = (revision, annotations) => ({
        metadata: { name: `api-${revision}`, annotations: { 'deployment.kubernetes.io/revision': String(revision) }, ownerReferences: [{ kind: 'Deployment', name: 'api' }] },
        spec: { replicas: 1, template: { metadata: { annotations }, spec: { containers: [{ name: 'app', image: 'api:latest' }] } } },
        status: {}
    })
    host.k8s.appsApi.listNamespacedReplicaSet = async () => ({ items: [
        rs(1, { 'org.opencontainers.image.source': 'https://git.example/team/api', 'org.opencontainers.image.revision': 'aaa111' }),
        rs(2, { 'org.opencontainers.image.source': 'https://git.example/team/api', 'org.opencontainers.image.revision': 'bbb222' }),
        rs(3, { 'kwirth.io/source-repo': 'https://git.example/team/api', 'kwirth.io/source-ref': 'ccc333' }),
        rs(4, undefined)
    ] })

    const res = await tool('get_rollout_history').execute({ namespace: 'prod', name: 'api' }, host)

    assert.deepEqual(res.revisions.map(r => r.source), [
        undefined,                                                         // no annotations: nothing invented
        { repo: 'https://git.example/team/api', revision: 'ccc333' },      // the kwirth.io keys back the OCI ones
        { repo: 'https://git.example/team/api', revision: 'bbb222' },
        { repo: 'https://git.example/team/api', revision: 'aaa111' }
    ])
})

test('0.2.3 · the history of a Deployment that does not exist is SAID, never «0 revisions» (audit 2026-12-12)', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => { throw Object.assign(new Error('deployments.apps "ghost" not found'), { code: 404 }) }
    host.k8s.appsApi.listNamespacedReplicaSet = async () => { throw new Error('must not be listed') }
    assert.deepEqual(await tool('get_rollout_history').execute({ namespace: 'prod', name: 'ghost' }, host), { error: 'Deployment prod/ghost does not exist' })
})

test('0.2.3 · a Deployment that cannot be read for another reason (RBAC) still gives its history', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => { throw Object.assign(new Error('forbidden'), { code: 403 }) }
    host.k8s.appsApi.listNamespacedReplicaSet = async () => ({ items: [] })
    assert.equal((await tool('get_rollout_history').execute({ namespace: 'prod', name: 'api' }, host)).revisionCount, 0)
})

test('el env de cada revision lleva el valor Y de donde sale', async () => {
    // The value, so revisions can be compared; the provenance, to know which one has to be looked at
    // separately (a change inside a ConfigMap creates no revision).
    const { host } = fakeHost()
    host.k8s.appsApi.listNamespacedReplicaSet = async () => ({
        items: [{
            metadata: { name: 'api-a', annotations: { 'deployment.kubernetes.io/revision': '1' }, ownerReferences: [{ kind: 'Deployment', name: 'api' }] },
            spec: { replicas: 1, template: { spec: { containers: [{ name: 'app', env: [
                { name: 'LEVEL', value: 'debug' },
                { name: 'PASS', valueFrom: { secretKeyRef: { name: 'creds', key: 'pass' } } },
                { name: 'CFG', valueFrom: { configMapKeyRef: { name: 'conf', key: 'k' } } },
                { name: 'POD_IP', valueFrom: { fieldRef: { fieldPath: 'status.podIP' } } }
            ] }] } } },
            status: {}
        }]
    })

    const env = (await tool('get_rollout_history').execute({ namespace: 'p', name: 'api' }, host)).revisions[0].containers[0].env

    assert.deepEqual(env, [
        { name: 'LEVEL', value: 'debug', from: undefined },
        { name: 'PASS', value: undefined, from: 'secret:creds/pass' },
        { name: 'CFG', value: undefined, from: 'configMap:conf/k' },
        { name: 'POD_IP', value: undefined, from: 'field:status.podIP' }
    ])
})

// ── manifests ────────────────────────────────────────────────────────────────────────────────────────

test('los manifests se devuelven tal cual vienen', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = async () => ({ kind: 'Pod', metadata: { name: 'api-1' } })
    assert.deepEqual(await tool('get_pod_yaml').execute({ namespace: 'p', name: 'api-1' }, host), { kind: 'Pod', metadata: { name: 'api-1' } })
})

test('get_controller_yaml tambien despacha por kind', async () => {
    const { host, calls } = fakeHost()
    await tool('get_controller_yaml').execute({ namespace: 'p', kind: 'StatefulSet', name: 'db' }, host)
    assert.equal(calls[0].name, 'readNamespacedStatefulSet')
})

test('un fallo del cluster vuelve como dato en cualquiera de las once', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespace = async () => { throw new Error('404 not found') }
    assert.deepEqual(await tool('get_namespace_yaml').execute({ name: 'nope' }, host), { error: '404 not found' })
})

test('toda invocacion deja traza con sus argumentos', async () => {
    const { host, traced } = fakeHost()
    await tool('describe_controller').execute({ namespace: 'prod', kind: 'DaemonSet', name: 'agent' }, host)
    assert.deepEqual(traced[0], { tool: 'describe_controller', args: { namespace: 'prod', kind: 'DaemonSet', name: 'agent' } })
})

// ── get_namespace_data (arrived from k8s-inventory) ──────────────────────────────────────────────────────

test('describir un namespace sobrevive a que falten quotas y limitranges', async () => {
    // It is usually missing RBAC for THOSE resources. Their absence must not hide the rest of the namespace.
    const { host } = fakeHost()
    host.k8s.coreApi.listNamespacedPod = async () => ({ items: [{ metadata: { name: 'api-1' }, status: { phase: 'Running', containerStatuses: [{ restartCount: 3 }] }, spec: {} }] })
    host.k8s.coreApi.listNamespacedConfigMap = async () => ({ items: [{ metadata: { name: 'conf' } }] })
    host.k8s.coreApi.listNamespacedResourceQuota = async () => { throw new Error('forbidden') }
    host.k8s.coreApi.listNamespacedLimitRange = async () => { throw new Error('forbidden') }
    host.k8s.appsApi.listNamespacedDeployment = async () => ({ items: [] })
    host.k8s.coreApi.listNamespacedService = async () => ({ items: [] })

    const res = await tool('get_namespace_data').execute({ namespace: 'kube-system' }, host)

    assert.equal(res.error, undefined)
    assert.deepEqual(res.resourceQuotas, [])
    // 0.3.0 · objects a tool creates and deletes now: one not read is SAID, not an empty list
    assert.deepEqual(Object.keys(res.unreadable).sort(), ['LimitRange', 'ResourceQuota'])
    assert.equal(res.namespace, 'kube-system')
    assert.equal(res.pods[0].restartCount, 3)
    assert.deepEqual(res.configMaps, ['conf'])
})

// A namespace with one of each kind a write tool can touch. The fakes answer by plural (generic API) or by method.
const fullNamespace = (host) => {
    host.k8s.coreApi.listNamespacedPod = async () => ({ items: [] })
    host.k8s.coreApi.listNamespacedConfigMap = async () => ({ items: [] })
    host.k8s.coreApi.listNamespacedResourceQuota = async () => ({ items: [] })
    host.k8s.coreApi.listNamespacedLimitRange = async () => ({ items: [] })
    host.k8s.coreApi.listNamespacedService = async () => ({ items: [] })
    host.k8s.coreApi.listNamespacedSecret = async () => ({ items: [{ metadata: { name: 'db-creds' }, type: 'Opaque', data: { pass: 'eDk=' } }] })
    host.k8s.appsApi.listNamespacedDeployment = async () => ({ items: [] })
    host.k8s.appsApi.listNamespacedStatefulSet = async () => ({ items: [{ metadata: { name: 'db' }, spec: { replicas: 1, template: { spec: { containers: [{ image: 'postgres:16' }] } } }, status: { readyReplicas: 1 } }] })
    host.k8s.appsApi.listNamespacedDaemonSet = async () => ({ items: [{ metadata: { name: 'agent' }, spec: {}, status: { desiredNumberScheduled: 2, numberReady: 2 } }] })
    host.k8s.networkApi.listNamespacedIngress = async () => ({ items: [{ metadata: { name: 'shop' }, spec: { rules: [{ host: 'shop.local' }, {}] } }] })
    const byPlural = {
        cronjobs: [{ metadata: { name: 'report' }, spec: { schedule: '30 5 * * *' }, status: { active: [{ name: 'report-1' }] } }],
        jobs: [{ metadata: { name: 'report-1', ownerReferences: [{ kind: 'CronJob', name: 'report' }] }, status: { failed: 1 } }],
        horizontalpodautoscalers: [{ metadata: { name: 'web' }, spec: { scaleTargetRef: { kind: 'Deployment', name: 'web' }, minReplicas: 2, maxReplicas: 5 }, status: { currentReplicas: 2 } }]
    }
    host.k8s.crdApi.listNamespacedCustomObject = async ({ plural }) => ({ items: byPlural[plural] })
}

test('0.2.3 · the namespace rollup lists every kind a write tool can touch', async () => {
    // It listed five kinds and called itself the namespace's rollup: a bot read "there is no CronJob" from it with one there.
    const { host } = fakeHost()
    fullNamespace(host)

    const res = await tool('get_namespace_data').execute({ namespace: 'p' }, host)

    assert.equal(res.error, undefined)
    assert.deepEqual(res.statefulSets, [{ name: 'db', replicas: 1, readyReplicas: 1, image: 'postgres:16' }])
    assert.deepEqual(res.daemonSets, [{ name: 'agent', desired: 2, ready: 2, image: undefined }])
    assert.deepEqual(res.cronJobs, [{ name: 'report', schedule: '30 5 * * *', suspend: false, lastScheduleTime: undefined, lastSuccessfulTime: undefined, activeJobs: 1 }])
    assert.deepEqual(res.jobs, [{ name: 'report-1', createdBy: 'report', active: 0, succeeded: 0, failed: 1, completionTime: undefined }])
    assert.deepEqual(res.horizontalPodAutoscalers, [{ name: 'web', target: 'Deployment/web', minReplicas: 2, maxReplicas: 5, currentReplicas: 2, desiredReplicas: undefined }])
    assert.deepEqual(res.ingresses, [{ name: 'shop', hosts: ['shop.local'] }])
    assert.deepEqual(res.unreadable, {})
})

test('0.2.3 · of a Secret, the rollup gives the name and the type, NEVER its data', async () => {
    const { host } = fakeHost()
    fullNamespace(host)
    const res = await tool('get_namespace_data').execute({ namespace: 'p' }, host)
    assert.deepEqual(res.secrets, [{ name: 'db-creds', type: 'Opaque' }])
    assert.equal(JSON.stringify(res).includes('eDk='), false)
})

test('0.2.3 · a kind that cannot be read is SAID, not returned as an empty list', async () => {
    // An empty list reads as "there is none", the very mistake 0.2.3 fixes. The rest of the namespace still comes.
    const { host } = fakeHost()
    fullNamespace(host)
    host.k8s.crdApi.listNamespacedCustomObject = async ({ plural }) => {
        if (plural === 'cronjobs') throw new Error('cronjobs.batch is forbidden')
        return { items: [] }
    }
    host.k8s.coreApi.listNamespacedSecret = async () => { throw new Error('secrets is forbidden') }

    const res = await tool('get_namespace_data').execute({ namespace: 'p' }, host)

    assert.equal(res.error, undefined)
    assert.deepEqual(res.unreadable, { CronJob: 'cronjobs.batch is forbidden', Secret: 'secrets is forbidden' })
    assert.equal(res.statefulSets.length, 1)
})

test('0.2.3 · a namespace that does not exist is SAID, never described as empty (battery missing-18, chained-11)', async () => {
    // Kubernetes lists a missing namespace as empty: a bot told the user it existed and had nothing in it.
    const { host } = fakeHost()
    fullNamespace(host)
    let listed = false
    host.k8s.coreApi.listNamespacedPod = async () => { listed = true; return { items: [] } }
    host.k8s.coreApi.readNamespace = async () => { throw Object.assign(new Error('namespaces "ghost" not found'), { code: 404 }) }

    const res = await tool('get_namespace_data').execute({ namespace: 'ghost' }, host)

    assert.deepEqual(res, { error: "Namespace 'ghost' does not exist" })
    assert.equal(listed, false, 'nothing is listed of a namespace that is not there')
})

test('0.2.3 · any other failure reading the namespace (RBAC) does not stop the rollup, as before', async () => {
    const { host } = fakeHost()
    fullNamespace(host)
    host.k8s.coreApi.readNamespace = async () => { throw Object.assign(new Error('namespaces "p" is forbidden'), { code: 403 }) }

    const res = await tool('get_namespace_data').execute({ namespace: 'p' }, host)

    assert.equal(res.error, undefined)
    assert.equal(res.status, undefined)
    assert.equal(res.statefulSets.length, 1)
})

test('0.2.3 · the rollup reads the new kinds with their group, version and plural', async () => {
    const { host } = fakeHost()
    fullNamespace(host)
    const asked = []
    host.k8s.crdApi.listNamespacedCustomObject = async (p) => { asked.push(p); return { items: [] } }
    await tool('get_namespace_data').execute({ namespace: 'p' }, host)
    assert.deepEqual(asked, [
        { group: 'batch', version: 'v1', plural: 'cronjobs', namespace: 'p' },
        { group: 'batch', version: 'v1', plural: 'jobs', namespace: 'p' },
        { group: 'autoscaling', version: 'v2', plural: 'horizontalpodautoscalers', namespace: 'p' },
        { group: 'rbac.authorization.k8s.io', version: 'v1', plural: 'roles', namespace: 'p' },
        { group: 'rbac.authorization.k8s.io', version: 'v1', plural: 'rolebindings', namespace: 'p' },
        { group: 'policy', version: 'v1', plural: 'poddisruptionbudgets', namespace: 'p' }
    ])
})

test('0.3.0 · the rollup lists every kind IRIA K8s Deploy creates and deletes: replicaSets, claims, accounts, roles, bindings, policies, budgets', async () => {
    const { host } = fakeHost()
    fullNamespace(host)
    host.k8s.appsApi.listNamespacedReplicaSet = async () => ({ items: [{ metadata: { name: 'web-7f', ownerReferences: [{ kind: 'Deployment', name: 'web' }], annotations: { 'deployment.kubernetes.io/revision': '3' } }, spec: { replicas: 0 }, status: {} }] })
    host.k8s.coreApi.listNamespacedPersistentVolumeClaim = async () => ({ items: [{ metadata: { name: 'data' }, spec: { storageClassName: 'local-path', volumeName: 'pv-1', accessModes: ['ReadWriteOnce'], resources: { requests: { storage: '1Gi' } } }, status: { phase: 'Bound', capacity: { storage: '1Gi' } } }] })
    host.k8s.coreApi.listNamespacedServiceAccount = async () => ({ items: [{ metadata: { name: 'default' } }, { metadata: { name: 'bot' } }] })
    host.k8s.networkApi.listNamespacedNetworkPolicy = async () => ({ items: [{ metadata: { name: 'deny' }, spec: { podSelector: {}, policyTypes: ['Ingress'] } }] })
    const byPlural = {
        roles: [{ metadata: { name: 'reader' }, rules: [{ apiGroups: [''], resources: ['pods'], verbs: ['get'] }] }],
        rolebindings: [{ metadata: { name: 'bot-reader' }, roleRef: { kind: 'Role', name: 'reader' }, subjects: [{ kind: 'ServiceAccount', namespace: 'p', name: 'bot' }] }],
        poddisruptionbudgets: [{ metadata: { name: 'web' }, spec: { selector: { matchLabels: { app: 'web' } }, minAvailable: 1 }, status: { disruptionsAllowed: 1 } }]
    }
    host.k8s.crdApi.listNamespacedCustomObject = async ({ plural }) => ({ items: byPlural[plural] ?? [] })

    const res = await tool('get_namespace_data').execute({ namespace: 'p' }, host)

    assert.deepEqual(res.unreadable, {})
    assert.deepEqual(res.replicaSets, [{ name: 'web-7f', ownedBy: 'Deployment/web', revision: '3', replicas: 0, readyReplicas: 0 }])
    assert.deepEqual(res.persistentVolumeClaims, [{ name: 'data', status: 'Bound', size: '1Gi', storageClass: 'local-path', volume: 'pv-1', accessModes: ['ReadWriteOnce'] }])
    assert.deepEqual(res.serviceAccounts, ['default', 'bot'])
    assert.deepEqual(res.roles, [{ name: 'reader', rules: [{ apiGroups: [''], resources: ['pods'], verbs: ['get'] }] }])
    assert.deepEqual(res.roleBindings, [{ name: 'bot-reader', role: 'Role/reader', subjects: ['ServiceAccount/p/bot'] }])
    assert.deepEqual(res.networkPolicies, [{ name: 'deny', podSelector: {}, policyTypes: ['Ingress'], ingressRules: 0, egressRules: 0 }])
    assert.deepEqual(res.podDisruptionBudgets, [{ name: 'web', selector: { app: 'web' }, minAvailable: 1, maxUnavailable: undefined, disruptionsAllowed: 1 }])
})

// ── 0.2.4 · read_objects and objectsOf (validated 2026-12-12) ───────────────────────────────────────────

test('0.2.4 · read_objects: the manifest without managedFields nor the last-applied annotation; the rest as it is', async () => {
    const node = { metadata: { name: 'server-0', labels: { 'node-role.kubernetes.io/control-plane': 'true' }, managedFields: [{ manager: 'k3s' }], annotations: { 'kubectl.kubernetes.io/last-applied-configuration': '{}', 'k3s.io/hostname': 'server-0' } }, spec: { taints: [] } }
    const f = fakeHost()
    f.host.k8s.coreApi.readNode = async () => node
    const r = await tool('read_objects').execute({ objects: [{ kind: 'Node', name: 'server-0' }] }, f.host)
    assert.deepEqual(r, { objects: [{ ref: { kind: 'Node', name: 'server-0' }, object: { metadata: { name: 'server-0', labels: { 'node-role.kubernetes.io/control-plane': 'true' }, annotations: { 'k3s.io/hostname': 'server-0' } }, spec: { taints: [] } } }] })
    assert.ok(node.metadata.managedFields, 'what the client returned is not touched')
})

test('0.2.4 · read_objects: a ConfigMap and a Secret go WITHOUT their values, each key with its size in bytes', async () => {
    const f = fakeHost()
    f.host.k8s.coreApi.readNamespacedConfigMap = async () => ({ metadata: { name: 'cfg' }, data: { 'app.js': 'x'.repeat(682), LOG_LEVEL: 'debug' }, binaryData: { logo: Buffer.from('png!').toString('base64') } })
    f.host.k8s.coreApi.readNamespacedSecret = async () => ({ metadata: { name: 's' }, type: 'Opaque', data: { password: Buffer.from('hunter22').toString('base64') } })
    const r = await tool('read_objects').execute({ objects: [{ kind: 'ConfigMap', namespace: 'p', name: 'cfg' }, { kind: 'Secret', namespace: 'p', name: 's' }] }, f.host)
    assert.deepEqual(r.objects[0], { ref: { kind: 'ConfigMap', namespace: 'p', name: 'cfg' }, object: { metadata: { name: 'cfg' } }, valuesOmitted: { 'app.js': 682, LOG_LEVEL: 5, logo: 4 } })
    assert.deepEqual(r.objects[1], { ref: { kind: 'Secret', namespace: 'p', name: 's' }, object: { metadata: { name: 's' }, type: 'Opaque' }, valuesOmitted: { password: 8 } })
    assert.ok(!JSON.stringify(r).includes('debug') && !JSON.stringify(r).includes(Buffer.from('hunter22').toString('base64')), 'no value travels')
})

test('0.2.4 · read_objects: what cannot be read comes back as an error of that object, the rest is read', async () => {
    const f = fakeHost()
    f.host.k8s.coreApi.readNamespacedPod = async () => { throw new Error('pods "web" not found') }
    const r = await tool('read_objects').execute({ objects: [{ kind: 'Pod', namespace: 'p', name: 'web' }, { kind: 'Namespace', name: 'prod' }, { kind: 'Widget', namespace: 'p', name: 'w' }] }, f.host)
    assert.deepEqual(r.objects.map(o => o.error), ['pods "web" not found', undefined, "the kind 'Widget' is not read here"])
    assert.deepEqual(r.objects[1].object, { metadata: { name: 'prod' } })
})

test('0.2.4 · objectsOf: the final object of each call, never what a namespace holds; the *_yaml tools return it already', () => {
    assert.deepEqual(tool('describe_pod').objectsOf({ namespace: 'p', name: 'web-1' }, {}), [{ kind: 'Pod', namespace: 'p', name: 'web-1' }])
    assert.deepEqual(tool('describe_controller').objectsOf({ namespace: 'p', kind: 'CronJob', name: 'nightly' }, {}), [{ kind: 'CronJob', namespace: 'p', name: 'nightly' }])
    assert.deepEqual(tool('get_namespace_data').objectsOf({ namespace: 'p' }, {}), [{ kind: 'Namespace', name: 'p' }])
    assert.deepEqual(tool('get_rollout_history').objectsOf({ namespace: 'p', name: 'web' }, {}), [{ kind: 'Deployment', namespace: 'p', name: 'web' }])
    for (const t of ['get_pod_yaml', 'get_deployment_yaml', 'get_controller_yaml', 'get_service_yaml', 'get_ingress_yaml', 'get_namespace_yaml', 'read_objects']) assert.equal(tool(t).objectsOf, undefined, t)
})
