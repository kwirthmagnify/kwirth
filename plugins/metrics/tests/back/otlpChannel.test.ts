import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EInstanceConfigView, EInstanceMessageAction, EInstanceMessageType, IInstanceConfig } from '@kwirthmagnify/kwirth-common'
import type { IProviderHandle, IProviderSubscriber } from '@kwirthmagnify/kwirth-common-back'
import type { Request, Response } from 'express'
import events from '../fixtures/otel-metric-events.json'
import { MetricsChannel, OTLP_CATALOG_ENDPOINT } from '../../src/back/index'
import { EMetricsConfigMode, IMetricsInstanceConfig, IMetricsMessageResponse, IOtlpMetricInfo } from '../../src/common/MetricsTypes'
import { IMetricsCluster, IMetricsValue } from '../../src/back/MetricsProviderTypes'

/*
    The metrics channel with the otel provider (plans/otlp-metrics, S2), along the real route: the provider is a fake
    handle that delivers the events captured from the real one (tests/fixtures), the instance is added as the core does,
    and what is checked is what goes out through the socket and the catalog endpoint.
    The fixture's points are of 2026-12-22 10:00; the store judges them against the clock, so they are re-dated to now.
*/

const NAMESPACE = 'shop'
const NODE = 'n1'

interface ISent { messages: Record<string, unknown>[] }
const fakeSocket = (sent: ISent) => ({ send: (raw: string) => { sent.messages.push(JSON.parse(raw)) } }) as unknown as WebSocket

interface IFakeOtel {
    subscribed: unknown[]
    unsubscribed: number
    subscriber?: IProviderSubscriber
}

const fakeOtel = (otel: IFakeOtel): IProviderHandle => ({
    id: 'otel',
    subscribe: (subscriber: IProviderSubscriber, data?: unknown) => { otel.subscriber = subscriber; otel.subscribed.push(data); return Promise.resolve() },
    unsubscribe: () => { otel.unsubscribed++; return Promise.resolve() }
}) as unknown as IProviderHandle

/** clusterInfo with or without otel; 'otelLater' gives no handle until it is set to false. */
const newChannel = (otel: IFakeOtel | undefined, gate = { otelLater: false }) => {
    const clusterInfo = {
        coreApi: {
            readNamespacedPod: async () => ({ metadata: { ownerReferences: [{ controller: true, kind: 'ReplicaSet', name: 'web-5d8f' }] }, spec: { nodeName: NODE } })
        },
        addSubscriber: () => { },
        removeSubscriber: () => { },
        ...(otel ? { getProvider: (id: string) => id === 'otel' && !gate.otelLater ? fakeOtel(otel) : undefined } : {})
    }
    return new MetricsChannel(clusterInfo as unknown as ConstructorParameters<typeof MetricsChannel>[0], { logInfo: () => { }, logWarning: () => { }, logError: () => { } })
}

/** The fixture's events with their times moved so that the last one is 'now' (the 15 s between them are kept). */
const deliver = (otel: IFakeOtel, upTo = events.length) => {
    const shift = Date.now() - Date.parse('2026-12-22T10:00:15.000Z')
    const redate = (iso: unknown) => typeof iso === 'string' ? new Date(Date.parse(iso) + shift).toISOString() : iso
    for (const event of events.slice(0, upTo)) {
        const data = JSON.parse(JSON.stringify(event), (key, value) => key === 'time' || key === 'startTime' ? redate(value) : value)
        otel.subscriber!.processProviderEvent('otel', { last: { event: { space: 'metrics', type: 'metrics', data } } })
    }
}

const reading = (container: Record<string, number>): IMetricsCluster => ({
    metricsInterval: 15,
    cluster: { vcpus: 2, memory: 1000 },
    nodes: [{ name: NODE, timestamp: Date.now(), podMetricValues: new Map(), containerMetricValues: new Map<string, IMetricsValue>(Object.entries(container).map(([k, value]) => [k, { value, timestamp: 0 }])) }],
    clusterMetricValues: new Map()
})

const instanceConfig = (data: Partial<IMetricsInstanceConfig>): IInstanceConfig => ({
    instance: 'i1', channel: 'metrics', view: EInstanceConfigView.POD, accessKey: 'a1|volatile|stream::::',
    namespace: NAMESPACE, group: '', pod: '', container: '',
    data: { mode: EMetricsConfigMode.STREAM, aggregate: false, interval: 15, metrics: [], ...data }
}) as unknown as IInstanceConfig

