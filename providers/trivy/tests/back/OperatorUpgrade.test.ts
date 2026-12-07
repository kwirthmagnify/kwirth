import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canUpgrade } from '../../src/front/operatorUpgrade'
import { ITrivyOperatorStatus } from '../../src/TrivyTypes'

/*
    When the gear's dialog turns INSTALL into UPGRADE. Lives in src/front but is plain logic, so it is
    tested here with the rest.
*/

const REV = 'abcdef012345'
/** `installedRevision` null = the Deployment carries no revision (installed by the provider ≤0.4.4, or by hand). */
const installed = (installedVersion: string | undefined, installedRevision: string | null = REV): ITrivyOperatorStatus =>
    ({ installed: true, detail: '', installedVersion, trivyVersion: '0.69.3', bundledVersion: '0.36.1', ...(installedRevision !== null ? { installedRevision } : {}), bundledRevision: REV })

test('an operator older than the bundled one is offered the upgrade', () => {
    assert.equal(canUpgrade(installed('0.30.1')), true)
    // numeric, not alphabetical: '0.9.0' sorts after '0.36.1' as text
    assert.equal(canUpgrade(installed('0.9.0')), true)
})

test('the same version with the same manifest is not offered anything', () => {
    assert.equal(canUpgrade(installed('0.36.1')), false)
})

test('🔴 the same version with ANOTHER manifest is offered it (0.4.5: the scan Jobs to 2Gi, operator still 0.36.1)', () => {
    assert.equal(canUpgrade(installed('0.36.1', '000000000000')), true)
})

test('🔴 the same version installed with no revision (provider ≤0.4.4) is offered it once', () => {
    assert.equal(canUpgrade(installed('0.36.1', null)), true)
})

test('🔴 a NEWER operator is not offered the button: it would be a downgrade — not even with another manifest', () => {
    assert.equal(canUpgrade(installed('0.37.0')), false)
    assert.equal(canUpgrade(installed('1.0.0')), false)
    assert.equal(canUpgrade(installed('0.37.0', '000000000000')), false)
    assert.equal(canUpgrade(installed('0.37.0', null)), false)
})

test('an installed operator of unknown version is offered it: re-applying repairs a half-broken install', () => {
    assert.equal(canUpgrade(installed(undefined)), true)
})

test('🔴 a Helm install is never offered it: not by version, not by revision, not with an unknown version', () => {
    const helm = (s: ITrivyOperatorStatus): ITrivyOperatorStatus => ({ ...s, helmRelease: 'trivy-operator' })
    assert.equal(canUpgrade(helm(installed('0.30.1'))), false)
    assert.equal(canUpgrade(helm(installed('0.36.1', null))), false)
    assert.equal(canUpgrade(helm(installed(undefined))), false)
})

test('nothing installed, or no status read yet, is never an upgrade', () => {
    assert.equal(canUpgrade({ installed: false, detail: '', bundledVersion: '0.36.1', bundledRevision: REV }), false)
    assert.equal(canUpgrade(undefined), false)
})
