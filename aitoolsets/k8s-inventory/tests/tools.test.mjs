/*
    Harness of the `k8s-inventory` toolset. It runs against the built dist (the same way the core loads
    the package) and with FAKE Kubernetes clients: there is no cluster here, and there must not need to be
    — `npm test` has to pass on any machine. The real call to the cluster is what `verify.mjs` tests, by hand.

    What is pinned down is what S1's contract promises and is expensive to fix late:
      · a tool that needs a cluster and does not get one SAYS so, instead of blowing up inside
      · every invocation leaves a trace
      · the namespace filter picks the right call (namespaced vs all-namespaces)
      · the cluster's failures come back as DATA, not as an exception: the model has to be able to read them
*/
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const commonAi = require('@kwirthmagnify/kwirth-common-ai')
const commonAiBack = require('@kwirthmagnify/kwirth-common-ai/back')

// The bundle resolves the common packages against the core's back-end global; it is simulated to load it standalone.
globalThis.__kwirth_back__ = { kwirthCommonAi: commonAi, kwirthCommonAiBack: commonAiBack }

const toolset = require('../dist/back.js').default
const tool = (name) => {
    const t = toolset.tools.find(x => x.name === name)
    assert.ok(t, `no existe la tool '${name}'`)
    return t
}

/** Records which method was called, so WHICH one can be asserted — not merely that it returned something. */
const fakeK8s = (over = {}) => {
    const calls = []
    const log = (name, ret) => (...args) => { calls.push({ name, args }); return Promise.resolve(ret) }
    const k8s = {
        name: 'k3d-test',
        flavour: 'k3d',
        vcpus: 4,
        memory: 8 * 1024 * 1024 * 1024,
        nodes: new Map([['n1', { name: 'n1', ip: '10.0.0.1', maxPods: 110 }]]),
        coreApi: {
            listNamespace: log('listNamespace', { items: [{ metadata: { name: 'default', uid: 'u1' }, status: { phase: 'Active' } }] }),
            listNode: log('listNode', { items: [{ metadata: { name: 'n1' }, status: { capacity: { cpu: '4', memory: '8Ki' }, conditions: [{ type: 'Ready', status: 'True' }] }, spec: {} }] }),
            listNamespacedPod: log('listNamespacedPod', { items: [] }),
            listPodForAllNamespaces: log('listPodForAllNamespaces', { items: [] }),
            listNamespacedService: log('listNamespacedService', { items: [] }),
            listServiceForAllNamespaces: log('listServiceForAllNamespaces', { items: [] }),
            listNamespacedConfigMap: log('listNamespacedConfigMap', { items: [] }),
            listNamespacedResourceQuota: log('listNamespacedResourceQuota', { items: [] }),
            listNamespacedLimitRange: log('listNamespacedLimitRange', { items: [] }),
            readNamespace: log('readNamespace', { status: { phase: 'Active' }, metadata: { labels: {} } }),
            readNamespacedConfigMap: log('readNamespacedConfigMap', { metadata: { resourceVersion: '7', managedFields: [{ time: new Date('2026-01-02T03:04:05Z') }] } }),
            readNamespacedSecret: log('readNamespacedSecret', { metadata: { resourceVersion: '9', managedFields: [] , creationTimestamp: new Date('2025-12-31T00:00:00Z') } })
        },
        appsApi: {
            listNamespacedDeployment: log('listNamespacedDeployment', { items: [] }),
            listDeploymentForAllNamespaces: log('listDeploymentForAllNamespaces', { items: [] }),
            listNamespacedStatefulSet: log('listNamespacedStatefulSet', { items: [] }),
            listStatefulSetForAllNamespaces: log('listStatefulSetForAllNamespaces', { items: [] }),
            listNamespacedDaemonSet: log('listNamespacedDaemonSet', { items: [] }),
            listDaemonSetForAllNamespaces: log('listDaemonSetForAllNamespaces', { items: [] }),
            listNamespacedReplicaSet: log('listNamespacedReplicaSet', { items: [] }),
            listReplicaSetForAllNamespaces: log('listReplicaSetForAllNamespaces', { items: [] }),
            readNamespacedDeployment: log('readNamespacedDeployment', { spec: { template: { spec: {} } } })
        },
        networkApi: {
            listNamespacedIngress: log('listNamespacedIngress', { items: [] }),
            listIngressForAllNamespaces: log('listIngressForAllNamespaces', { items: [] })
        },
        // CronJobs, Jobs and HPAs: the host lends no batch/autoscaling API, they come through the generic one.
        crdApi: {
            listNamespacedCustomObject: log('listNamespacedCustomObject', { items: [] }),
            listClusterCustomObject: log('listClusterCustomObject', { items: [] })
        },
        ...over
    }
    return { k8s, calls }
}

