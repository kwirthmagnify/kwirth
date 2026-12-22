import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EInstanceConfigView, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType } from '@kwirthmagnify/kwirth-common'
import { IChannelObject } from '@kwirthmagnify/kwirth-common-front'
import { MetricsChannel } from '../../src/front/MetricsChannel'
import { IMetricsData } from '../../src/front/MetricsData'
import { EMetricsSource, EOtlpMetricKind, IMetricsAssets, IOtlpMetricInfo } from '../../src/common/MetricsTypes'
import { otlpDefinitionOf, otlpDefinitions, otlpLabelOf } from '../../src/front/otlpDefinitions'
import { passesServiceFilter, servicesOf } from '../../src/front/sourceFilter'
import { loadOtlpCatalog } from '../../src/front/otlpCatalog'
import { NO_CONTROLLER, controllersHiddenBy, controllersOf, namespacesOf, passesKubeFilters, podsHiddenBy, podsOf } from '../../src/front/kubeFilter'

/*
    The front's OTLP pieces (plans/otlp-metrics, S3), without React: the names and definitions the Setup lists and the
    tab draws, the tab's source filters, and the two messages the channel now keeps (the ri and where to export).
*/

const CATALOG: IOtlpMetricInfo[] = [
    { name: 'queue.size', kind: EOtlpMetricKind.GAUGE, unit: '{item}', description: 'Items waiting' },
    { name: 'http.server.requests', kind: EOtlpMetricKind.COUNTER, unit: '{request}' },
    { name: 'http.server.request.duration', kind: EOtlpMetricKind.HISTOGRAM, unit: 's', description: 'Duration' },
    { name: 'rpc.duration', kind: EOtlpMetricKind.EXPHISTOGRAM, unit: 'ms' },
    { name: 'bytes.sent', kind: EOtlpMetricKind.COUNTER, unit: 'By' }
]

test('every kind gives its names: one for gauge and counter, avg/rate/p95 for a histogram, avg/rate for an exponential one', () => {
    assert.deepEqual([...otlpDefinitions(CATALOG).keys()], [
        'otlp:queue.size',
        'otlp:http.server.requests',
        'otlp:http.server.request.duration:avg', 'otlp:http.server.request.duration:rate', 'otlp:http.server.request.duration:p95',
        'otlp:rpc.duration:avg', 'otlp:rpc.duration:rate',
        'otlp:bytes.sent'
    ])
})

test('a definition is a gauge to the chart, and its help says what is drawn and in which unit', () => {
    const defs = otlpDefinitions(CATALOG)
    assert.deepEqual(defs.get('otlp:queue.size'), { metric: 'otlp:queue.size', type: 'gauge', help: 'Items waiting · value ({item})', eval: '' })
    assert.equal(defs.get('otlp:http.server.requests')!.help, 'rate per second (/s)')
    assert.equal(defs.get('otlp:bytes.sent')!.help, 'rate per second (By/s)')
    assert.equal(defs.get('otlp:http.server.request.duration:p95')!.help, 'Duration · 95th percentile (s)')
    assert.equal(defs.get('otlp:http.server.request.duration:rate')!.help, 'Duration · observations per second (/s)')
})

test('a drawn metric that left the catalog keeps a definition made from its name; cAdvisor names get none here', () => {
    assert.equal(otlpDefinitionOf('otlp:queue.size', CATALOG)!.help, 'Items waiting · value ({item})')
    assert.deepEqual(otlpDefinitionOf('otlp:gone.metric', CATALOG), { metric: 'otlp:gone.metric', type: 'gauge', help: '', eval: '' })
    assert.ok(otlpDefinitionOf('otlp:gone.metric', undefined))
    assert.equal(otlpDefinitionOf('kwirth_container_cpu_percentage', CATALOG), undefined)
})

test('the Setup shows an OTLP name without its prefix, and the suffix in brackets', () => {
    assert.equal(otlpLabelOf('otlp:queue.size'), 'queue.size')
    assert.equal(otlpLabelOf('otlp:http.server.request.duration:p95'), 'http.server.request.duration (p95)')
})

const ASSETS: IMetricsAssets[] = [
    { assetName: 'web-1', values: [] },
    { assetName: 'Cluster', values: [] },
    { assetName: 'checkout · checkout-1', values: [], source: { service: 'checkout', instance: 'checkout-1' } },
    { assetName: 'checkout · checkout-2', values: [], source: { service: 'checkout', instance: 'checkout-2' } },
    { assetName: 'billing · vm-01', values: [], source: { service: 'billing', instance: 'vm-01' } },
    { assetName: 'api · a', values: [], source: { service: 'api', instance: 'a' } }
]

