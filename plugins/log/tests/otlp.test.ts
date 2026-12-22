import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EInstanceMessageAction, EInstanceMessageChannel, EInstanceMessageFlow, EInstanceMessageType } from '@kwirthmagnify/kwirth-common'
import { ELogSource, ILogMessage } from '../src/common/LogTypes'
import { bodyText, otlpLines, severityOf, targetOf } from '../src/back/otlp'
// What the REAL otel provider (0.4.0, its dist) delivered for an OTLP/JSON logs body: captured, not written by hand.
import events from './fixtures/otel-log-events.json'

const [shopEvent, workerEvent, outsideEvent] = events

// The template of a followed container, as the back builds it for each asset.
const template = (namespace: string, pod: string, container: string): ILogMessage => ({
    action: EInstanceMessageAction.NONE, flow: EInstanceMessageFlow.UNSOLICITED, type: EInstanceMessageType.DATA,
    channel: EInstanceMessageChannel.LOG, instance: 'i1', msgtype: 'logmessage', text: '', namespace, pod, container
})
const shop = template('default', 'shop-7d9f', 'shop')
const shopSidecar = template('default', 'shop-7d9f', 'istio-proxy')
const workerMain = template('default', 'worker-1', 'main')
const workerSidecar = template('default', 'worker-1', 'sidecar')

test('severityOf: the text when there is one (upper case), else the name of the number by ranges of four', () => {
    assert.equal(severityOf('ERROR', 17), 'ERROR')
    assert.equal(severityOf('warn', undefined), 'WARN')
    assert.equal(severityOf('', 9), 'INFO', 'an empty text falls back to the number')
    const byNumber: [number, string][] = [[1, 'TRACE'], [4, 'TRACE'], [5, 'DEBUG'], [8, 'DEBUG'], [9, 'INFO'], [12, 'INFO'], [13, 'WARN'], [16, 'WARN'], [17, 'ERROR'], [20, 'ERROR'], [21, 'FATAL'], [24, 'FATAL']]
    for (const [n, name] of byNumber) assert.equal(severityOf(undefined, n), name, String(n))
    for (const n of [0, 25, -1, 1.5e3]) assert.equal(severityOf(undefined, n), undefined, String(n))
    assert.equal(severityOf(undefined, '17'), undefined, 'a number that is not a number')
    assert.equal(severityOf(undefined, undefined), undefined)
})

test('bodyText: a string as it is, anything else as compact JSON, always one line', () => {
    assert.equal(bodyText('payment failed'), 'payment failed')
    assert.equal(bodyText('line one\nline two\r\nthree'), 'line one ⏎ line two ⏎ three')
    assert.equal(bodyText({ event: 'cache.miss', key: 'user:7' }), '{"event":"cache.miss","key":"user:7"}')
    assert.equal(bodyText(['a', 1]), '["a",1]')
    assert.equal(bodyText(42), '42')
    assert.equal(bodyText(false), 'false')
    assert.equal(bodyText(undefined), '')
    assert.equal(bodyText(null), '')
    assert.equal(bodyText('  padded \n'), 'padded', 'a trailing line break leaves no ⏎')
    assert.equal(bodyText('done\n'), 'done')
})

test('targetOf: namespace and pod required; the container when it comes, else the first one of the pod', () => {
    const templates = [shopSidecar, shop, workerMain, workerSidecar]
    assert.equal(targetOf(shopEvent.resource, templates), shop, 'exact container, though not the first of the pod')
    assert.equal(targetOf(workerEvent.resource, templates), workerMain, 'no container: the first followed of the pod')
    assert.equal(targetOf(outsideEvent.resource, templates), undefined, 'no k8s attributes')
    assert.equal(targetOf({ 'k8s.namespace.name': 'default', 'k8s.pod.name': 'shop-7d9f', 'k8s.container.name': 'other' }, templates), undefined, 'a container the tab does not follow')
    assert.equal(targetOf({ 'k8s.namespace.name': 'prod', 'k8s.pod.name': 'shop-7d9f' }, templates), undefined, 'same pod name, other namespace')
    assert.equal(targetOf({ 'k8s.pod.name': 'shop-7d9f' }, templates), undefined, 'no namespace')
    assert.equal(targetOf({ 'k8s.namespace.name': 'default' }, templates), undefined, 'no pod')
    assert.equal(targetOf({ 'k8s.namespace.name': 'default', 'k8s.pod.name': 7 }, templates), undefined, 'a pod that is not a string')
})