const fakeHost = (over = {}) => {
    const { k8s, calls } = fakeK8s()
    const traced = []
    return { host: { trace: (t, a) => traced.push({ tool: t, args: a }), k8s, ...over }, calls, traced }
}

// ── the contract ─────────────────────────────────────────────────────────────────────────────────────

test('el toolset declara lo que necesita y sus ocho tools (0.3.0: list_cluster_resources)', () => {
    assert.equal(toolset.id, 'k8s-inventory')
    assert.equal(toolset.version, '0.3.0')
    assert.deepEqual(toolset.requires, [commonAi.ECapability.K8S])
    assert.equal(toolset.tools.length, 8)
    // get_namespace_data (then get_space_data) went to k8s-describe on 2026-09-17: it describes ONE namespace, and
    // that belongs to that package. If it shows up here again, somebody has undone the decision by accident.
    assert.equal(toolset.tools.find(t => t.name === 'get_namespace_data' || t.name === 'get_space_data'), undefined)
    // None of them writes: it is an inventory. If one stopped being READ, this test stops it.
    assert.deepEqual([...new Set(toolset.tools.map(t => t.effect))], [commonAi.EToolEffect.READ])
})

// ── 0.3.0 · list_cluster_resources ─────────────────────────────────────────────────────────────────────

const clusterObjects = (host, byPlural, pvs = []) => {
    host.k8s.coreApi.listPersistentVolume = async () => ({ items: pvs })
    host.k8s.crdApi.listClusterCustomObject = async ({ plural }) => {
        if (byPlural[plural] instanceof Error) throw byPlural[plural]
        return { items: byPlural[plural] ?? [] }
    }
}

test('🔴 0.3.0 · list_cluster_resources: volumes, classes, roles and bindings; Kubernetes\' own RBAC hidden and COUNTED', async () => {
    const { host } = fakeHost()
    clusterObjects(host, {
        storageclasses: [{ metadata: { name: 'local-path', annotations: { 'storageclass.kubernetes.io/is-default-class': 'true' } }, provisioner: 'rancher.io/local-path', reclaimPolicy: 'Delete' }],
        clusterroles: [{ metadata: { name: 'reader' }, rules: [{ verbs: ['get'] }] }, { metadata: { name: 'system:node' } }, { metadata: { name: 'admin', labels: { 'kubernetes.io/bootstrapping': 'rbac-defaults' } } }],
        clusterrolebindings: [{ metadata: { name: 'ops' }, roleRef: { name: 'reader' }, subjects: [{ kind: 'ServiceAccount', namespace: 'tools', name: 'bot' }] }, { metadata: { name: 'system:kube-dns' } }]
    }, [{ metadata: { name: 'pv-1' }, spec: { capacity: { storage: '1Gi' }, persistentVolumeReclaimPolicy: 'Delete', storageClassName: 'local-path', claimRef: { namespace: 'demo', name: 'data' } }, status: { phase: 'Bound' } }])
    const res = await tool('list_cluster_resources').execute({}, host)
    assert.deepEqual(res.persistentVolumes, [{ name: 'pv-1', status: 'Bound', size: '1Gi', reclaimPolicy: 'Delete', storageClass: 'local-path', claim: 'demo/data' }])
    assert.deepEqual(res.storageClasses, [{ name: 'local-path', provisioner: 'rancher.io/local-path', reclaimPolicy: 'Delete', isDefault: true }])
    assert.deepEqual(res.clusterRoles.map(r => r.name), ['reader'])
    assert.deepEqual(res.clusterRoleBindings, [{ name: 'ops', role: 'reader', subjects: ['ServiceAccount/tools/bot'] }])
    assert.equal(res.systemHidden, 3)
    assert.deepEqual(res.unreadable, {})
    const all = await tool('list_cluster_resources').execute({ includeSystem: true }, host)
    assert.equal(all.clusterRoles.length, 3)
    assert.equal(all.systemHidden, 0)
    assert.deepEqual(tool('list_cluster_resources').objectsOf({}, res), [
        { kind: 'PersistentVolume', name: 'pv-1' }, { kind: 'StorageClass', name: 'local-path' },
        { kind: 'ClusterRole', name: 'reader' }, { kind: 'ClusterRoleBinding', name: 'ops' }
    ])
})

