import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EInstanceMessageAction, EInstanceMessageChannel, EInstanceMessageFlow, EInstanceMessageType } from '@kwirthmagnify/kwirth-common'
import { ELogSource, ILogMessage } from '../src/common/LogTypes'
import { bodyText, otlpLines, severityOf } from '../src/back/otlp'
// What the REAL otel provider (0.4.0, its dist) delivered for an OTLP/JSON logs body: captured, not written by hand.
import events from './fixtures/otel-log-events.json'

const [shopEvent, workerEvent, outsideEvent] = events

// The tab's message, as the back builds it for the OTLP lines: no names, they come from each resource (D15).
const tab: ILogMessage = {
    action: EInstanceMessageAction.NONE, flow: EInstanceMessageFlow.UNSOLICITED, type: EInstanceMessageType.DATA,
    channel: EInstanceMessageChannel.LOG, instance: 'i1', msgtype: 'logmessage', text: '', namespace: '', pod: '', container: ''
}
const shop: ILogMessage = { ...tab, namespace: 'default', pod: 'shop-7d9f', container: 'shop' }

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

test('otlpLines: each record of a real event is a line, named after its resource\'s k8s attributes, with severity, trace and attributes', () => {
    const lines = otlpLines(shopEvent, tab, false)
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
    assert.equal(tab.text, '', 'the template is not touched')
    assert.equal(tab.pod, '', 'nor its names')
})

test('otlpLines: the attributes are the resource\'s and the record\'s, the record\'s winning a key in both', () => {
    const resource = { ...shopEvent.resource, 'service.name': 'shop', tier: 'resource' }
    const [line] = otlpLines({ signal: 'log', resource, records: [{ body: 'x', attributes: { tier: 'record', 'order.id': 'B-1' } }] }, tab, false)
    assert.equal(line.attributes?.['service.name'], 'shop')
    assert.equal(line.attributes?.tier, 'record')
    assert.equal(line.attributes?.['order.id'], 'B-1')
})

test('otlpLines: with timestamps, the text starts with the record\'s time (or its observed time), as Kubernetes does', () => {
    const [error, , structured] = otlpLines(shopEvent, tab, true)
    assert.equal(error.text, '2025-12-22T10:40:00.123Z payment failed: card declined')
    assert.equal(structured.text, '2025-12-22T10:40:00.300Z {"event":"cache.miss","key":"user:7"}', 'no timestamp: the observed one')
    // the front sorts reading the first token as a date
    assert.equal(new Date(error.text.split(' ')[0]).getTime(), Date.parse('2025-12-22T10:40:00.123Z'))
    const before = Date.now()
    const [noTime] = otlpLines({ signal: 'log', resource: shopEvent.resource, records: [{ body: 'x' }] }, tab, true)
    assert.ok(Date.parse(noTime.text.split(' ')[0]) >= before - 1000, 'with no time at all, now')
})

test('otlpLines: OTLP is not Kubernetes (D15): any pod, no container, no k8s attributes at all, all of them lines', () => {
    const [worker] = otlpLines(workerEvent, tab, false)
    assert.deepEqual([worker.namespace, worker.pod, worker.container, worker.text, worker.severity], ['default', 'worker-1', '', 'queue almost full', 'WARN'], 'no container: the names it has')
    const outside = otlpLines(outsideEvent, tab, false)
    assert.ok(outside.length > 0, 'no k8s attributes: still lines')
    for (const l of outside) assert.deepEqual([l.namespace, l.pod, l.container, l.source], ['', '', '', ELogSource.OTLP])
    const [bare] = otlpLines({ signal: 'log', records: [{ body: 'x' }] }, tab, false)
    assert.deepEqual([bare.text, bare.pod, bare.attributes], ['x', '', undefined], 'no resource: a line with no names and no attributes')
    assert.deepEqual(otlpLines({ signal: 'log', resource: { 'k8s.pod.name': 7 }, records: [{ body: 'x' }] }, tab, false)[0].pod, '', 'a pod that is not a string: no name')
})

test('otlpLines: what is not a log event, or has no records, gives nothing', () => {
    assert.deepEqual(otlpLines({ ...shopEvent, signal: 'trace' }, tab, false), [])
    assert.deepEqual(otlpLines({ signal: 'log', resource: shopEvent.resource }, tab, false), [], 'no records')
    for (const junk of [undefined, null, 'log', 42, []]) assert.deepEqual(otlpLines(junk, tab, false), [], String(junk))
    const mixed = otlpLines({ signal: 'log', resource: shopEvent.resource, records: [null, 'x', { body: '' }, { body: null }, { body: 'kept' }] }, tab, false)
    assert.deepEqual(mixed.map(l => l.text), ['kept'], 'malformed records and empty bodies are skipped')
})
