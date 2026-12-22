import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EInstanceMessageAction, EInstanceMessageFlow, EInstanceMessageType } from '@kwirthmagnify/kwirth-common'
import { IChannelObject } from '@kwirthmagnify/kwirth-common-front'
import { MetricsChannel } from '../../src/front/MetricsChannel'
import { IMetricsData } from '../../src/front/MetricsData'
import { EOtlpMetricKind, IMetricsAssets, IOtlpMetricInfo } from '../../src/common/MetricsTypes'
import { otlpDefinitionOf, otlpDefinitions, otlpLabelOf } from '../../src/front/otlpDefinitions'
import { passesSourceFilters, sourceValuesOf } from '../../src/front/sourceFilter'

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
    { assetName: 'checkout · checkout-1', values: [], source: { service: 'checkout', instance: 'checkout-1', namespace: 'shop', pod: 'checkout-7d9f-a' } },
    { assetName: 'billing · vm-01', values: [], source: { service: 'billing', instance: 'vm-01' } },
    { assetName: 'api · a', values: [], source: { service: 'api', instance: 'a', namespace: 'dev', pod: 'api-a' } }
]

test('the filters list what the sources bring, sorted, with (none) last; cAdvisor assets bring nothing', () => {
    assert.deepEqual(sourceValuesOf(ASSETS, 'service'), ['api', 'billing', 'checkout'])
    assert.deepEqual(sourceValuesOf(ASSETS, 'namespace'), ['dev', 'shop', ''])
    assert.deepEqual(sourceValuesOf(ASSETS, 'pod'), ['api-a', 'checkout-7d9f-a', ''])
    assert.deepEqual(sourceValuesOf([ASSETS[0], ASSETS[1]], 'service'), [])
})

test('a source passes unless one of its values is unticked; an asset without source always passes', () => {
    const shown = (hs: string[], hn: string[], hp: string[]) => ASSETS.filter(a => passesSourceFilters(a, hs, hn, hp)).map(a => a.assetName)
    assert.deepEqual(shown([], [], []), ASSETS.map(a => a.assetName))
    assert.deepEqual(shown(['checkout'], [], []), ['web-1', 'Cluster', 'billing · vm-01', 'api · a'])
    assert.deepEqual(shown([], [''], []), ['web-1', 'Cluster', 'checkout · checkout-1', 'api · a'])     // (none): the VM goes
    assert.deepEqual(shown([], ['shop', 'dev', ''], []), ['web-1', 'Cluster'])
    assert.deepEqual(shown([], [], ['api-a']), ['web-1', 'Cluster', 'checkout · checkout-1', 'billing · vm-01'])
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
