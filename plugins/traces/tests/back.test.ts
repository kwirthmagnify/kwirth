import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AccessKey, accessKeySerialize, EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, ESignalMessageLevel, IInstanceConfig } from '@kwirthmagnify/kwirth-common'
import type { IProviderHandle, IProviderSubscriber } from '@kwirthmagnify/kwirth-common-back'
import { TracesChannel } from '../src/back/index'
import { flattenTraceEvent } from '../src/back/flatten'
import { ETracesMessageType, ETracesScope, ITracesBatchMessage } from '../src/common/TracesTypes'

// ─── flatten ─────────────────────────────────────────────────────────────────

const otelSpan = (spanId: string, extra: Record<string, unknown> = {}) => ({
    traceId: 'aa', spanId, name: 'GET /x', kind: 2, startTimeUnixNano: '1', endTimeUnixNano: '2',
    attributes: {}, status: { code: 0 }, events: [], links: [], ...extra
})
const traceEvent = (spans: unknown[], resource: Record<string, unknown> = { 'service.name': 'shop', 'k8s.pod.name': 'shop-1' }) =>
    ({ signal: 'trace', resource, scope: { name: 'x' }, spans })

test('flatten: each span carries its service and its resource', () => {
    const spans = flattenTraceEvent(traceEvent([otelSpan('s1'), otelSpan('s2', { parentSpanId: 's1' })]))
    assert.equal(spans.length, 2)
    assert.deepEqual(spans.map(s => [s.spanId, s.service, s.resource['k8s.pod.name']]), [['s1', 'shop', 'shop-1'], ['s2', 'shop', 'shop-1']])
    assert.equal(spans[1].parentSpanId, 's1')
})

test('flatten: whatever an exporter sends gives spans or nothing, never an exception', () => {
    assert.deepEqual(flattenTraceEvent(undefined), [])
    assert.deepEqual(flattenTraceEvent('text'), [])
    assert.deepEqual(flattenTraceEvent({ signal: 'log', spans: [otelSpan('s1')] }), [], 'not a trace')
    assert.deepEqual(flattenTraceEvent({ signal: 'trace' }), [], 'no spans')
    assert.equal(flattenTraceEvent(traceEvent([otelSpan('s1'), null, otelSpan(''), otelSpan('s3', { traceId: '' })])).length, 1, 'no ids, no span')
    assert.equal(flattenTraceEvent(traceEvent([otelSpan('s1')], {}))[0].service, '', 'no service.name')
    assert.equal(flattenTraceEvent(traceEvent([otelSpan('s1')], { 'service.name': 42 }))[0].service, '', 'a service.name that is not text')
})

// ─── channel ─────────────────────────────────────────────────────────────────

class FakeSocket {
    sent: Record<string, unknown>[] = []
    send = (data: string) => { this.sent.push(JSON.parse(data)) }
}

// The otel provider as the core hands it out: it records who subscribed and with what.
const fakeProvider = () => {
    const subscriptions: { subscriber: IProviderSubscriber, data: unknown }[] = []
    const unsubscribed: IProviderSubscriber[] = []
    const handle = {
        id: 'otel',
        subscribe: (subscriber: IProviderSubscriber, data: unknown) => { subscriptions.push({ subscriber, data }); return Promise.resolve() },
        updateSubscription: () => undefined,
        unsubscribe: (subscriber: IProviderSubscriber) => { unsubscribed.push(subscriber); return Promise.resolve() },
        getData: () => Promise.resolve(undefined),
        getOperations: () => [],
        runOperation: () => Promise.reject(new Error('none'))
    } as unknown as IProviderHandle
    return { handle, subscriptions, unsubscribed }
}

const key = (resources: string): AccessKey => ({ id: 'k', type: 'bearer', resources } as AccessKey)

const instanceConfig = (k: AccessKey, instance = 'i1', services?: string[]): IInstanceConfig => ({
    channel: 'traces', objects: '', action: EInstanceMessageAction.START, flow: EInstanceMessageFlow.REQUEST, type: EInstanceMessageType.SIGNAL,
    instance, accessKey: accessKeySerialize(k), scope: ETracesScope.VIEW, view: 'cluster', namespace: '', group: '', pod: '', container: '',
    data: services ? { services } : {}
} as unknown as IInstanceConfig)

