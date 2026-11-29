import { Request, Response } from 'express'
import zlib from 'zlib'

/*
    How an extension's front.js goes out (plugins, themes, homepages, DCEs).

    The front end asks for it as `…/front?v=<installed version>`. A published version never changes its
    content, so the answer is cacheable for good: from the second login on, the browser takes it from its
    own cache instead of downloading every bundle again (with thirty plugins installed that was 11 MB
    per login, before a single channel could be drawn).

    It is cacheable ONLY when the version asked for is the one installed. A request that names another one
    (a page loaded before an upgrade) is answered with the current code but not cached, or that URL would
    keep the wrong code for a year. An extension of kwirth-dev.json is never cached: it is rebuilt keeping
    its version, and the hot reload has to see each build.

    And it goes out compressed when the browser accepts it: JavaScript shrinks to a fraction, which is what
    the first login and the dev extensions still download.
*/

const IMMUTABLE = 'public, max-age=31536000, immutable'

/** Whether this request may be cached for good: it names a version, and that version is the one installed. */
export const isCacheableFrontRequest = (req: Request, installedVersion: string | undefined): boolean => {
    const asked = req.query.v
    return typeof asked === 'string' && asked !== '' && installedVersion !== undefined && asked === installedVersion
}

/** The Cache-Control a front.js goes out with: for good, or not at all. */
export const frontCacheControl = (dev: boolean, cacheable: boolean): string =>
    !dev && cacheable ? IMMUTABLE : 'no-store'

/** Sends a front.js, gzipped when the browser accepts it. */
export const sendFrontScript = (req: Request, res: Response, code: string, cacheControl: string): void => {
    res.setHeader('Content-Type', 'application/javascript')
    res.setHeader('Cache-Control', cacheControl)
    res.setHeader('Vary', 'Accept-Encoding')
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
        res.setHeader('Content-Encoding', 'gzip')
        res.send(zlib.gzipSync(Buffer.from(code, 'utf-8')))
        return
    }
    res.send(code)
}