test('0.3.0 · list_cluster_resources: a kind that cannot be read is SAID; the rest still comes', async () => {
    const { host } = fakeHost()
    clusterObjects(host, { clusterroles: new Error('clusterroles is forbidden'), storageclasses: [{ metadata: { name: 'fast' } }] })
    const res = await tool('list_cluster_resources').execute({}, host)
    assert.deepEqual(res.unreadable, { ClusterRole: 'clusterroles is forbidden' })
    assert.deepEqual(res.storageClasses.map(s => s.name), ['fast'])
})

test('0.2.3 · objectsOf: each object a list returned, with its namespace when it has one; a failed list gives none', () => {
    assert.deepEqual(tool('get_node_data').objectsOf({}, { nodes: [{ name: 'server-0', ip: '1' }, { name: 'agent-0' }] }), [{ kind: 'Node', name: 'server-0' }, { kind: 'Node', name: 'agent-0' }])
    assert.deepEqual(tool('get_cluster_data').objectsOf({}, { nodes: [{ name: 'server-0' }] }), [{ kind: 'Node', name: 'server-0' }])
    assert.deepEqual(tool('list_namespaces').objectsOf({}, { namespaces: [{ name: 'prod' }] }), [{ kind: 'Namespace', name: 'prod' }])
    assert.deepEqual(tool('list_services').objectsOf({}, { services: [{ name: 'web', namespace: 'prod' }] }), [{ kind: 'Service', namespace: 'prod', name: 'web' }])
    assert.deepEqual(tool('list_ingresses').objectsOf({}, { ingresses: [{ name: 'web', namespace: 'prod' }] }), [{ kind: 'Ingress', namespace: 'prod', name: 'web' }])
    assert.deepEqual(tool('get_workload_config_refs').objectsOf({ namespace: 'prod', name: 'web' }, {}), [{ kind: 'Deployment', namespace: 'prod', name: 'web' }])
    assert.deepEqual(tool('list_services').objectsOf({}, { error: 'forbidden' }), [])
    assert.equal(tool('get_workload_data').objectsOf, undefined, 'a rollup of many kinds is no final object')
})

test('enumerar los Secrets de un deployment es READ pero NO es public', () => {
    // The two axes are independent: it changes nothing in the cluster and still reveals more than the rest.
    assert.equal(tool('get_workload_config_refs').sensitivity, commonAi.EToolSensitivity.INTERNAL)
    assert.equal(tool('list_namespaces').sensitivity, commonAi.EToolSensitivity.PUBLIC)
})

test('sin capability de cluster, la tool lo dice en vez de reventar por dentro', async () => {
    // This is the case of a badly built host. The message has to name the tool and the reason: a
    // "cannot read properties of undefined" is of use to nobody.
    const host = { trace: () => {} }
    await assert.rejects(() => tool('list_namespaces').execute({}, host), /list_namespaces.*cluster access/)
})

test('toda invocacion deja traza, con sus argumentos', async () => {
    const { host, traced } = fakeHost()
    await tool('list_namespaces').execute({}, host)
    await tool('list_services').execute({ namespace: 'kube-system' }, host)

    assert.deepEqual(traced.map(t => t.tool), ['list_namespaces', 'list_services'])
    assert.deepEqual(traced[1].args, { namespace: 'kube-system' })
})

// ── the namespace filter ─────────────────────────────────────────────────────────────────────────────

test("'*' y omitir significan todos los namespaces; un nombre acota", async () => {
    const { host, calls } = fakeHost()

    await tool('list_services').execute({ namespace: '*' }, host)
    await tool('list_services').execute({}, host)
    await tool('list_services').execute({ namespace: 'kube-system' }, host)

    // 0.2.2 · a namespace given is checked first (readNamespace); '*' and omitted are not
    assert.deepEqual(calls.map(c => c.name), ['listServiceForAllNamespaces', 'listServiceForAllNamespaces', 'readNamespace', 'listNamespacedService'])
    assert.deepEqual(calls[3].args[0], { namespace: 'kube-system' })
})

