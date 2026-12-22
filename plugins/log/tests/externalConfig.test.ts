import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LogInstanceConfig, externalInstanceConfig } from '../src/front/LogConfig'

/*
    What Magnify gets when it runs log inside its own view (otlp-metrics PRD D14): the Kubernetes logs of the objects it
    opened, never the OTLP lines of every application, which belong to no container (D15).
*/

test('an embedded log streams Kubernetes and leaves OTLP out', () => {
    const embedded = externalInstanceConfig()
    assert.equal(embedded.otlp, false)
    assert.equal(embedded.kubernetes, true)
})

test('a tab of its own still takes both by default', () => {
    const tab = new LogInstanceConfig()
    assert.equal(tab.otlp, true)
    assert.equal(tab.kubernetes, true)
})
