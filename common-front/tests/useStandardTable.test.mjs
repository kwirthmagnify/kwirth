// How a standard table compares the values of a column (0.5.96), against the built package: `npm run build` first, then `npm test`.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { compareTableValues, useStandardTable } = require('../dist/index.js')

test('the hook is exported', () => {
    assert.equal(typeof useStandardTable, 'function')
})

test('compareTableValues: an absent value goes first, two absent ones are equal', () => {
    assert.equal(compareTableValues(undefined, 1), -1)
    assert.equal(compareTableValues(null, 'a'), -1)
    assert.equal(compareTableValues(1, undefined), 1)
    assert.equal(compareTableValues('a', null), 1)
    assert.equal(compareTableValues(undefined, null), 0)
    assert.equal(compareTableValues(null, null), 0)
})

test('compareTableValues: numbers as numbers, not as text', () => {
    assert.ok(compareTableValues(9, 10) < 0)
    assert.ok(compareTableValues(10, 9) > 0)
    assert.equal(compareTableValues(-3, -3), 0)
    assert.ok(compareTableValues(0, 0.5) < 0)
})

test('compareTableValues: false before true', () => {
    assert.ok(compareTableValues(false, true) < 0)
    assert.ok(compareTableValues(true, false) > 0)
    assert.equal(compareTableValues(true, true), 0)
})

test('compareTableValues: the rest as text, accents in their place', () => {
    assert.ok(compareTableValues('abeja', 'ácaro') < 0)
    assert.ok(compareTableValues('ácaro', 'avena') < 0)
    assert.equal(compareTableValues('x', 'x'), 0)
    assert.ok(compareTableValues('2026-12-13', '2026-12-14') < 0)
    // any case: 'alpha' before 'Zeta', not after it as a plain < would put it
    assert.ok(compareTableValues('alpha', 'Zeta') < 0)
})

test('compareTableValues: texts in natural order, the numbers inside them as numbers (0.5.97)', () => {
    assert.ok(compareTableValues('pod-9', 'pod-10') < 0)
    assert.ok(compareTableValues('pod-10', 'pod-9') > 0)
    assert.ok(compareTableValues('v1.2', 'v1.10') < 0)
    // a number and a text compare as texts, naturally
    assert.ok(compareTableValues(9, '10') < 0)
    assert.ok(compareTableValues(10, '9') > 0)
    const names = ['web-10', 'web-2', 'web-1', 'api-3']
    assert.deepEqual([...names].sort(compareTableValues), ['api-3', 'web-1', 'web-2', 'web-10'])
})

test('compareTableValues: sorting with it puts the absent values first and the rest in order', () => {
    // rows, as the hook sorts them (Array.sort never passes a bare undefined to the comparator)
    const rows = [{ v: 3 }, { v: undefined }, { v: 1 }, { v: null }, { v: 2 }]
    assert.deepEqual([...rows].sort((a, b) => compareTableValues(a.v, b.v)).map(r => r.v), [undefined, null, 1, 2, 3])
})
