import esbuild from 'esbuild'
import fs from 'fs'
import { backOptions, frontOptions, FRONT_ENTRY, writeDistMeta } from './build-common.mjs'

/*
    The same options, plugins and dist/package.json as build.mjs (see build-common.mjs) — only without
    the typecheck, so that saving stays instantaneous.
*/
writeDistMeta()

const back = await esbuild.context(backOptions)
await back.watch()
console.log('[watch] Watching src/ — back.js rebuilds on every change.')
console.log('[watch] kwirth backend hot-reloads back.js automatically.')

if (fs.existsSync(FRONT_ENTRY)) {
    const front = await esbuild.context(frontOptions)
    await front.watch()
    console.log('[watch] front.js rebuilds on every change too.')
}