test('the Service filter lists the services the sources bring, once each, sorted; cAdvisor assets bring none', () => {
    assert.deepEqual(servicesOf(ASSETS), ['api', 'billing', 'checkout'])
    assert.deepEqual(servicesOf([ASSETS[0], ASSETS[1]]), [])
})

test('a source passes unless its service is unticked; an asset without source always passes', () => {
    const shown = (hidden: string[]) => ASSETS.filter(a => passesServiceFilter(a, hidden)).map(a => a.assetName)
    assert.deepEqual(shown([]), ASSETS.map(a => a.assetName))
    assert.deepEqual(shown(['checkout']), ['web-1', 'Cluster', 'billing · vm-01', 'api · a'])      // both replicas go
    assert.deepEqual(shown(['checkout', 'billing', 'api']), ['web-1', 'Cluster'])
})

const event = (message: Record<string, unknown>) => ({ data: JSON.stringify(message) }) as MessageEvent

test('the channel keeps the ri the core answers, and where to export from the back\'s START', async () => {
    const channel = new MetricsChannel()
    const channelObject = {} as IChannelObject
    await channel.initChannel(channelObject)
    channel.startChannel(channelObject)
    const data = channelObject.data as IMetricsData

    channel.processChannelMessage(channelObject, event({ type: EInstanceMessageType.SIGNAL, flow: EInstanceMessageFlow.RESPONSE, action: EInstanceMessageAction.RI, channel: 'metrics', instance: '', data: 'ri-123' }))
    assert.equal(data.ri, 'ri-123')

    // the core's 'accepted' START carries nothing; the back's carries the export info
    channel.processChannelMessage(channelObject, event({ type: EInstanceMessageType.SIGNAL, flow: EInstanceMessageFlow.RESPONSE, action: EInstanceMessageAction.START, instance: 'i1' }))
    assert.equal(data.exportInfo, undefined)
    channel.processChannelMessage(channelObject, event({ type: EInstanceMessageType.SIGNAL, flow: EInstanceMessageFlow.RESPONSE, action: EInstanceMessageAction.START, instance: 'i1', data: { inClusterEndpoint: 'http://kwirth.kwirth.svc:3883/kwirth/provider/otlp' } }))
    assert.deepEqual(data.exportInfo, { inClusterEndpoint: 'http://kwirth.kwirth.svc:3883/kwirth/provider/otlp' })
    assert.equal(channelObject.instanceId, 'i1')
})

test('a back restarted since the ri was asked: the 404 asks for the new ri over the socket and brings the catalog in the same opening', async () => {
    const listeners = new Map<string, ((event: MessageEvent) => void)[]>()
    const sent: string[] = []
    // the tab's socket: open, and the core answers an RI request with the back's new ri
    const webSocket = {
        readyState: WebSocket.OPEN,
        addEventListener: (type: string, listener: (event: MessageEvent) => void) => listeners.set(type, [...(listeners.get(type) ?? []), listener]),
        removeEventListener: (type: string, listener: (event: MessageEvent) => void) => listeners.set(type, (listeners.get(type) ?? []).filter(l => l !== listener)),
        send: (text: string) => {
            sent.push(text)
            const answer = { type: EInstanceMessageType.SIGNAL, flow: EInstanceMessageFlow.RESPONSE, action: EInstanceMessageAction.RI, channel: 'metrics', instance: '', data: 'ri-new' }
            setTimeout(() => (listeners.get('message') ?? []).forEach(l => l({ data: JSON.stringify(answer) } as MessageEvent)), 0)
        }
    } as unknown as WebSocket
    const data = { ri: 'ri-old' } as IMetricsData
    const channelObject = { data, webSocket, clusterUrl: 'http://kwirth', accessString: 'key' } as unknown as IChannelObject

    const asked: string[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (url: string) => {
        asked.push(url)
        return url.includes('ri-old') ? new Response('', { status: 404 }) : new Response(JSON.stringify(CATALOG), { status: 200 })
    }) as typeof fetch
    try {
        const catalog = await loadOtlpCatalog(channelObject)
        assert.deepEqual(catalog, CATALOG)
        assert.deepEqual(asked, ['http://kwirth/ri-old/channel/metrics/otlpcatalog', 'http://kwirth/ri-new/channel/metrics/otlpcatalog'])
        assert.equal(sent.length, 1)
        assert.equal(data.ri, 'ri-new')
        assert.deepEqual(data.otlpCatalog, CATALOG)
    }
    finally {
        globalThis.fetch = realFetch
    }
})

