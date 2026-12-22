import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'stream'
import { EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType, IInstanceConfig } from '@kwirthmagnify/kwirth-common'
import type { IProviderHandle, IProviderSubscriber } from '@kwirthmagnify/kwirth-common-back'
import type { Log } from '@kubernetes/client-node'
import { LogChannel, OTLP_FLUSH_MS, OTLP_MAX_PENDING } from '../src/back/index'
import { ELogSource, ILogInstanceConfig } from '../src/common/LogTypes'
// What the REAL otel provider delivered for an OTLP/JSON logs body (see otlp.test.ts).
import events from './fixtures/otel-log-events.json'

const [shopEvent, workerEvent] = events

class FakeSocket {
    sent: Record<string, unknown>[] = []
    bufferedAmount = 0
    readyState = 1
    send = (data: string) => { this.sent.push(JSON.parse(data)) }
    lines = () => this.sent.filter(m => m.msgtype === 'logmessage')
}

// The otel provider as the core hands it out: it records who subscribed, with what, and who left.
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

// Kubernetes' log API: it keeps the stream it was given, so a test can write "stdout" into it.
const fakeLogApi = () => {
    const streams: PassThrough[] = []
    const api = { log: (_ns: string, _pod: string, _container: string, stream: PassThrough) => { streams.push(stream); return Promise.resolve() } } as unknown as Log
    return { api, streams }
}

const instanceConfig = (data: Partial<ILogInstanceConfig> = {}, instance = 'i1'): IInstanceConfig => ({
    channel: 'log', objects: '', action: EInstanceMessageAction.START, flow: EInstanceMessageFlow.REQUEST, type: EInstanceMessageType.SIGNAL,
    instance, accessKey: '', scope: 'view', view: 'pod', namespace: 'default', group: '', pod: '', container: '',
    data: { previous: false, timestamp: false, fromStart: false, ...data }
} as unknown as IInstanceConfig)

// What the otel provider delivers to a subscriber.
const delivery = (data: unknown) => ({ last: { type: 'event', timestamp: 1, event: { space: 'i1', type: 'logs', data } } })

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const flush = () => wait(OTLP_FLUSH_MS + 100)

const open = async (opts: { noProvider?: boolean, data?: Partial<ILogInstanceConfig>, containers?: [string, string, string][] } = {}) => {
    const provider = fakeProvider()
    const logApi = fakeLogApi()
    const channel = new LogChannel({ logApi: logApi.api, getProvider: (id: string) => opts.noProvider || id !== 'otel' ? undefined : provider.handle }, {} as never)
    const fake = new FakeSocket()
    const ws = fake as unknown as WebSocket
    const config = instanceConfig(opts.data)
    for (const [ns, pod, container] of opts.containers ?? [['default', 'shop-7d9f', 'shop']]) await channel.addObject(ws, config, ns, pod, container)
    await wait(10)      // the stream opens once the pod's controller is read (a promise away)
    const deliver = (data: unknown) => provider.subscriptions.at(-1)!.subscriber.processProviderEvent('otel', delivery(data))
    return { channel, ws, fake, provider, logApi, config, deliver }
}

test('otel is used, not required: in optionalProviders, not in providers', () => {
    const c = new LogChannel({ logApi: fakeLogApi().api }, {} as never)
    assert.deepEqual(c.requirements.providers, [])
    assert.deepEqual(c.requirements.optionalProviders, ['otel'])
})

test('without the otel provider the tab starts exactly as before: its Kubernetes stream, no error', async () => {
    const { channel, fake, provider, logApi } = await open({ noProvider: true })
    assert.equal(provider.subscriptions.length, 0)
    assert.equal(logApi.streams.length, 1, 'the Kubernetes stream is opened')
    assert.equal(channel.containsInstance('i1'), true)
    await new Promise(r => setTimeout(r, 10))       // the export info is sent once worked out
    assert.equal(fake.sent.filter(m => m.level === 'error' || m.action !== 'start').length, 0, 'no error, no notice')
    channel.cleanup()
})

test('a new instance is told where to export, in a START response of its own; once, not per container', async () => {
    const { channel, fake } = await open({ containers: [['default', 'shop-7d9f', 'shop'], ['default', 'shop-7d9f', 'istio-proxy']] })
    await new Promise(r => setTimeout(r, 10))
    const starts = fake.sent.filter(m => m.action === 'start' && m.flow === 'response')
    assert.equal(starts.length, 1)
    assert.equal(starts[0].instance, 'i1')
    assert.equal(starts[0].type, 'signal')
    // not a pod (no core API here): no in-cluster address, and the front falls back to the browser's url
    assert.deepEqual(starts[0].data, {})
    channel.cleanup()
})

