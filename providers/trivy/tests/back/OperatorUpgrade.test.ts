import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canUpgrade } from '../../src/front/operatorUpgrade'
import { ITrivyOperatorStatus } from '../../src/TrivyTypes'

/*
    When the gear's dialog turns INSTALL into UPGRADE. Lives in src/front but is plain logic, so it is
    tested here with the rest.
*/

const installed = (installedVersion: string | undefined): ITrivyOperatorStatus => ({ installed: true, detail: '', installedVersion, trivyVersion: '0.69.3', bundledVersion: '0.36.1' })

test('an operator older than the bundled one is offered the upgrade', () => {
    assert.equal(canUpgrade(installed('0.30.1')), true)
    // numeric, not alphabetical: '0.9.0' sorts after '0.36.1' as text
    assert.equal(canUpgrade(installed('0.9.0')), true)
})

test('the same version is not offered anything', () => {
    assert.equal(canUpgrade(installed('0.36.1')), false)
})

test('🔴 a NEWER operator is not offered the button: it would be a downgrade', () => {
    assert.equal(canUpgrade(installed('0.37.0')), false)
    assert.equal(canUpgrade(installed('1.0.0')), false)
})

test('an installed operator of unknown version is offered it: re-applying repairs a half-broken install', () => {
    assert.equal(canUpgrade(installed(undefined)), true)
})

test('nothing installed, or no status read yet, is never an upgrade', () => {
    assert.equal(canUpgrade({ installed: false, detail: '', bundledVersion: '0.36.1' }), false)
    assert.equal(canUpgrade(undefined), false)
})
