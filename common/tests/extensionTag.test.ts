import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dceTagsOf, EExtensionTag, extensionTagsOf, isExtensionTag, isNamespacedTag } from '../src/ExtensionTag'

/*
    The extension tags catalogue (plans/completed/extension-taxonomy). Tags come from package.json files and manifest
    entries — a third party's among them — so reading them must keep what is in the catalogue and nothing
    else, and never throw.
*/

test('the catalogue: 55 tags, lower-case kebab, no repeats', () => {
    const values: string[] = Object.keys(EExtensionTag).map(k => EExtensionTag[k as keyof typeof EExtensionTag])
    assert.equal(values.length, 55)
    assert.equal(new Set(values).size, values.length)
    for (const v of values) assert.match(v, /^[a-z][a-z0-9-]*$/, v)
})

test('isExtensionTag: only catalogue strings', () => {
    assert.ok(isExtensionTag('ai'))
    assert.ok(isExtensionTag('live-data'))
    for (const bad of ['logs', 'AI', ' ai', 'ai ', '', 'network', 42, null, undefined, {}, ['ai']]) {
        assert.ok(!isExtensionTag(bad), String(bad))
    }
})

test('extensionTagsOf: keeps catalogue tags in their order, drops the rest and the repeats', () => {
    assert.deepEqual(extensionTagsOf(['observability', 'log', 'kubernetes']), [EExtensionTag.OBSERVABILITY, EExtensionTag.LOG, EExtensionTag.KUBERNETES])
    assert.deepEqual(extensionTagsOf(['ai', 'logs', 'ai', 7, null, 'Kubernetes', 'kubernetes']), [EExtensionTag.AI, EExtensionTag.KUBERNETES])
})

test('extensionTagsOf: anything that is not a list is no tags', () => {
    for (const raw of [undefined, null, 'ai', 'ai,log', 3, {}, { 0: 'ai' }, true]) assert.deepEqual(extensionTagsOf(raw), [], String(raw))
    assert.deepEqual(extensionTagsOf([]), [])
})

test('extensionTagsOf: a namespaced tag is still dropped (only DCEs keep them)', () => {
    assert.deepEqual(extensionTagsOf(['security', 'excubitor:lens']), [EExtensionTag.SECURITY])
})

test('isNamespacedTag: lower case, digits and hyphens on both sides of ONE colon', () => {
    for (const good of ['excubitor:lens', 'a:b', 'my-suite:v2', '0:0']) assert.ok(isNamespacedTag(good), good)
    for (const bad of ['a:b:c', ':x', 'x:', ':', 'X:Y', 'Excubitor:lens', 'a :b', 'a: b', 'a_b:c', 'a.b:c', 'security', '', 42, null, undefined, {}, ['a:b']]) {
        assert.ok(!isNamespacedTag(bad), String(bad))
    }
})

test('dceTagsOf: keeps catalogue AND namespaced tags in their order, drops the rest and the repeats', () => {
    assert.deepEqual(dceTagsOf(['security', 'excubitor:lens', 'networking']), [EExtensionTag.SECURITY, 'excubitor:lens', EExtensionTag.NETWORKING])
    assert.deepEqual(dceTagsOf(['excubitor:lens', 'excubitor:lens', 'security', 'security']), ['excubitor:lens', EExtensionTag.SECURITY])
    assert.deepEqual(dceTagsOf(['logs', 'a:b:c', ':x', 'X:Y', 7, null, {}, 'ns:value']), ['ns:value'])
})

test('dceTagsOf: anything that is not a list is no tags', () => {
    for (const raw of [undefined, null, 'excubitor:lens', 3, {}, { 0: 'a:b' }, true]) assert.deepEqual(dceTagsOf(raw), [], String(raw))
    assert.deepEqual(dceTagsOf([]), [])
})