test('get_workload_data pide las nueve familias de recursos', async () => {
    const { host, calls } = fakeHost()
    await tool('get_workload_data').execute({ namespace: 'x' }, host)
    assert.deepEqual(calls.map(c => c.name).filter(n => n !== 'readNamespace').sort(), [
        'listNamespacedCustomObject', 'listNamespacedCustomObject', 'listNamespacedCustomObject',
        'listNamespacedDaemonSet', 'listNamespacedDeployment', 'listNamespacedPod',
        'listNamespacedReplicaSet', 'listNamespacedService', 'listNamespacedStatefulSet'
    ])
})

test('0.2.1 · ReplicaSets: in a namespace or in all; the old revisions (0 replicas) too, with owner and revision', async () => {
    // 2026-12-12: without them the bot deduced them from the pod names and missed the ones at 0.
    const { host, calls } = fakeHost()
    host.k8s.appsApi.listReplicaSetForAllNamespaces = async () => {
        calls.push({ name: 'listReplicaSetForAllNamespaces', args: [] })
        return {
            items: [
                { metadata: { name: 'web-1a', namespace: 'x', ownerReferences: [{ kind: 'Deployment', name: 'web' }], annotations: { 'deployment.kubernetes.io/revision': '2' } }, spec: { replicas: 3 }, status: { readyReplicas: 3 } },
                { metadata: { name: 'web-0z', namespace: 'x', ownerReferences: [{ kind: 'Deployment', name: 'web' }], annotations: { 'deployment.kubernetes.io/revision': '1' } }, spec: { replicas: 0 }, status: {} },
                { metadata: { name: 'bare', namespace: 'y' }, spec: { replicas: 1 }, status: { readyReplicas: 0 } }
            ]
        }
    }
    const res = await tool('get_workload_data').execute({ namespace: '*' }, host)
    assert.ok(calls.some(c => c.name === 'listReplicaSetForAllNamespaces'))
    assert.deepEqual(res.replicaSets, [
        { name: 'web-1a', namespace: 'x', ownedBy: 'Deployment/web', revision: '2', replicas: 3, readyReplicas: 3 },
        { name: 'web-0z', namespace: 'x', ownedBy: 'Deployment/web', revision: '1', replicas: 0, readyReplicas: 0 },
        { name: 'bare', namespace: 'y', ownedBy: undefined, revision: undefined, replicas: 1, readyReplicas: 0 }
    ])
})

test('0.2.1 · ReplicaSets that cannot be read are SAID; the rest still comes', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.listNamespacedReplicaSet = async () => { throw new Error('replicasets.apps is forbidden') }
    const res = await tool('get_workload_data').execute({ namespace: 'x' }, host)
    assert.deepEqual(res.unreadable, { ReplicaSet: 'replicasets.apps is forbidden' })
    assert.deepEqual(res.replicaSets, [])
    assert.deepEqual(res.deployments, [])
})

test('0.2.1 · CronJobs, Jobs and HPAs come with their group/version/plural, in a namespace or in all of them', async () => {
    const { host, calls } = fakeHost()
    await tool('get_workload_data').execute({ namespace: 'x' }, host)
    await tool('get_workload_data').execute({ namespace: '*' }, host)
    const custom = calls.filter(c => c.name.endsWith('CustomObject')).map(c => [c.name, c.args[0]])
    assert.deepEqual(custom, [
        ['listNamespacedCustomObject', { group: 'batch', version: 'v1', plural: 'cronjobs', namespace: 'x' }],
        ['listNamespacedCustomObject', { group: 'batch', version: 'v1', plural: 'jobs', namespace: 'x' }],
        ['listNamespacedCustomObject', { group: 'autoscaling', version: 'v2', plural: 'horizontalpodautoscalers', namespace: 'x' }],
        ['listClusterCustomObject', { group: 'batch', version: 'v1', plural: 'cronjobs' }],
        ['listClusterCustomObject', { group: 'batch', version: 'v1', plural: 'jobs' }],
        ['listClusterCustomObject', { group: 'autoscaling', version: 'v2', plural: 'horizontalpodautoscalers' }]
    ])
})