test('with the switch off (otlp: false) it does not subscribe', async () => {
    const { channel, provider } = await open({ data: { otlp: false } })
    assert.equal(provider.subscriptions.length, 0)
    channel.cleanup()
})

test('with Kubernetes off (kubernetes: false) no Kubernetes stream is opened, and the OTLP records still find their container', async () => {
    const { channel, fake, logApi, provider, deliver } = await open({ data: { kubernetes: false } })
    assert.equal(logApi.streams.length, 0, 'no Kubernetes stream')
    assert.equal(provider.subscriptions.length, 1, 'the OTLP subscription is there')
    deliver(shopEvent)
    await flush()
    assert.equal(fake.lines().length, 4, 'the four records of shop')
    assert.ok(fake.lines().every(l => l.source === ELogSource.OTLP))
    channel.cleanup()
})

test('with kubernetes absent the Kubernetes stream is opened, as before the switch existed', async () => {
    const { channel, logApi } = await open()
    assert.equal(logApi.streams.length, 1)
    channel.cleanup()
})

test('it subscribes once per instance, to the logs signal only, with no service filter', async () => {
    const { channel, provider } = await open({ containers: [['default', 'shop-7d9f', 'shop'], ['default', 'shop-7d9f', 'istio-proxy']] })
    assert.equal(provider.subscriptions.length, 1, 'a second container of the same tab is not a second subscription')
    assert.deepEqual(provider.subscriptions[0].data, { spaces: [{ name: 'i1', signals: ['logs'] }] })
    channel.cleanup()
})

test('every OTLP record goes out as a line after the flush, whatever its pod: OTLP is not Kubernetes (D15)', async () => {
    const { channel, fake, deliver } = await open()
    deliver(shopEvent)
    deliver(workerEvent)
    assert.equal(fake.lines().length, 0, 'nothing before the flush')
    await flush()
    const lines = fake.lines()
    assert.equal(lines.length, 5, 'the four records of shop and the one of worker, a pod the tab does not follow')
    assert.deepEqual(lines.map(l => [l.source, l.severity, l.pod, l.container, l.instance]), [
        [ELogSource.OTLP, 'ERROR', 'shop-7d9f', 'shop', 'i1'], [ELogSource.OTLP, 'INFO', 'shop-7d9f', 'shop', 'i1'], [ELogSource.OTLP, 'DEBUG', 'shop-7d9f', 'shop', 'i1'], [ELogSource.OTLP, 'WARN', 'shop-7d9f', 'shop', 'i1'],
        [ELogSource.OTLP, 'WARN', 'worker-1', '', 'i1']
    ])
    assert.equal(lines[0].text, 'payment failed: card declined')
    assert.equal(lines[0].traceId, '5b8efff798038103d269b633813fc60c')
    channel.cleanup()
})

test('with timestamps, the OTLP line starts with its time, like the Kubernetes ones', async () => {
    const { channel, fake, deliver } = await open({ data: { timestamp: true } })
    deliver(shopEvent)
    await flush()
    assert.equal(fake.lines()[0].text, '2025-12-22T10:40:00.123Z payment failed: card declined')
    channel.cleanup()
})

test('the stdout path is untouched: a chunk of the Kubernetes stream goes out with no source', async () => {
    const { channel, fake, logApi } = await open()
    logApi.streams[0].write('hello from stdout\n')
    await wait(20)
    const [line] = fake.lines()
    assert.equal(line.text, 'hello from stdout\n')
    assert.equal(line.source, undefined)
    assert.equal(line.controller, undefined, 'no Kubernetes API in this channel: no controller')
    channel.cleanup()
})

