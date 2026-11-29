import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frontScriptUrl } from '../src/tools/frontScriptUrl.ts'

/*
    An extension's front.js is asked for by its version, so the browser caches it until the version changes;
    without a version, as a fresh download each time.
*/

test('with the version, the URL names it — the same URL every login, so it comes from the cache', () => {
    assert.equal(frontScriptUrl('http://k/core/plugins/log/front', '0.2.30'), 'http://k/core/plugins/log/front?v=0.2.30')
    assert.equal(frontScriptUrl('/core/plugins/log/front', '0.2.30'), frontScriptUrl('/core/plugins/log/front', '0.2.30'))
})

test('a new version is a new URL', () => {
    assert.notEqual(frontScriptUrl('/core/plugins/log/front', '0.2.30'), frontScriptUrl('/core/plugins/log/front', '0.2.31'))
})

test('a version with odd characters is escaped', () => {
    assert.equal(frontScriptUrl('/f', '1.0.0+build&x'), '/f?v=1.0.0%2Bbuild%26x')
})

test('without a version, a fresh download', () => {
    for (const version of [undefined, '']) {
        const url = frontScriptUrl('/core/themes/dark/front', version)
        assert.match(url, /^\/core\/themes\/dark\/front\?t=\d+$/)
    }
})
