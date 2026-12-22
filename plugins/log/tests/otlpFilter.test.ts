import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ELogSeverity, ELogSource } from '../src/common/LogTypes'
import { ILogLine } from '../src/front/LogData'
import { countsAsError, countsAsInfo, countsAsWarning, normalizeSeverity, passesOtlpFilters, serviceOf, servicesOf } from '../src/front/otlpFilter'

const ALL = Object.values(ELogSeverity)
const SOURCES = Object.values(ELogSource)
const K8S = [ELogSource.KUBERNETES]
const OTLP = [ELogSource.OTLP]

const stdout: ILogLine = { text: 'plain stdout', namespace: 'default', pod: 'shop', container: 'app' } as ILogLine
const otlp = (fields: Partial<ILogLine>): ILogLine => ({ ...stdout, text: 'from otlp', source: ELogSource.OTLP, ...fields })

const error = otlp({ severity: 'ERROR', traceId: '5b8efff798038103d269b633813fc60c', attributes: { 'service.name': 'checkout', 'order.id': 'A-42' } })
const warning = otlp({ severity: 'WARNING' })
const odd = otlp({ severity: 'VERBOSE' })
const none = otlp({})

test('normalizeSeverity: the six levels, their usual aliases and the numbered short names', () => {
    for (const s of ALL) assert.equal(normalizeSeverity(s), s)
    assert.equal(normalizeSeverity('warning'), ELogSeverity.WARN)
    assert.equal(normalizeSeverity(' Information '), ELogSeverity.INFO)
    assert.equal(normalizeSeverity('NOTICE'), ELogSeverity.INFO)
    assert.equal(normalizeSeverity('err'), ELogSeverity.ERROR)
    assert.equal(normalizeSeverity('critical'), ELogSeverity.FATAL)
    assert.equal(normalizeSeverity('PANIC'), ELogSeverity.FATAL)
    assert.equal(normalizeSeverity('WARN2'), ELogSeverity.WARN)
    assert.equal(normalizeSeverity('ERROR4'), ELogSeverity.ERROR)
    assert.equal(normalizeSeverity('VERBOSE'), undefined)
    assert.equal(normalizeSeverity(''), undefined)
    assert.equal(normalizeSeverity(undefined), undefined)
})

test('no filter: every line passes', () => {
    for (const l of [stdout, error, warning, odd, none]) assert.equal(passesOtlpFilters(l, SOURCES, ALL, [], ''), true)
    assert.equal(passesOtlpFilters(stdout, SOURCES, ALL, [], '  '), true, 'blanks are no filter')
})

test('sources: the ticked ones; a line with no source is a Kubernetes one; none ticked, nothing', () => {
    assert.equal(passesOtlpFilters(stdout, K8S, ALL, [], ''), true)
    assert.equal(passesOtlpFilters(error, K8S, ALL, [], ''), false)
    assert.equal(passesOtlpFilters(stdout, OTLP, ALL, [], ''), false)
    assert.equal(passesOtlpFilters(error, OTLP, ALL, [], ''), true)
    assert.equal(passesOtlpFilters({ ...stdout, source: ELogSource.KUBERNETES }, K8S, ALL, [], ''), true, 'explicit kubernetes')
    assert.equal(passesOtlpFilters(stdout, [], ALL, [], ''), false)
    assert.equal(passesOtlpFilters(error, [], ALL, [], ''), false)
})

test('severity: the ticked levels, normalized; unknown or missing only with all ticked; stdout hidden', () => {
    const errors = [ELogSeverity.ERROR, ELogSeverity.FATAL]
    assert.equal(passesOtlpFilters(error, SOURCES, errors, [], ''), true)
    assert.equal(passesOtlpFilters(warning, SOURCES, errors, [], ''), false)
    assert.equal(passesOtlpFilters(warning, SOURCES, [ELogSeverity.WARN], [], ''), true, 'WARNING is WARN')
    assert.equal(passesOtlpFilters(odd, SOURCES, ALL.slice(0, 5), [], ''), false, 'unknown: not one asked for')
    assert.equal(passesOtlpFilters(none, SOURCES, ALL.slice(0, 5), [], ''), false, 'none: not one asked for')
    assert.equal(passesOtlpFilters(stdout, SOURCES, errors, [], ''), false, 'stdout has no severity')
    assert.equal(passesOtlpFilters(error, SOURCES, [], [], ''), false, 'nothing ticked: nothing')
})

test('trace id: contained, case ignored; lines without one, and stdout, hidden', () => {
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, [], '5b8efff798038103d269b633813fc60c'), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, [], ' 5B8EFFF '), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, [], 'deadbeef'), false)
    assert.equal(passesOtlpFilters(warning, SOURCES, ALL, [], '5b8e'), false)
    assert.equal(passesOtlpFilters(stdout, SOURCES, ALL, [], '5b8e'), false)
})

