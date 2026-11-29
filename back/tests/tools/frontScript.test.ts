import { test } from 'node:test'
import assert from 'node:assert/strict'
import zlib from 'zlib'
import { Request, Response } from 'express'
import { frontCacheControl, isCacheableFrontRequest, sendFrontScript } from '../../src/tools/FrontScript'

/*
    An extension's front.js is cached for good only when the URL names the version installed, never for an
    extension of kwirth-dev.json, and it goes out gzipped when the browser accepts it.
*/

const req = (query: Record<string, unknown>, acceptEncoding?: string): Request =>
    ({ query, headers: acceptEncoding === undefined ? {} : { 'accept-encoding': acceptEncoding } }) as unknown as Request

interface ISent { headers: Record<string, string>, body: unknown }

const res = (): { res: Response, sent: ISent } => {
    const sent: ISent = { headers: {}, body: undefined }
    const r = {
        setHeader: (name: string, value: string) => { sent.headers[name.toLowerCase()] = value },
        send: (body: unknown) => { sent.body = body }
    }
    return { res: r as unknown as Response, sent }
}

test('cacheable only when the version asked for is the one installed', () => {
    assert.equal(isCacheableFrontRequest(req({ v: '1.2.3' }), '1.2.3'), true)
    assert.equal(isCacheableFrontRequest(req({ v: '1.2.2' }), '1.2.3'), false, 'a page loaded before an upgrade')
    assert.equal(isCacheableFrontRequest(req({}), '1.2.3'), false, 'no version in the URL')
    assert.equal(isCacheableFrontRequest(req({ v: '' }), '1.2.3'), false)
    assert.equal(isCacheableFrontRequest(req({ v: ['1.2.3', '1.2.3'] }), '1.2.3'), false, 'a repeated parameter is not a version')
    assert.equal(isCacheableFrontRequest(req({ v: '1.2.3' }), undefined), false, 'not installed')
})

test('a dev extension is never cached, an installed one is cached for good or not at all', () => {
    assert.equal(frontCacheControl(true, true), 'no-store')
    assert.equal(frontCacheControl(true, false), 'no-store')
    assert.equal(frontCacheControl(false, true), 'public, max-age=31536000, immutable')
    assert.equal(frontCacheControl(false, false), 'no-store')
})

test('gzipped when the browser accepts it, and it is the same code', () => {
    const { res: r, sent } = res()
    sendFrontScript(req({}, 'gzip, deflate, br'), r, 'window.x = 1', 'no-store')
    assert.equal(sent.headers['content-encoding'], 'gzip')
    assert.equal(sent.headers['content-type'], 'application/javascript')
    assert.equal(sent.headers['vary'], 'Accept-Encoding')
    assert.equal(sent.headers['cache-control'], 'no-store')
    assert.equal(zlib.gunzipSync(sent.body as Buffer).toString('utf-8'), 'window.x = 1')
})

test('plain when the browser does not accept gzip', () => {
    for (const accept of [undefined, '', 'br', 'identity']) {
        const { res: r, sent } = res()
        sendFrontScript(req({}, accept), r, 'window.x = 1', 'public, max-age=31536000, immutable')
        assert.equal(sent.headers['content-encoding'], undefined, String(accept))
        assert.equal(sent.body, 'window.x = 1')
        assert.equal(sent.headers['cache-control'], 'public, max-age=31536000, immutable')
    }
})