// What the otel provider delivers to a subscriber.
const delivery = (spans: unknown[], space = 'i1') => ({ last: { type: 'event', timestamp: 1, event: { space, type: 'trace', data: traceEvent(spans) } } })

const open = async (resources: string, opts: { noProvider?: boolean, services?: string[] } = {}) => {
    const provider = fakeProvider()
    const channel = new TracesChannel({ getProvider: (id: string) => opts.noProvider || id !== 'otel' ? undefined : provider.handle }, {} as never)
    const fake = new FakeSocket()
    const ws = fake as unknown as WebSocket
    const ok = await channel.addObject(ws, instanceConfig(key(resources), 'i1', opts.services), '', '', '')
    return { channel, ws, fake, ok, provider }
}

test('the scope ladder: traces$view below cluster and admin', () => {
    const c = new TracesChannel({}, {} as never)
    assert.ok(c.getChannelScopeLevel(ETracesScope.VIEW) > 0)
    assert.ok(c.getChannelScopeLevel(ETracesScope.VIEW) < c.getChannelScopeLevel('cluster'))
    assert.ok(c.getChannelScopeLevel('cluster') < c.getChannelScopeLevel('admin'))
    assert.deepEqual(c.getScopeCatalog().map(s => s.scope), [ETracesScope.VIEW])
    assert.deepEqual(c.requirements.providers, ['otel'])
})

test('a key without the scope is refused before anything is subscribed', async () => {
    for (const resources of ['sdsf$read::::', 'log::::']) {
        const { ok, fake, provider, channel } = await open(resources)
        assert.equal(ok, false, resources)
        assert.equal(provider.subscriptions.length, 0)
        assert.equal(channel.containsInstance('i1'), false)
        const signal = fake.sent.at(-1)!
        assert.equal(signal.level, ESignalMessageLevel.ERROR)
        assert.equal(signal.action, EInstanceMessageAction.START)
        assert.match(String(signal.text), /traces\$view/)
    }
})

test('traces$view, cluster and admin open it', async () => {
    for (const resources of ['traces$view::::', 'cluster::::', 'admin::::']) {
        const { ok, fake, channel } = await open(resources)
        assert.equal(ok, true, resources)
        // the START response carries where to export (here, not a pod: no in-cluster address)
        const signal = fake.sent.at(-1)!
        assert.equal(signal.action, EInstanceMessageAction.START)
        assert.equal(signal.level, ESignalMessageLevel.INFO)
        assert.deepEqual(signal.data, {}, 'ITracesExportInfo, with no inClusterEndpoint outside a pod')
        channel.cleanup()
    }
})

test('without the otel provider the tab is told so', async () => {
    const { ok, fake, channel } = await open('traces$view::::', { noProvider: true })
    assert.equal(ok, false)
    assert.equal(channel.containsInstance('i1'), false)
    assert.equal(fake.sent.at(-1)!.level, ESignalMessageLevel.ERROR)
    assert.match(String(fake.sent.at(-1)!.text), /not installed/)
})

test('it subscribes to traces only, with the services as the whitelist', async () => {
    const all = await open('traces$view::::')
    assert.deepEqual(all.provider.subscriptions[0].data, { spaces: [{ name: 'i1', signals: ['traces'] }] })
    assert.equal(all.fake.sent.at(-1)!.level, ESignalMessageLevel.INFO)
    all.channel.cleanup()
    const some = await open('traces$view::::', { services: [' shop ', '', 'cart'] })
    assert.deepEqual(some.provider.subscriptions[0].data, { spaces: [{ name: 'i1', signals: ['traces'], services: ['shop', 'cart'] }] })
    some.channel.cleanup()
})