test('otlpLines: each record of a real event is a line of its container, with severity, trace and attributes', () => {
    const lines = otlpLines(shopEvent, [shop], false)
    assert.equal(lines.length, 4)
    const [error, multiline, structured, warn] = lines
    assert.deepEqual(error, {
        ...shop, text: 'payment failed: card declined', source: ELogSource.OTLP, severity: 'ERROR',
        traceId: '5b8efff798038103d269b633813fc60c', spanId: 'eee19b7ec3c1b174', attributes: { ...shopEvent.resource, 'order.id': 'A-42', retries: 3 }
    })
    assert.equal(multiline.text, 'line one ⏎ line two')
    assert.equal(multiline.severity, 'INFO')
    assert.deepEqual(multiline.attributes, shopEvent.resource, 'no attributes of its own: the resource\'s')
    assert.equal(multiline.traceId, undefined)
    assert.equal(structured.text, '{"event":"cache.miss","key":"user:7"}')
    assert.equal(structured.severity, 'DEBUG')
    assert.equal(warn.severity, 'WARN')
    for (const l of lines) {
        assert.equal(l.source, ELogSource.OTLP)
        assert.equal(l.instance, 'i1')
        assert.equal(l.channel, EInstanceMessageChannel.LOG)
        assert.equal(l.type, EInstanceMessageType.DATA)
    }
    assert.equal(shop.text, '', 'the template is not touched')
})

test('otlpLines: the attributes are the resource\'s and the record\'s, the record\'s winning a key in both', () => {
    const resource = { ...shopEvent.resource, 'service.name': 'shop', tier: 'resource' }
    const [line] = otlpLines({ signal: 'log', resource, records: [{ body: 'x', attributes: { tier: 'record', 'order.id': 'B-1' } }] }, [shop], false)
    assert.equal(line.attributes?.['service.name'], 'shop')
    assert.equal(line.attributes?.tier, 'record')
    assert.equal(line.attributes?.['order.id'], 'B-1')
})

test('otlpLines: with timestamps, the text starts with the record\'s time (or its observed time), as Kubernetes does', () => {
    const [error, , structured] = otlpLines(shopEvent, [shop], true)
    assert.equal(error.text, '2025-12-22T10:40:00.123Z payment failed: card declined')
    assert.equal(structured.text, '2025-12-22T10:40:00.300Z {"event":"cache.miss","key":"user:7"}', 'no timestamp: the observed one')
    // the front sorts reading the first token as a date
    assert.equal(new Date(error.text.split(' ')[0]).getTime(), Date.parse('2025-12-22T10:40:00.123Z'))
    const before = Date.now()
    const [noTime] = otlpLines({ signal: 'log', resource: shopEvent.resource, records: [{ body: 'x' }] }, [shop], true)
    assert.ok(Date.parse(noTime.text.split(' ')[0]) >= before - 1000, 'with no time at all, now')
})

test('otlpLines: what does not belong to the tab, or is not a log event, gives nothing', () => {
    assert.deepEqual(otlpLines(workerEvent, [shop], false), [], 'another pod')
    assert.deepEqual(otlpLines(outsideEvent, [shop, workerMain], false), [], 'no k8s attributes')
    assert.deepEqual(otlpLines(shopEvent, [], false), [], 'a tab with no containers yet')
    assert.deepEqual(otlpLines({ ...shopEvent, signal: 'trace' }, [shop], false), [])
    assert.deepEqual(otlpLines({ signal: 'log', resource: shopEvent.resource }, [shop], false), [], 'no records')
    assert.deepEqual(otlpLines({ signal: 'log', records: [{ body: 'x' }] }, [shop], false), [], 'no resource')
    for (const junk of [undefined, null, 'log', 42, []]) assert.deepEqual(otlpLines(junk, [shop], false), [], String(junk))
    const mixed = otlpLines({ signal: 'log', resource: shopEvent.resource, records: [null, 'x', { body: '' }, { body: null }, { body: 'kept' }] }, [shop], false)
    assert.deepEqual(mixed.map(l => l.text), ['kept'], 'malformed records and empty bodies are skipped')
})

test('otlpLines: a record without container goes to the first followed container of its pod', () => {
    const lines = otlpLines(workerEvent, [workerMain, workerSidecar], false)
    assert.equal(lines.length, 1)
    assert.equal(lines[0].container, 'main')
    assert.equal(lines[0].severity, 'WARN')
    assert.equal(lines[0].text, 'queue almost full')
})
