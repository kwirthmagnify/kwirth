import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IDirectoryEntry, resolveLinks } from '../src/back/listing'

/*
    Reported on 2026-12-16: /etc/os-release had no View, Edit or File details, because it is a symbolic link and only
    type 0 got them. A link to a folder was worse: drawn as a file, it could not be opened.
*/
const NONE = { read: true, write: false, exec: false }
const entry = (name: string, type: number, size: string, time: number, target?: string): IDirectoryEntry =>
    ({ name, type, size, time, target, owner: 'root', group: 'root', userPermissions: NONE, groupPermissions: NONE, otherPermissions: NONE })

test('🔴 a link to a file is a file, with the size and date of the file', () => {
    const [e] = resolveLinks([entry('os-release', 2, '21', 1, '../usr/lib/os-release')], [entry('os-release', 0, '267', 99)])
    assert.equal(e.type, 0)
    assert.equal(e.size, '267')
    assert.equal(e.time, 99)
    assert.equal(e.target, '../usr/lib/os-release')
})

test('🔴 a link to a folder is a folder', () => {
    const [e] = resolveLinks([entry('bin', 2, '7', 1, 'usr/bin')], [entry('bin', 1, '4096', 99)])
    assert.equal(e.type, 1)
})

test('a broken link stays a link, and does not take the others down', () => {
    const r = resolveLinks([entry('gone', 2, '4', 1, 'nope'), entry('ok', 2, '4', 1, 'hosts')], [entry('ok', 0, '50', 2)])
    assert.deepEqual(r.map(e => e.type), [2, 0])
})

test('what is not a link is left as it was', () => {
    const plain = [entry('hosts', 0, '50', 1), entry('etc', 1, '4096', 1)]
    assert.deepEqual(resolveLinks(plain, [entry('hosts', 0, '999', 9)]), plain)
})