test('spans are gathered and sent as one batch per flush', async () => {
    const { channel, fake, provider } = await open('traces$view::::')
    const subscriber = provider.subscriptions[0].subscriber
    subscriber.processProviderEvent('otel', delivery([otelSpan('s1')]))
    subscriber.processProviderEvent('otel', delivery([otelSpan('s2'), otelSpan('s3')]))
    subscriber.processProviderEvent('otel', { something: 'else' })
    const before = fake.sent.length
    channel.flush()
    assert.equal(fake.sent.length, before + 1)
    const batch = fake.sent.at(-1) as unknown as ITracesBatchMessage
    assert.equal(batch.msgtype, ETracesMessageType.BATCH)
    assert.equal(batch.type, EInstanceMessageType.DATA)
    assert.equal(batch.flow, EInstanceMessageFlow.UNSOLICITED)
    assert.equal(batch.instance, 'i1')
    assert.deepEqual(batch.spans.map(s => s.spanId), ['s1', 's2', 's3'])
    assert.equal(batch.spans[0].service, 'shop')
    channel.flush()
    assert.equal(fake.sent.length, before + 1, 'nothing pending, nothing sent')
    channel.cleanup()
})

test('stopping, closing the connection and cleanup unsubscribe', async () => {
    const a = await open('traces$view::::')
    a.channel.stopInstance(a.ws, instanceConfig(key('traces$view::::')))
    assert.equal(a.provider.unsubscribed.length, 1)
    assert.equal(a.channel.containsInstance('i1'), false)
    assert.equal(a.fake.sent.at(-1)!.action, EInstanceMessageAction.STOP)

    const b = await open('traces$view::::')
    b.channel.removeConnection(b.ws)
    assert.equal(b.provider.unsubscribed.length, 1)
    assert.deepEqual(b.channel.getInstances(), { instances: 0, connections: 0 })

    const c = await open('traces$view::::')
    assert.deepEqual(c.channel.getInstances(), { instances: 1, connections: 1 })
    c.channel.cleanup()
    assert.equal(c.provider.unsubscribed.length, 1)
    assert.equal(c.channel.containsInstance('i1'), false)
})

test('a reconnected socket keeps receiving its batches', async () => {
    const { channel, provider } = await open('traces$view::::')
    const fresh = new FakeSocket()
    assert.equal(channel.updateConnection(fresh as unknown as WebSocket, 'i1'), true)
    provider.subscriptions[0].subscriber.processProviderEvent('otel', delivery([otelSpan('s1')]))
    channel.flush()
    assert.equal((fresh.sent.at(-1) as unknown as ITracesBatchMessage).spans.length, 1)
    channel.cleanup()
})

test('the rest of the channel contract: what the core may call, answered without side effects', async () => {
    const { channel, ws, fake, provider } = await open('traces$view::::')
    const data = channel.getChannelData()
    assert.equal(data.cluster, true)
    assert.equal(data.resourced, false)
    assert.equal(data.pauseable, false, 'pausing is the front\'s')
    await channel.startChannel()
    channel.processProviderEvent('otel', delivery([otelSpan('s1')]))
    assert.equal(await channel.deleteObject(ws, instanceConfig(key('traces$view::::')), '', '', ''), true)
    channel.pauseContinueInstance(ws, instanceConfig(key('traces$view::::')), EInstanceMessageAction.PAUSE)
    channel.modifyInstance(ws, instanceConfig(key('traces$view::::')))
    assert.equal(channel.containsAsset(ws, '', '', ''), false)
    assert.equal(channel.containsConnection(ws), true)
    assert.equal(channel.refreshConnection(ws), true)
    assert.equal(channel.refreshConnection(new FakeSocket() as unknown as WebSocket), false)
    assert.equal(channel.updateConnection(ws, 'nobody'), false)
    assert.equal(await channel.addObject(ws, instanceConfig(key('traces$view::::')), '', '', ''), true, 'the same instance twice is not two')
    assert.equal(provider.subscriptions.length, 1)
    const message = { action: EInstanceMessageAction.COMMAND, flow: EInstanceMessageFlow.REQUEST, type: EInstanceMessageType.DATA, channel: 'traces', instance: 'i1' }
    assert.equal(await channel.processCommand(ws, message as never), true)
    assert.equal(await channel.processCommand(ws, { ...message, instance: 'nobody' } as never), false)
    assert.equal(fake.sent.at(-1)!.level, ESignalMessageLevel.ERROR)
    channel.flush()
    assert.equal(fake.sent.filter(m => m.msgtype === ETracesMessageType.BATCH).length, 0, 'the channel-level event carries nothing')
    channel.cleanup()
})