test('0.2.1 · the workloads include CronJobs, Jobs and autoscalers, with what decides an operation on them', async () => {
    // k8s-ops can trigger, suspend, rerun and resize them: a bot searching the cluster has to see them.
    const { host } = fakeHost()
    const byPlural = {
        cronjobs: [{ metadata: { name: 'report-daily', namespace: 'x' }, spec: { schedule: '0 3 * * *' }, status: {} }],
        jobs: [{ metadata: { name: 'import-a', namespace: 'x', ownerReferences: [] }, status: { failed: 1 } }],
        horizontalpodautoscalers: [{ metadata: { name: 'web', namespace: 'x' }, spec: { scaleTargetRef: { kind: 'Deployment', name: 'web' }, minReplicas: 2, maxReplicas: 5 }, status: { currentReplicas: 2 } }]
    }
    host.k8s.crdApi.listNamespacedCustomObject = async ({ plural }) => ({ items: byPlural[plural] })

    const res = await tool('get_workload_data').execute({ namespace: 'x' }, host)

    assert.deepEqual(res.cronJobs, [{ name: 'report-daily', namespace: 'x', schedule: '0 3 * * *', suspend: false, lastScheduleTime: undefined, activeJobs: 0 }])
    assert.deepEqual(res.jobs, [{ name: 'import-a', namespace: 'x', createdBy: undefined, active: 0, succeeded: 0, failed: 1 }])
    assert.deepEqual(res.horizontalPodAutoscalers, [{ name: 'web', namespace: 'x', target: 'Deployment/web', minReplicas: 2, maxReplicas: 5, currentReplicas: 2 }])
    assert.deepEqual(res.unreadable, {})
})

test('0.2.1 · a kind that cannot be read is SAID, not returned as an empty list; the rest still comes', async () => {
    const { host } = fakeHost()
    host.k8s.crdApi.listNamespacedCustomObject = async ({ plural }) => {
        if (plural === 'jobs') throw new Error('jobs.batch is forbidden')
        return { items: [] }
    }
    const res = await tool('get_workload_data').execute({ namespace: 'x' }, host)
    assert.equal(res.error, undefined)
    assert.deepEqual(res.unreadable, { Job: 'jobs.batch is forbidden' })
    assert.deepEqual(res.deployments, [])
})

// ── 0.2.2 · what does not exist is SAID ──────────────────────────────────────────────────────────────

const notFound = () => Object.assign(new Error('HTTP-Code: 404 not found'), { code: 404 })

test('0.2.2 · a namespace that does not exist is said by get_workload_data, list_services and list_ingresses; nothing is listed', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespace = async () => { throw notFound() }
    for (const name of ['get_workload_data', 'list_services', 'list_ingresses']) {
        assert.deepEqual(await tool(name).execute({ namespace: 'shop' }, host), { error: "Namespace 'shop' does not exist" }, name)
    }
    assert.equal(calls.filter(c => c.name.startsWith('list')).length, 0, 'nothing was listed')
})

test('0.2.2 · any other failure reading the namespace (RBAC) does not stop the listing; all namespaces are not checked', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespace = async () => { throw Object.assign(new Error('forbidden'), { code: 403 }) }
    const res = await tool('list_services').execute({ namespace: 'shop' }, host)
    assert.deepEqual(res, { services: [] })
    host.k8s.coreApi.readNamespace = async () => { throw notFound() }
    assert.deepEqual(await tool('list_services').execute({ namespace: '*' }, host), { services: [] })
    assert.ok(calls.some(c => c.name === 'listServiceForAllNamespaces'))
})

test('0.2.2 · a namespace with no workload carries a note: that does not make it empty', async () => {
    const { host } = fakeHost()
    const res = await tool('get_workload_data').execute({ namespace: 'x' }, host)
    assert.match(res.note, /No workload runs in namespace 'x'.*ConfigMaps, Secrets and Ingresses are not listed here/)
    const all = await tool('get_workload_data').execute({ namespace: '*' }, host)
    assert.equal(all.note, undefined, 'the whole cluster gets no note')
})

test('0.2.2 · with a workload there is no note', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.listNamespacedDeployment = async () => ({ items: [{ metadata: { name: 'web', namespace: 'x' }, spec: { replicas: 1 }, status: {} }] })
    const res = await tool('get_workload_data').execute({ namespace: 'x' }, host)
    assert.equal(res.note, undefined)
})

test('0.2.2 · get_workload_config_refs of a Deployment that does not exist says so', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => { throw notFound() }
    assert.deepEqual(await tool('get_workload_config_refs').execute({ namespace: 'x', name: 'ghost' }, host), { error: 'Deployment x/ghost does not exist' })
})