const dataMessages = (sent: ISent) => sent.messages.filter(m => m.type === EInstanceMessageType.DATA) as unknown as IMetricsMessageResponse[]

const catalogOf = async (channel: MetricsChannel): Promise<{ status: number, body: unknown }> => {
    const answer = { status: 0, body: undefined as unknown }
    const res = {
        status(code: number) { answer.status = code; return res },
        json(body: unknown) { answer.body = body; return res },
        send() { return res }
    }
    await channel.endpointRequest(OTLP_CATALOG_ENDPOINT, { method: 'GET' } as Request, res as unknown as Response)
    return answer
}

test('otel is optional: without it the channel starts, draws cAdvisor and its catalog is empty', async () => {
    const channel = newChannel(undefined)
    assert.deepEqual(channel.requirements.optionalProviders, ['otel'])
    assert.deepEqual(channel.getChannelData().endpoints, [{ name: OTLP_CATALOG_ENDPOINT, methods: ['GET'], requiresAccessKey: true }])
    await channel.startChannel()
    assert.deepEqual(await catalogOf(channel), { status: 200, body: [] })
    channel.cleanup()
})

test('with otel it subscribes once to the metrics signal, and cleanup unsubscribes', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const channel = newChannel(otel)
    await channel.startChannel()
    await catalogOf(channel)        // asked again: it does not subscribe twice
    assert.deepEqual(otel.subscribed, [{ spaces: [{ name: 'metrics', signals: ['metrics'] }] }])
    channel.cleanup()
    assert.equal(otel.unsubscribed, 1)
})

test('an otel that comes after the channel started is subscribed to when a tab starts', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const gate = { otelLater: true }
    const channel = newChannel(otel, gate)
    await channel.startChannel()
    assert.equal(otel.subscribed.length, 0)
    gate.otelLater = false
    await channel.addObject(fakeSocket({ messages: [] }), instanceConfig({ metrics: ['otlp:queue.size'] }), NAMESPACE, 'web-1', '')
    assert.equal(otel.subscribed.length, 1)
    channel.cleanup()
})

test('the catalog is every metric seen, whatever the key', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const channel = newChannel(otel)
    await channel.startChannel()
    deliver(otel)
    const { status, body } = await catalogOf(channel)
    assert.equal(status, 200)
    assert.deepEqual((body as IOtlpMetricInfo[]).map(m => m.name), ['db.connections', 'http.server.request.duration', 'http.server.requests', 'jobs.done', 'queue.size', 'rpc.duration', 'temperature'])
    channel.cleanup()
})

test('another endpoint is not found', async () => {
    const channel = newChannel(undefined)
    const answer = { status: 0 }
    const res = { status(code: number) { answer.status = code; return res }, json() { return res }, send() { return res } }
    await channel.endpointRequest('other', { method: 'GET' } as Request, res as unknown as Response)
    assert.equal(answer.status, 404)
})

test('the OTLP sources go at the end of the cycle message, even before cAdvisor has two readings', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const channel = newChannel(otel)
    await channel.startChannel()
    deliver(otel)
    const sent: ISent = { messages: [] }
    await channel.addObject(fakeSocket(sent), instanceConfig({ metrics: ['kwirth_container_memory_percentage', 'otlp:queue.size', 'otlp:http.server.requests'] }), NAMESPACE, 'web-1', '')
    channel.cleanup()

    const message = dataMessages(sent)[0]
    assert.deepEqual(message.assets.map(a => a.assetName), ['checkout · checkout-1'])       // no cAdvisor yet: only the source
    const source = message.assets[0]
    assert.deepEqual(source.source, { service: 'checkout', instance: 'checkout-1' })
    assert.deepEqual(source.values, [{ metricName: 'otlp:queue.size', metricValue: 7.5 }, { metricName: 'otlp:http.server.requests', metricValue: 2 }])
})

