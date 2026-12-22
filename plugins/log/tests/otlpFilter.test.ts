import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ELogSeverity, ELogSource } from '../src/common/LogTypes'
import { ILogLine } from '../src/front/LogData'
import { countsAsError, countsAsWarning, normalizeSeverity, passesOtlpFilters } from '../src/front/otlpFilter'

const ALL = Object.values(ELogSeverity)
const SOURCES = Object.values(ELogSource)
const K8S = [ELogSource.KUBERNETES]
const OTLP = [ELogSource.OTLP]

const stdout: ILogLine = { text: 'plain stdout', namespace: 'default', pod: 'shop', container: 'app' } as ILogLine
const otlp = (fields: Partial<ILogLine>): ILogLine => ({ ...stdout, text: 'from otlp', source: ELogSource.OTLP, ...fields })

const error = otlp({ severity: 'ERROR', traceId: '5b8efff798038103d269b633813fc60c', attributes: { 'service.name': 'checkout', 'order.id': 'A-42', retries: 3, nested: { a: 1 } } })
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
    for (const l of [stdout, error, warning, odd, none]) assert.equal(passesOtlpFilters(l, SOURCES, ALL, '', ''), true)
    assert.equal(passesOtlpFilters(stdout, SOURCES, ALL, '  ', ' '), true, 'blanks are no filter')
})

test('sources: the ticked ones; a line with no source is a Kubernetes one; none ticked, nothing', () => {
    assert.equal(passesOtlpFilters(stdout, K8S, ALL, '', ''), true)
    assert.equal(passesOtlpFilters(error, K8S, ALL, '', ''), false)
    assert.equal(passesOtlpFilters(stdout, OTLP, ALL, '', ''), false)
    assert.equal(passesOtlpFilters(error, OTLP, ALL, '', ''), true)
    assert.equal(passesOtlpFilters({ ...stdout, source: ELogSource.KUBERNETES }, K8S, ALL, '', ''), true, 'explicit kubernetes')
    assert.equal(passesOtlpFilters(stdout, [], ALL, '', ''), false)
    assert.equal(passesOtlpFilters(error, [], ALL, '', ''), false)
})

test('severity: the ticked levels, normalized; unknown or missing only with all ticked; stdout hidden', () => {
    const errors = [ELogSeverity.ERROR, ELogSeverity.FATAL]
    assert.equal(passesOtlpFilters(error, SOURCES, errors, '', ''), true)
    assert.equal(passesOtlpFilters(warning, SOURCES, errors, '', ''), false)
    assert.equal(passesOtlpFilters(warning, SOURCES, [ELogSeverity.WARN], '', ''), true, 'WARNING is WARN')
    assert.equal(passesOtlpFilters(odd, SOURCES, ALL.slice(0, 5), '', ''), false, 'unknown: not one asked for')
    assert.equal(passesOtlpFilters(none, SOURCES, ALL.slice(0, 5), '', ''), false, 'none: not one asked for')
    assert.equal(passesOtlpFilters(stdout, SOURCES, errors, '', ''), false, 'stdout has no severity')
    assert.equal(passesOtlpFilters(error, SOURCES, [], '', ''), false, 'nothing ticked: nothing')
})

test('trace id: contained, case ignored; lines without one, and stdout, hidden', () => {
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '5b8efff798038103d269b633813fc60c', ''), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, ' 5B8EFFF ', ''), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, 'deadbeef', ''), false)
    assert.equal(passesOtlpFilters(warning, SOURCES, ALL, '5b8e', ''), false)
    assert.equal(passesOtlpFilters(stdout, SOURCES, ALL, '5b8e', ''), false)
})

test('attribute: key=value contains the value (case ignored), key alone means it has it; non-strings as JSON', () => {
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'service.name=checkout'), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'service.name = CHECK'), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'service.name=payments'), false)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'order.id'), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'tenant'), false)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'retries=3'), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'nested="a":1'), true)
    assert.equal(passesOtlpFilters(error, SOURCES, ALL, '', 'service.name='), true, 'empty value: has the key')
    assert.equal(passesOtlpFilters(none, SOURCES, ALL, '', 'order.id'), false, 'no attributes')
    assert.equal(passesOtlpFilters(stdout, SOURCES, ALL, '', 'order.id'), false)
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

test('the filters add up', () => {
    assert.equal(passesOtlpFilters(error, OTLP, [ELogSeverity.ERROR], '5b8e', 'service.name=checkout'), true)
    assert.equal(passesOtlpFilters(error, OTLP, [ELogSeverity.ERROR], '5b8e', 'service.name=payments'), false)
    assert.equal(passesOtlpFilters(error, K8S, [ELogSeverity.ERROR], '', ''), false)
})
