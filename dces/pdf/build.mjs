import esbuild from 'esbuild'
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'

/*
    A DCE bundles NOTHING of Kwirth's: its imports of common and common-back resolve against the
    globals the core publishes — 'window.__kwirth__' in the front end, 'global.__kwirth_back__' in the
    back end. That is what keeps the registry a single one: the DCE and its consumers see the same
    common-back, so the same getDce().
*/
const kwirthFrontGlobalsPlugin = {
    name: 'kwirth-globals',
    setup(build) {
        const globals = {
            '@kwirthmagnify/kwirth-common': 'window.__kwirth__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-front': 'window.__kwirth__.kwirthCommonFront',
        }
        for (const pkg of Object.keys(globals)) {
            build.onResolve({ filter: new RegExp(`^${pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }, () => ({ path: pkg, namespace: 'kwirth-globals' }))
        }
        build.onLoad({ filter: /.*/, namespace: 'kwirth-globals' }, (args) => ({
            contents: `const _m = ${globals[args.path]}; module.exports = Object.assign({}, _m, { default: _m, __esModule: true });`,
            loader: 'js',
        }))
    },
}

const kwirthBackGlobalsPlugin = {
    name: 'kwirth-back-globals',
    setup(build) {
        const backGlobals = {
            '@kwirthmagnify/kwirth-common': 'global.__kwirth_back__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-back': 'global.__kwirth_back__.kwirthCommonBack',
        }
        build.onResolve({ filter: /^@kwirthmagnify\/kwirth-common(-back)?$/ }, (args) => {
            if (backGlobals[args.path]) return { path: args.path, namespace: 'kwirth-back-globals' }
        })
        build.onLoad({ filter: /.*/, namespace: 'kwirth-back-globals' }, (args) => ({
            contents: 'module.exports = ' + backGlobals[args.path],
            loader: 'js',
        }))
    },
}

/*
    jsPDF loads html2canvas, canvg and dompurify with a dynamic import(), only for doc.html() and SVG images. They were
    more than half of front.js (≈320 KB of 850): they are left out, and a consumer that calls one of those methods gets
    an error that says so instead of a silent failure.
*/
const OPTIONAL_JSPDF_DEPS = ['html2canvas', 'canvg', 'dompurify']
const jspdfOptionalDepsPlugin = {
    name: 'jspdf-optional-deps',
    setup(build) {
        build.onResolve({ filter: new RegExp(`^(${OPTIONAL_JSPDF_DEPS.join('|')})$`) }, (args) => ({ path: args.path, namespace: 'jspdf-optional' }))
        build.onLoad({ filter: /.*/, namespace: 'jspdf-optional' }, (args) => ({
            contents: `throw new Error("DCE 'pdf' does not include '${args.path}': doc.html() and SVG images are not available")`,
            loader: 'js',
        }))
    },
}

// esbuild erases the types without looking at them: without this step the build would pass broken TS.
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

await esbuild.build({
    entryPoints: ['src/front/index.ts'],
    bundle: true,
    format: 'iife',
    outfile: 'dist/front.js',
    plugins: [kwirthFrontGlobalsPlugin, jspdfOptionalDepsPlugin],
    loader: { '.ts': 'ts' },
    target: 'es2020',
    define: { 'process.env.NODE_ENV': '"production"' },
    minify: true,
})
console.log('Built dist/front.js')


const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
const distMeta = {
    type: 'commonjs',
    extensionType: 'dce',
    id: meta.id,
    name: meta.name,
    displayName: meta.displayName,
    version: meta.version,
    description: meta.description,
    ...(meta.website ? { website: meta.website } : {}),
    ...(meta.publishConfig ? { publishConfig: meta.publishConfig } : {}),
    // Always true for a DCE: consumers keep the previous instance until the server restarts.
    requiresRestart: true,
    requiresExtension: meta.requiresExtension ?? [],
    tags: meta.tags ?? [],
    /*
        The contract travels with the package, so a consumer types getDce<IPdf>() by depending on the PUBLISHED
        version, never on a file: link into this repo. It names jspdf's and jspdf-autotable's types, hence the two
        dependencies: they are there for the consumer's typecheck. Kwirth installs the DCE from front.js and never
        runs npm on it.
    */
    types: 'index.d.ts',
    dependencies: {
        'jspdf': meta.devDependencies['jspdf'],
        'jspdf-autotable': meta.devDependencies['jspdf-autotable'],
    },
    homepage: 'https://kwirthmagnify.dev',
    repository: { type: 'git', url: 'git+https://github.com/kwirthmagnify/kwirth.git', directory: 'dces/pdf' },
    keywords: ['kwirth', 'kubernetes', 'dce', 'pdf', 'jspdf', 'report'],
}
fs.writeFileSync(path.join('dist', 'package.json'), JSON.stringify(distMeta, null, 2))
console.log('Wrote dist/package.json')

// The contract is types only, so its source IS a valid declaration file.
fs.copyFileSync(path.join('src', 'common', 'index.ts'), path.join('dist', 'index.d.ts'))
console.log('Copied the contract to dist/index.d.ts')

// The package page on npm is this README: publishing without it leaves a page that says nothing.
fs.copyFileSync('README.md', path.join('dist', 'README.md'))
console.log('Copied README.md to dist/')

