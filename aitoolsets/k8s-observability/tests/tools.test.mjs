/*
    Harness of the `k8s-observability` toolset. Against the built dist and with a FAKE host: `npm test`
    has to pass on a machine with no cluster.

    What is pinned down:
      · the two event tools do NOT call the cluster — they read the buffer the host lends them
      · the filtering (warnings, namespace, limit) and the summary of each kind of item
      · that an object is found ALSO when the event points at it with involvedObject
      · that the log is trimmed from the end, which is where the cause of a death is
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

const kubeEvent = (over = {}) => ({
    type: 'ADDED',
    obj: {
        kind: 'Event', type: 'Warning', reason: 'BackOff', message: 'Back-off restarting failed container',
        involvedObject: { kind: 'Pod', name: 'api-1', namespace: 'prod' },
        count: 7, lastTimestamp: '2026-09-17T06:00:00Z',
        ...over
    }
})

const lifecycle = (over = {}) => ({
    type: 'MODIFIED',
    obj: { kind: 'Deployment', metadata: { name: 'api', namespace: 'prod' }, ...over }
})

const fakeHost = (over = {}) => {
    const traced = []
    const calls = []
    return {
        traced,
        calls,
        host: {
            trace: (t, a) => traced.push({ tool: t, args: a }),
            events: { recent: [] },
            k8s: {
                name: 'k3d-test', flavour: 'k3d', vcpus: 4, memory: 1024, nodes: new Map(),
                coreApi: {
                    readNamespacedPodLog: async (p) => { calls.push(p); return 'linea1\nlinea2\n' },
                    readNamespace: async ({ name }) => ({ metadata: { name } })
                },
                appsApi: {}, networkApi: {}
            },
            ...over
        }
    }
}

// ── the contract ─────────────────────────────────────────────────────────────────────────────────────

test('declara las dos capabilities que usa, y sus tres tools', () => {
    assert.equal(toolset.id, 'k8s-observability')
    assert.deepEqual(toolset.requires.sort(), [commonAi.ECapability.EVENTS, commonAi.ECapability.K8S].sort())
    assert.deepEqual(toolset.tools.map(t => t.name), ['get_cluster_events', 'get_object_events', 'get_pod_logs'])
    assert.deepEqual([...new Set(toolset.tools.map(t => t.effect))], [commonAi.EToolEffect.READ])
})

test('leer logs es READ pero NO es public', () => {
    // A log is where tokens, emails and customer data end up. It changes nothing and shows a great deal.
    assert.equal(tool('get_pod_logs').sensitivity, commonAi.EToolSensitivity.INTERNAL)
    assert.equal(tool('get_cluster_events').sensitivity, commonAi.EToolSensitivity.PUBLIC)
})

test('sin buffer de eventos, la tool lo dice; sin cluster, la de logs tambien', async () => {
    await assert.rejects(() => tool('get_cluster_events').execute({}, { trace: () => {} }), /event buffer/)
    await assert.rejects(() => tool('get_pod_logs').execute({ namespace: 'n', name: 'p' }, { trace: () => {} }), /cluster access/)
})

// ── eventos ──────────────────────────────────────────────────────────────────────────────────────────

test('los eventos salen del buffer del host: no se llama al cluster', async () => {
    const { host, calls } = fakeHost()
    host.events.recent = [kubeEvent(), lifecycle()]

    const res = await tool('get_cluster_events').execute({}, host)

    assert.equal(res.count, 2)
    assert.equal(calls.length, 0)   // ni una llamada a la API
})

test('cada clase de elemento se resume distinto', async () => {
    const { host } = fakeHost()
    host.events.recent = [kubeEvent(), lifecycle()]

    const [ev, cambio] = (await tool('get_cluster_events').execute({}, host)).events

    assert.deepEqual(ev, {
        kind: 'Event', eventType: 'Warning', reason: 'BackOff',
        message: 'Back-off restarting failed container',
        involved: { kind: 'Pod', name: 'api-1', namespace: 'prod' },
        count: 7, lastTimestamp: '2026-09-17T06:00:00Z'
    })
    assert.deepEqual(cambio, { changeType: 'MODIFIED', kind: 'Deployment', name: 'api', namespace: 'prod' })
})

test('warningsOnly deja fuera los Normal Y los cambios de ciclo de vida', async () => {
    const { host } = fakeHost()
    host.events.recent = [kubeEvent(), kubeEvent({ type: 'Normal', reason: 'Pulled' }), lifecycle()]

    const res = await tool('get_cluster_events').execute({ warningsOnly: true }, host)

    assert.equal(res.count, 1)
    assert.equal(res.events[0].reason, 'BackOff')
})

test('el filtro de namespace mira tambien el objeto señalado', async () => {
    const { host } = fakeHost()
    host.events.recent = [
        kubeEvent(),                                                            // involvedObject en prod
        lifecycle({ metadata: { name: 'api', namespace: 'dev' } })              // objeto en dev
    ]

    assert.equal((await tool('get_cluster_events').execute({ namespace: 'prod' }, host)).count, 1)
    assert.equal((await tool('get_cluster_events').execute({ namespace: 'dev' }, host)).count, 1)
    assert.equal((await tool('get_cluster_events').execute({ namespace: 'otro' }, host)).count, 0)
})

test('el limite devuelve los ULTIMOS, no los primeros', async () => {
    // In an event buffer the old stuff is hardly ever what is wanted.
    const { host } = fakeHost()
    host.events.recent = [1, 2, 3, 4, 5].map(n => lifecycle({ metadata: { name: `api-${n}`, namespace: 'prod' } }))

    const res = await tool('get_cluster_events').execute({ limit: 2 }, host)

    assert.equal(res.count, 5)                                   // cuenta lo que hay...
    assert.deepEqual(res.events.map(e => e.name), ['api-4', 'api-5'])   // ...y devuelve los ultimos
})

test('un objeto se encuentra tanto si ES el evento como si lo SEÑALA', async () => {
    // Kube's Warnings point with involvedObject. Looking at metadata alone leaves out precisely that half.
    const { host } = fakeHost()
    host.events.recent = [
        lifecycle({ metadata: { name: 'api-1', namespace: 'prod' }, kind: 'Pod' }),
        kubeEvent(),                                                                 // involvedObject: api-1/prod
        lifecycle({ metadata: { name: 'otro', namespace: 'prod' } })
    ]

    const res = await tool('get_object_events').execute({ namespace: 'prod', name: 'api-1' }, host)

    assert.equal(res.count, 2)
    assert.deepEqual(res.events.map(e => e.kind), ['Pod', 'Event'])
})

// ── logs ─────────────────────────────────────────────────────────────────────────────────────────────

test('los logs se piden con lo que se le pasa, y previous viaja como booleano', async () => {
    const { host, calls } = fakeHost()
    await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1', container: 'app', previous: true, tailLines: 10 }, host)

    assert.deepEqual(calls[0], { name: 'api-1', namespace: 'prod', container: 'app', previous: true, tailLines: 10 })
})

const podWith = (statuses) => async () => ({ status: { containerStatuses: statuses } })

test('previous con el contenedor corriendo: se lee la instancia anterior, y se dice', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = podWith([{ name: 'app', state: { running: { startedAt: 'x' } } }])
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1', container: 'app', previous: true }, host)

    assert.equal(calls[0].previous, true)
    assert.equal(res.instance, 'previous')
})

test('previous en CrashLoopBackOff (nada corre): se lee la ultima instancia, la que se cayo, y se dice', async () => {
    // Read on the cluster: --previous there asks for an instance the kubelet has already collected.
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = podWith([{ name: 'app', state: { waiting: { reason: 'CrashLoopBackOff' } } }])
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1', container: 'app', previous: true }, host)

    assert.equal(calls[0].previous, false)
    assert.equal(res.previous, true, 'se devuelve lo que se pidio')
    assert.equal(res.instance, 'last-crashed')
})

test('previous sin container: se mira el primer contenedor del pod', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = podWith([{ name: 'app', state: { terminated: { exitCode: 127 } } }, { name: 'side', state: { running: {} } }])
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1', previous: true }, host)

    assert.equal(calls[0].previous, false)
    assert.equal(res.instance, 'last-crashed')
})

test('previous con un container que no esta en el estado: se pide tal cual', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = podWith([{ name: 'app', state: {} }])
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1', container: 'otro', previous: true }, host)

    assert.equal(calls[0].previous, true)
    assert.equal(res.instance, 'previous')
})

test('previous sin poder leer el pod: se pide tal cual', async () => {
    const { host, calls } = fakeHost()
    host.k8s.coreApi.readNamespacedPod = async () => { throw new Error('forbidden') }
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1', previous: true }, host)

    assert.equal(calls[0].previous, true)
    assert.equal(res.instance, 'previous')
})

test('sin previous no se lee el pod, y la instancia es la actual', async () => {
    const { host } = fakeHost()
    let read = false
    host.k8s.coreApi.readNamespacedPod = async () => { read = true; return {} }
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1' }, host)

    assert.equal(read, false)
    assert.equal(res.instance, 'current')
})

test('sin container ni tailLines, se usan los valores por defecto', async () => {
    const { host, calls } = fakeHost()
    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1' }, host)

    assert.equal(calls[0].container, undefined)
    assert.equal(calls[0].tailLines, 200)
    assert.equal(calls[0].previous, false)
    assert.equal(res.container, null)
    assert.equal(res.truncated, false)
})

test('un log enorme se recorta por el FINAL y se avisa', async () => {
    // The last thing the container said before dying is what explains the death; the startup does not.
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPodLog = async () => 'x'.repeat(20000) + 'EL-FINAL'

    const res = await tool('get_pod_logs').execute({ namespace: 'prod', name: 'api-1' }, host)

    assert.equal(res.truncated, true)
    assert.equal(res.logs.length, 15000)
    assert.ok(res.logs.endsWith('EL-FINAL'), 'se conserva el final, que es lo que importa')
})

test('si el cluster responde un objeto en vez de texto, no se pierde', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPodLog = async () => ({ body: 'desde body' })
    assert.equal((await tool('get_pod_logs').execute({ namespace: 'n', name: 'p' }, host)).logs, 'desde body')
})

test('un fallo leyendo logs vuelve como dato', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespacedPodLog = async () => { throw new Error('pod not found') }
    assert.deepEqual(await tool('get_pod_logs').execute({ namespace: 'n', name: 'p' }, host), { error: 'pod not found' })
})

test('toda invocacion deja traza con sus argumentos', async () => {
    const { host, traced } = fakeHost()
    await tool('get_cluster_events').execute({ limit: 5 }, host)
    await tool('get_pod_logs').execute({ namespace: 'n', name: 'p' }, host)

    assert.deepEqual(traced.map(t => t.tool), ['get_cluster_events', 'get_pod_logs'])
    assert.deepEqual(traced[0].args, { warningsOnly: false, namespace: '*', limit: 5 })
})

// ── 0.1.1 · what is not there is SAID; no events is not «nothing happened» (audit 2026-12-12) ───────────

const notFound = async () => { throw Object.assign(new Error('namespaces "ghost" not found'), { code: 404 }) }

test('0.1.1 · the events of a namespace that does not exist: it is said, not «0 events»', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespace = notFound
    assert.deepEqual(await tool('get_cluster_events').execute({ namespace: 'ghost' }, host), { error: "Namespace 'ghost' does not exist" })
    assert.deepEqual(await tool('get_object_events').execute({ namespace: 'ghost', name: 'web' }, host), { error: "Namespace 'ghost' does not exist" })
})

test('0.1.1 · no events says what the buffer is: not that the object exists, nor that nothing happened before', async () => {
    const { host } = fakeHost()
    const res = await tool('get_object_events').execute({ namespace: 'shop', name: 'web' }, host)
    assert.equal(res.count, 0)
    assert.match(res.note, /holds only what Kwirth observed since it started/)
})

test('0.1.1 · any other failure reading the namespace (RBAC) does not stop the tool', async () => {
    const { host } = fakeHost()
    host.k8s.coreApi.readNamespace = async () => { throw Object.assign(new Error('forbidden'), { code: 403 }) }
    const res = await tool('get_cluster_events').execute({ namespace: 'shop' }, host)
    assert.equal(res.count, 0)
})

test('0.1.1 · with events, the namespace is not read at all', async () => {
    const { host } = fakeHost({ events: { recent: [{ type: 'ADDED', obj: { kind: 'Pod', metadata: { namespace: 'shop', name: 'web-1' } } }] } })
    host.k8s.coreApi.readNamespace = async () => { throw new Error('should not be called') }
    const res = await tool('get_cluster_events').execute({ namespace: 'shop' }, host)
    assert.equal(res.count, 1)
    assert.equal(res.note, undefined)
})
