import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EDceState } from '@kwirthmagnify/kwirth-common'
import { serializableStatus } from '../../src/api/DceApi'

/*
    GET /core/dces sends each DCE's status with its instance. An instance holding a timer is circular: before this,
    one such DCE (the Internet exposure lens, once switched on) turned the whole listing into a 500 and the DCE
    manager could not even show what to uninstall.
*/

test('an instance that serialises travels as it is', () => {
    const entry = { state: EDceState.LOADED, instance: { id: 'sample', createdAt: 1, boots: 2 } }
    assert.equal(serializableStatus(entry), entry)
})

test('an instance holding a timer is left out, the state stays, and the listing serialises', () => {
    const timer = setInterval(() => undefined, 1_000_000)
    try {
        const entry = { state: EDceState.LOADED, instance: { timer } }
        const sent = serializableStatus(entry)
        assert.deepEqual(sent, { state: EDceState.LOADED, error: undefined })
        assert.doesNotThrow(() => JSON.stringify([{ id: 'internet-exposure', back: sent }]))
    }
    finally { clearInterval(timer) }
})

test('no status, or no instance (failed), passes through', () => {
    assert.equal(serializableStatus(undefined), undefined)
    const failed = { state: EDceState.FAILED, error: 'boom' }
    assert.equal(serializableStatus(failed), failed)
})