test('with cAdvisor, the pods carry only cAdvisor metrics and the sources come after them', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const channel = newChannel(otel)
    await channel.startChannel()
    await channel.processProviderEvent('metrics', reading({ [`${NAMESPACE}/web-1/app/container_memory_working_set_bytes`]: 200 }))
    await channel.processProviderEvent('metrics', reading({ [`${NAMESPACE}/web-1/app/container_memory_working_set_bytes`]: 250 }))
    deliver(otel)
    const sent: ISent = { messages: [] }
    await channel.addObject(fakeSocket(sent), instanceConfig({ aggregate: true, metrics: ['kwirth_container_memory_percentage', 'otlp:queue.size', 'otlp:jobs.done'] }), NAMESPACE, 'web-1', '')
    channel.cleanup()

    const assets = dataMessages(sent)[0].assets
    assert.deepEqual(assets.map(a => a.assetName), ['web-1', 'billing', 'checkout'])         // aggregate: one per service
    assert.deepEqual(assets[0].values.map(v => v.metricName), ['kwirth_container_memory_percentage'])
    assert.equal(assets[0].source, undefined)
    assert.equal(assets[0].kube, undefined)          // aggregate: one series adding up objects, no Kubernetes object of its own
    assert.deepEqual(assets[1].values, [{ metricName: 'otlp:jobs.done', metricValue: 0.4 }])
})

test('a cAdvisor series of one object carries its Kubernetes object, as far as the view goes; OTLP sources carry none', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const channel = newChannel(otel)
    await channel.startChannel()
    await channel.processProviderEvent('metrics', reading({ [`${NAMESPACE}/web-1/app/container_memory_working_set_bytes`]: 200 }))
    await channel.processProviderEvent('metrics', reading({ [`${NAMESPACE}/web-1/app/container_memory_working_set_bytes`]: 250 }))
    deliver(otel)
    const kubeOfView = async (view: EInstanceConfigView) => {
        const sent: ISent = { messages: [] }
        await channel.addObject(fakeSocket(sent), { ...instanceConfig({ metrics: ['kwirth_container_memory_percentage', 'otlp:queue.size'] }), view, instance: `i-${view}` } as IInstanceConfig, NAMESPACE, 'web-1', 'app')
        return dataMessages(sent)[0].assets.map(a => a.kube)
    }
    // the pod's owner is a ReplicaSet without the pod-template-hash label: it stays a ReplicaSet, as in Log
    const controller = 'ReplicaSet/web-5d8f'
    assert.deepEqual(await kubeOfView(EInstanceConfigView.POD), [{ namespace: NAMESPACE, controller, pod: 'web-1' }, undefined])
    assert.deepEqual(await kubeOfView(EInstanceConfigView.CONTAINER), [{ namespace: NAMESPACE, controller, pod: 'web-1' }, undefined])
    assert.deepEqual(await kubeOfView(EInstanceConfigView.GROUP), [{ namespace: NAMESPACE, controller }, undefined])
    assert.deepEqual(await kubeOfView(EInstanceConfigView.NAMESPACE), [{ namespace: NAMESPACE }, undefined])
    channel.cleanup()
})

test('a new instance is told where to export, in a START response of its own', async () => {
    const channel = newChannel(undefined)
    const sent: ISent = { messages: [] }
    await channel.addObject(fakeSocket(sent), instanceConfig({ metrics: ['otlp:queue.size'] }), NAMESPACE, 'web-1', '')
    await new Promise(resolve => setTimeout(resolve, 10))
    channel.cleanup()
    const start = sent.messages.find(m => m.action === EInstanceMessageAction.START)
    assert.ok(start, 'no START response')
    assert.equal(start.instance, 'i1')
    assert.deepEqual(start.data, {})       // not inside a cluster: no in-cluster endpoint
})

test('a cycle that fails does not leave the instance silent', async () => {
    const otel: IFakeOtel = { subscribed: [], unsubscribed: 0 }
    const channel = newChannel(otel)
    await channel.startChannel()
    deliver(otel)
    const sent: ISent = { messages: [] }
    const socket = fakeSocket(sent)
    await channel.addObject(socket, instanceConfig({ metrics: ['otlp:queue.size'] }), NAMESPACE, 'web-1', '')
    const store = channel.otlpStore
    const real = store.sourceAssets
    store.sourceAssets = () => { throw new Error('boom') }
    channel.sendMetricsDataInstance(socket, 'i1', false)
    store.sourceAssets = real
    const before = dataMessages(sent).length
    channel.sendMetricsDataInstance(socket, 'i1', false)
    channel.cleanup()
    assert.equal(dataMessages(sent).length, before + 1)
})