// ── data ─────────────────────────────────────────────────────────────────────────────────────────────

test('get_node_data sale del mapa del core, sin llamar al cluster', async () => {
    const { host, calls } = fakeHost()
    const res = await tool('get_node_data').execute({}, host)
    assert.deepEqual(res, { nodes: [{ name: 'n1', ip: '10.0.0.1', maxPods: 110 }] })
    assert.equal(calls.length, 0)
})

test('get_cluster_data convierte la memoria a GB y resume los nodos', async () => {
    const { host } = fakeHost()
    const res = await tool('get_cluster_data').execute({}, host)
    assert.equal(res.name, 'k3d-test')
    assert.equal(res.memoryGB, 8)
    assert.equal(res.nodeCount, 1)
    assert.deepEqual(res.nodes[0], { name: 'n1', cpu: '4', memoryKi: '8Ki', ready: true, unschedulable: false })
})

test('un fallo del cluster vuelve como dato, no como excepcion', async () => {
    // A tool's result goes to the model: an exception would cut the conversation short, an {error} lets
    // it decide (retry, ask, carry on another way).
    const { host } = fakeHost()
    host.k8s.coreApi.listNamespace = async () => { throw new Error('403 forbidden') }
    assert.deepEqual(await tool('list_namespaces').execute({}, host), { error: '403 forbidden' })
})

// ── configuration references ─────────────────────────────────────────────────────────────────────────

test('las referencias a ConfigMap/Secret se deduplican juntando los motivos', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => ({
        spec: { template: { spec: {
            containers: [{
                name: 'app',
                envFrom: [{ configMapRef: { name: 'cfg' } }, { secretRef: { name: 'sec' } }],
                env: [{ name: 'PASS', valueFrom: { secretKeyRef: { name: 'sec' } } }]
            }],
            volumes: [{ name: 'v', configMap: { name: 'cfg' } }]
        } } }
    })

    const res = await tool('get_workload_config_refs').execute({ namespace: 'n', name: 'app' }, host)
    const cfg = res.refs.find(r => r.name === 'cfg')
    const sec = res.refs.find(r => r.name === 'sec')

    assert.equal(res.refs.length, 2)                                  // dos objetos, no cuatro entradas
    assert.deepEqual(cfg.via, ['envFrom(app)', 'volume v'])           // los dos motivos, juntos
    assert.deepEqual(sec.via, ['envFrom(app)', 'env PASS'])
    assert.equal(cfg.resourceVersion, '7')
})

test('lastModified sale de managedFields y se normaliza a ISO', async () => {
    // ⚠️ managedFields[].time arrives as a Date. Sorting Dates with the default sort compares them as
    // text ('Apr' < 'Aug' < 'Dec') and returns the wrong date; hence converting them to ISO BEFORE.
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => ({
        spec: { template: { spec: { volumes: [{ name: 'v', configMap: { name: 'cfg' } }] } } }
    })
    host.k8s.coreApi.readNamespacedConfigMap = async () => ({
        metadata: {
            resourceVersion: '3',
            managedFields: [
                { time: new Date('2026-04-01T00:00:00Z') },
                { time: new Date('2026-12-01T00:00:00Z') },   // la mas reciente, y la que 'Apr' < 'Dec' acierta
                { time: new Date('2026-08-01T00:00:00Z') }    // con orden alfabetico de mes saldria 'Aug'
            ]
        }
    })

    const res = await tool('get_workload_config_refs').execute({ namespace: 'n', name: 'app' }, host)
    assert.equal(res.refs[0].lastModified, '2026-12-01T00:00:00.000Z')
})

test('si no se puede leer una referencia, se informa de ESA y las demas siguen', async () => {
    const { host } = fakeHost()
    host.k8s.appsApi.readNamespacedDeployment = async () => ({
        spec: { template: { spec: { volumes: [
            { name: 'a', configMap: { name: 'cfg' } },
            { name: 'b', secret: { secretName: 'sec' } }
        ] } } }
    })
    host.k8s.coreApi.readNamespacedSecret = async () => { throw new Error('403 forbidden') }

    const res = await tool('get_workload_config_refs').execute({ namespace: 'n', name: 'app' }, host)
    assert.equal(res.refs.find(r => r.name === 'cfg').error, undefined)
    assert.equal(res.refs.find(r => r.name === 'sec').error, '403 forbidden')
})
