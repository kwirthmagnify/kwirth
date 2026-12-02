import fs from 'fs'
import path from 'path'
import zlib from 'zlib'

/*
    What build.mjs and watch.mjs share — esbuild options, plugins and the dist/package.json.

    🔴 It is ONE module because the two had drifted apart: watch.mjs had no YAML loader (it failed with
    "No loader is configured for .yaml files" since the provider took over the operator in 0.4.0), it
    bundled the whole kwirth-common-back — the Kubernetes client included — instead of taking it from
    the core's global, it never built front.js, and on start it rewrote dist/package.json without
    `extensionType` and `type`. A watch that builds something different from the build is worse than
    no watch at all.
*/

/*
    The trivy-operator manifest is 131 KB of YAML that has to travel INSIDE back.js: it is what the
    provider applies when somebody installs the operator, and there is nowhere to read it from at
    runtime. It is gzipped into a base64 string at build time and unpacked on first use.
*/
export const yamlGzipPlugin = {
    name: 'yaml-gzip',
    setup(build) {
        build.onLoad({ filter: /\.yaml$/ }, (args) => {
            const compressed = zlib.gzipSync(fs.readFileSync(args.path)).toString('base64')
            return { contents: `module.exports = "${compressed}"`, loader: 'js' }
        })
    },
}

/*
    The common packages come from the global the core publishes; they are not bundled.

    This provider imports createCrdInformer from kwirth-common-back, which is a FUNCTION and not a
    type, so esbuild resolved the whole package — and inside it sits KubernetesTools, which imports
    @kubernetes/client-node. The result was a 15 MB back.js carrying the entire Kubernetes client,
    openid-client and rxjs included, while the core already has it loaded. Importing only TYPES costs
    nothing (the compiler erases them); one function is enough to drag in the whole barrel.

    ⚠️ This resolves at RUNTIME: an artifact built this way needs a core that publishes
    'global.__kwirth_back__'. That is already the case for the other providers on this pattern.
*/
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

// The front brings neither React nor MUI: it takes them from the ones the core has already loaded.
const kwirthFrontGlobalsPlugin = {
    name: 'kwirth-front-globals',
    setup(build) {
        const globals = {
            'react': 'window.__kwirth__.React',
            '@mui/material': 'window.__kwirth__.MUI.material',
            '@mui/icons-material': 'window.__kwirth__.MUI.icons',
            '@kwirthmagnify/kwirth-common': 'window.__kwirth__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-front': 'window.__kwirth__.kwirthCommonFront',
        }
        build.onResolve({ filter: /.*/ }, (args) => {
            if (globals[args.path]) return { path: args.path, namespace: 'kwirth-globals' }
        })
        build.onLoad({ filter: /.*/, namespace: 'kwirth-globals' }, (args) => ({
            contents: 'module.exports = ' + globals[args.path],
            loader: 'js',
        }))
    },
}

export const backOptions = {
    entryPoints: ['src/index.ts'],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    outfile: 'dist/back.js',
    external: ['express'],
    plugins: [kwirthBackGlobalsPlugin, yamlGzipPlugin],
    loader: { '.ts': 'ts' },
    minify: false,
}

/*
    The front is what the gear of the providers manager opens, and it is optional: while src/front does
    not exist the core paints that gear disabled ('No configuration available').
*/
export const FRONT_ENTRY = 'src/front/index.tsx'

export const frontOptions = {
    entryPoints: [FRONT_ENTRY],
    bundle: true,
    format: 'iife',
    outfile: 'dist/front.js',
    plugins: [kwirthFrontGlobalsPlugin],
    loader: { '.tsx': 'tsx', '.ts': 'ts' },
    minify: false,
}

/** dist/package.json — what the core reads to know what this is. Returns package.json's own metadata. */
export const writeDistMeta = () => {
    const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
    const distMeta = { type: 'commonjs', extensionType: 'provider',
        id: meta.id,
        name: meta.name,
        displayName: meta.displayName,
        version: meta.version,
        description: meta.description,
        ...(meta.website ? { website: meta.website } : {}),
        requiresRestart: meta.requiresRestart ?? false,
        requiresExtension: meta.requiresExtension ?? [],
        tags: meta.tags ?? [],
    }
    fs.mkdirSync('dist', { recursive: true })
    fs.writeFileSync(path.join('dist', 'package.json'), JSON.stringify(distMeta, null, 2))
    return meta
}