test('a stdout line carries its pod\'s controller, read once per pod from the Kubernetes API', async () => {
    const logApi = fakeLogApi()
    const reads: string[] = []
    const coreApi = {
        readNamespacedPod: ({ name, namespace }: { name: string, namespace: string }) => {
            reads.push(`${namespace}/${name}`)
            return Promise.resolve({ metadata: { ownerReferences: [{ kind: 'ReplicaSet', name: 'shop-7d9f', controller: true }], labels: { 'pod-template-hash': '7d9f' } } })
        }
    }
    const channel = new LogChannel({ logApi: logApi.api, coreApi: coreApi as never }, {} as never)
    const fake = new FakeSocket()
    const config = instanceConfig()
    await channel.addObject(fake as unknown as WebSocket, config, 'default', 'shop-7d9f-x1', 'shop')
    await channel.addObject(fake as unknown as WebSocket, config, 'default', 'shop-7d9f-x1', 'istio-proxy')
    await wait(10)
    logApi.streams[0].write('hello\n')
    await wait(20)
    assert.equal(fake.lines()[0].controller, 'Deployment/shop')
    assert.deepEqual(reads, ['default/shop-7d9f-x1'], 'two containers of the same pod: one read')
    channel.cleanup()
})

test('in pause what arrives is dropped, as stdout; after continue it flows again', async () => {
    const { channel, ws, fake, config, deliver } = await open()
    channel.pauseContinueInstance(ws, config, EInstanceMessageAction.PAUSE)
    deliver(shopEvent)
    await flush()
    assert.equal(fake.lines().length, 0)
    channel.pauseContinueInstance(ws, config, EInstanceMessageAction.CONTINUE)
    deliver(workerEvent)
    deliver(shopEvent)
    await flush()
    assert.equal(fake.lines().length, 5, 'worker\'s one and shop\'s four: every record (D15)')
    channel.cleanup()
})

test('a socket that is not draining keeps its lines for the next tick', async () => {
    const { channel, fake, deliver } = await open()
    fake.bufferedAmount = 1024
    deliver(shopEvent)
    await flush()
    assert.equal(fake.lines().length, 0, 'held')
    fake.bufferedAmount = 0
    await flush()
    assert.equal(fake.lines().length, 4, 'sent once it drains')
    channel.cleanup()
})

test('the lines waiting are capped: past the limit the oldest go', async () => {
    const { channel, fake, deliver } = await open()
    fake.bufferedAmount = 1
    const many = { ...shopEvent, records: Array.from({ length: OTLP_MAX_PENDING + 10 }, (_, i) => ({ body: `line ${i}` })) }
    deliver(many)
    fake.bufferedAmount = 0
    await flush()
    const lines = fake.lines()
    assert.equal(lines.length, OTLP_MAX_PENDING)
    assert.equal(lines[0].text, 'line 10', 'the ten oldest were dropped')
    channel.cleanup()
})

test('after a reconnection the lines go to the new socket', async () => {
    const { channel, fake, deliver } = await open()
    const fresh = new FakeSocket()
    assert.equal(channel.updateConnection(fresh as unknown as WebSocket, 'i1'), true)
    deliver(shopEvent)
    await flush()
    assert.equal(fake.lines().length, 0)
    assert.equal(fresh.lines().length, 4)
    channel.cleanup()
})

test('stop, disconnection and cleanup all unsubscribe from the provider (RF6)', async () => {
    const stopped = await open()
    stopped.channel.stopInstance(stopped.ws, stopped.config)
    assert.deepEqual(stopped.provider.unsubscribed, [stopped.provider.subscriptions[0].subscriber])
    stopped.deliver(shopEvent)
    await flush()
    assert.equal(stopped.fake.lines().length, 0, 'nothing after the stop')

    const gone = await open()
    gone.channel.removeConnection(gone.ws)
    assert.equal(gone.provider.unsubscribed.length, 1)

    const reloaded = await open()
    reloaded.channel.cleanup()
    assert.equal(reloaded.provider.unsubscribed.length, 1, 'no ghost subscription after a hot reload')
    reloaded.channel.cleanup()
    assert.equal(reloaded.provider.unsubscribed.length, 1, 'cleanup twice is harmless')
})

test('a provider that refuses the subscription leaves the tab working on Kubernetes', async () => {
    const provider = fakeProvider()
    const errors: unknown[] = []
    ;(provider.handle as unknown as { subscribe: () => Promise<void> }).subscribe = () => Promise.reject(new Error('boom'))
    const logApi = fakeLogApi()
    const channel = new LogChannel({ logApi: logApi.api, getProvider: () => provider.handle }, { logError: (m: unknown) => errors.push(m) } as never)
    await channel.addObject(new FakeSocket() as unknown as WebSocket, instanceConfig(), 'default', 'shop-7d9f', 'shop')
    await wait(10)
    assert.equal(logApi.streams.length, 1)
    assert.match(String(errors[0]), /Cannot subscribe to the otel provider: boom/)
    channel.cleanup()
})