test('counters: stdout by its text, as always; OTLP by its severity, normalized', () => {
    assert.equal(countsAsWarning({ ...stdout, text: '[WARNING] disk' }), true)
    assert.equal(countsAsError({ ...stdout, text: '[ERROR] disk' }), true)
    assert.equal(countsAsWarning(stdout), false)
    assert.equal(countsAsError(stdout), false)
    assert.equal(countsAsWarning(warning), true, 'WARNING is WARN')
    assert.equal(countsAsWarning(otlp({ severity: 'WARN2' })), true)
    assert.equal(countsAsError(error), true)
    assert.equal(countsAsError(otlp({ severity: 'critical' })), true, 'FATAL counts as an error')
    assert.equal(countsAsError(otlp({ severity: 'INFO', text: 'no ERROR found' })), false, 'an OTLP text does not count')
    assert.equal(countsAsWarning(otlp({ severity: 'INFO', text: 'WARNING in the text' })), false)
    assert.equal(countsAsError(none), false)
    assert.equal(countsAsWarning(odd), false)
})

test('counters: three groups, every line in exactly one; Error wins over Warning; Info is the rest', () => {
    const both = { ...stdout, text: 'WARNING: an ERROR happened' }
    assert.deepEqual([countsAsInfo(both), countsAsWarning(both), countsAsError(both)], [false, false, true], 'stdout saying both: an error')
    const lines = [stdout, both, { ...stdout, text: '[WARNING] disk' }, error, warning, odd, none,
        otlp({ severity: 'TRACE' }), otlp({ severity: 'DEBUG' }), otlp({ severity: 'INFO' }), otlp({ severity: 'FATAL' })]
    for (const l of lines) {
        const groups = [countsAsInfo(l), countsAsWarning(l), countsAsError(l)].filter(Boolean).length
        assert.equal(groups, 1, `${l.severity ?? l.text}: in one group`)
    }
    assert.deepEqual(lines.map(countsAsInfo), [true, false, false, false, false, true, true, true, true, true, false])
})

test('service: the services offered are those of the OTLP lines, sorted, \'\' for a record with none', () => {
    const payments = otlp({ attributes: { 'service.name': 'payments' } })
    assert.deepEqual(servicesOf([stdout, error, payments, none, error]), ['', 'checkout', 'payments'])
    assert.deepEqual(servicesOf([stdout]), [], 'stdout has no service')
    assert.equal(serviceOf(otlp({ attributes: { 'service.name': 7 } })), '', 'a service.name that is not a string: none')
})

test('service: the unticked are hidden; a service never unticked passes; with one unticked stdout goes, like the other filters', () => {
    const payments = otlp({ attributes: { 'service.name': 'payments' } })
    const shipping = otlp({ attributes: { 'service.name': 'shipping' } })   // arrived after the filter was set
    const hidden = ['payments']
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, hidden, ''), true)
    assert.equal(passesOtlpFilters(payments, SOURCES, ALL, hidden, ''), false)
    assert.equal(passesOtlpFilters(shipping, SOURCES, ALL, hidden, ''), true, 'a new service is seen without ticking it')
    assert.equal(passesOtlpFilters(none, SOURCES, ALL, [''], ''), false, '(no service) can be unticked too')
    assert.equal(passesOtlpFilters(none, SOURCES, ALL, hidden, ''), true)
    assert.equal(passesOtlpFilters(stdout, SOURCES, ALL, hidden, ''), false)
})

test('with OTLP unticked in Source, the filters on its fields (disabled in the bar) filter nothing', () => {
    assert.equal(passesOtlpFilters(stdout, K8S, [ELogSeverity.ERROR], ['payments'], '5b8e'), true, 'stdout is not hidden by them')
    assert.equal(passesOtlpFilters(error, K8S, [ELogSeverity.ERROR], [], '5b8e'), false, 'OTLP is still out by Source')
})

test('the filters add up', () => {
    assert.equal(passesOtlpFilters(error, OTLP, [ELogSeverity.ERROR], ['payments'], '5b8e'), true)
    assert.equal(passesOtlpFilters(error, OTLP, [ELogSeverity.ERROR], ['checkout'], '5b8e'), false)
    assert.equal(passesOtlpFilters(error, OTLP, [ELogSeverity.WARN], [], '5b8e'), false)
    assert.equal(passesOtlpFilters(error, OTLP, [ELogSeverity.ERROR], [], 'dead'), false)
})