test('a 404 is retried only once: a second one leaves the catalog empty, and the Setup lists cAdvisor as always', async () => {
    const webSocket = {
        readyState: WebSocket.OPEN,
        addEventListener: () => { },
        removeEventListener: () => { },
        send: () => { }
    } as unknown as WebSocket
    const data = { ri: 'ri-old' } as IMetricsData
    const channelObject = { data, webSocket, clusterUrl: 'http://kwirth', accessString: 'key' } as unknown as IChannelObject
    let calls = 0
    const realFetch = globalThis.fetch
    globalThis.fetch = (async () => { calls++; return new Response('', { status: 404 }) }) as typeof fetch
    try {
        // the socket never answers the ri: after the 404 the retry has no ri, so it does not fetch again
        assert.deepEqual(await loadOtlpCatalog(channelObject), [])
        assert.equal(calls, 1)
        assert.equal(data.ri, undefined)
    }
    finally {
        globalThis.fetch = realFetch
    }
})

// Kubernetes series as the back sends them in the pod view, a series without object (aggregate), 'Cluster' and a source
const KUBE: IMetricsAssets[] = [
    { assetName: 'web-1', values: [], kube: { namespace: 'shop', controller: 'Deployment/web', pod: 'web-1' } },
    { assetName: 'web-2', values: [], kube: { namespace: 'shop', controller: 'Deployment/web', pod: 'web-2' } },
    { assetName: 'db-0', values: [], kube: { namespace: 'shop', controller: 'StatefulSet/db', pod: 'db-0' } },
    { assetName: 'probe', values: [], kube: { namespace: 'ops', pod: 'probe' } },
    { assetName: 'web-1,db-0', values: [] },
    { assetName: 'Cluster', values: [] },
    { assetName: 'billing · vm-01', values: [], source: { service: 'billing', instance: 'vm-01' } }
]
const ALL = [EMetricsSource.KUBERNETES, EMetricsSource.OTLP]

test('the Kubernetes filters offer what the series are, as far as the view goes; a pod without owner is (no controller)', () => {
    assert.deepEqual(namespacesOf(KUBE), ['ops', 'shop'])
    assert.deepEqual(controllersOf(KUBE, EInstanceConfigView.POD), [NO_CONTROLLER, 'Deployment/web', 'StatefulSet/db'])
    assert.deepEqual(podsOf(KUBE, EInstanceConfigView.POD), ['db-0', 'probe', 'web-1', 'web-2'])
    // the namespace view gives neither controllers nor pods; the group view no pods
    assert.deepEqual(controllersOf(KUBE, EInstanceConfigView.NAMESPACE), [])
    assert.deepEqual(podsOf(KUBE, EInstanceConfigView.NAMESPACE), [])
    assert.deepEqual(podsOf(KUBE, EInstanceConfigView.GROUP), [])
})

test('Source hides a whole origin; the Kubernetes filters hide cAdvisor series only, never Cluster nor an aggregate', () => {
    const shown = (sources: EMetricsSource[], hn: string[], hc: string[], hp: string[]) => KUBE.filter(a => passesKubeFilters(a, sources, hn, hc, hp)).map(a => a.assetName)
    assert.deepEqual(shown(ALL, [], [], []), KUBE.map(a => a.assetName))
    assert.deepEqual(shown([EMetricsSource.OTLP], [], [], []), ['billing · vm-01'])
    assert.deepEqual(shown([EMetricsSource.KUBERNETES], [], [], []), ['web-1', 'web-2', 'db-0', 'probe', 'web-1,db-0', 'Cluster'])
    assert.deepEqual(shown(ALL, ['shop'], [], []), ['probe', 'web-1,db-0', 'Cluster', 'billing · vm-01'])
    assert.deepEqual(shown(ALL, [], ['Deployment/web'], []), ['db-0', 'probe', 'web-1,db-0', 'Cluster', 'billing · vm-01'])
    assert.deepEqual(shown(ALL, [], [NO_CONTROLLER], []), ['web-1', 'web-2', 'db-0', 'web-1,db-0', 'Cluster', 'billing · vm-01'])
    assert.deepEqual(shown(ALL, [], [], ['web-2']), ['web-1', 'db-0', 'probe', 'web-1,db-0', 'Cluster', 'billing · vm-01'])
})

test('the cascade: a controller is disabled when its namespace is hidden, a pod when its namespace or controller is', () => {
    assert.deepEqual(controllersHiddenBy(KUBE, []), [])
    assert.deepEqual(controllersHiddenBy(KUBE, ['shop']), ['Deployment/web', 'StatefulSet/db'])
    assert.deepEqual(controllersHiddenBy(KUBE, ['ops']), [NO_CONTROLLER])
    assert.deepEqual(podsHiddenBy(KUBE, [], ['Deployment/web']), ['web-1', 'web-2'])
    assert.deepEqual(podsHiddenBy(KUBE, ['ops'], []), ['probe'])
})
