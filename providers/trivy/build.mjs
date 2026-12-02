import esbuild from 'esbuild'
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { backOptions, frontOptions, FRONT_ENTRY, writeDistMeta } from './build-common.mjs'

// esbuild erases the types without looking at them: without this step the build would pass broken TS.
// watch.mjs deliberately leaves it out, so that saving stays instantaneous.
const TSC = 'node_modules/typescript/lib/tsc.js'
if (fs.existsSync(TSC)) {
    try {
        execFileSync(process.execPath, [TSC, '--noEmit'], { stdio: 'inherit' })
        console.log('Typecheck passed')
    }
    catch {
        console.error('Typecheck failed — build aborted')
        process.exit(1)
    }
}
else {
    console.log('Skipping typecheck: typescript is not installed (run npm install)')
}

fs.mkdirSync('dist', { recursive: true })

await esbuild.build(backOptions)
console.log('Built dist/back.js')

if (fs.existsSync(FRONT_ENTRY)) {
    await esbuild.build(frontOptions)
    console.log('Built dist/front.js')
}
else {
    console.log('No src/front/index.tsx yet — skipping front build')
}

const meta = writeDistMeta()
console.log('Wrote dist/package.json')

// El publish sale de dist/, asi que el README tiene que estar AHI o el paquete se publica sin el:
// npm solo recoge automaticamente el que esta junto al package.json que publica.
if (fs.existsSync('README.md')) {
    fs.copyFileSync('README.md', path.join('dist', 'README.md'))
    console.log('Copied README.md to dist/')
}
else {
    console.warn('WARNING: no README.md — the published package would have none')
}

console.log(`Done. Run 'npm publish' on your 'dist' folder to publish to npmjs.`)
console.log(`Package will be installable on Kwirth via: https://registry.npmjs.org/${meta.publisher}/kwirth-provider-${meta.id}/-/kwirth-provider-${meta.id}-${meta.version}.tgz`)
