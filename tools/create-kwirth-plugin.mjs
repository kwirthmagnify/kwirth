#!/usr/bin/env node
import { createInterface } from 'readline/promises'
import fs from 'fs'
import path from 'path'
import { artifactName, requirePublisher } from './artifact-name.mjs'
import { askTags } from './extension-tags.mjs'

// Non-interactive mode: as soon as --id arrives nothing is asked, useful for CI and for repeating a scaffold.
const argv = process.argv.slice(2)
const flag = (n) => {
    const i = argv.indexOf(`--${n}`)
    return i >= 0 && i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[i + 1] : undefined
}

if (argv.includes('--help')) {
    console.log(`
Usage: node tools/create-kwirth-plugin.mjs [options]

With no options the script asks everything interactively. Passing --id skips every
prompt and takes the remaining values from the flags (or their defaults).

  --id <kebab-case>       
  --name <text>           
  --publisher <@scope>    
  --description <text>    
  --icon <name>             An icon of the curated list (common-front/src/kwirthicons.ts), default Hub
  --website <url>
  --tags <a,b,...>          what it is for, from the catalogue (required with --id)
  --dce <[@scope/]id[:version],…>
                            DCEs this plugin consumes. It leaves the dependency declared and the
                            build ready to resolve them against the registry (default version 0.1.0).
                            The scope is part of the name and defaults to this plugin's publisher —
                            a paid plugin consuming a public DCE is spelled @kwirthmagnify/xyflow, and
                            a DCE still published under the old name, @kwirthmagnify/kwirth-dce-xyflow
  --help                    this text
`)
    process.exit(0)
}

const interactive = !flag('id')
const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : undefined
const ask = (q, def) => interactive
    ? rl.question(def ? `${q} [${def}]: ` : `${q}: `).then(v => v.trim() || def || '')
    : Promise.resolve(def || '')

if (interactive) console.log('\n── Kwirth plugin scaffold ──────────────────────────────────\n')

const id          = flag('id') ?? await ask('Plugin ID (kebab-case, e.g. my-plugin)')
const name        = flag('name') ?? await ask('Display name', id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join(' '))
/*  🔴 The publisher scope is ASKED FOR, never assumed, and the generated build.mjs/watch.mjs read it
    back from package.json instead of carrying a literal. They used to write "@kwirthmagnify" into
    dist/package.json and into the publish URL, so a plugin scaffolded under any other scope still
    announced itself as ours — and the dist name is what the marketplace and the installer go by.
    The '@kwirthmagnify/kwirth-common-*' names further down are DEPENDENCIES on Kwirth's own libraries,
    which is a different thing and stays fixed. */
requirePublisher(flag('publisher'), interactive)
const publisher   = flag('publisher') ?? await ask('Publisher name (e.g. @my-scope)', '@my-scope')
const description = flag('description') ?? await ask('Description', `${name} channel plugin for Kwirth`)
const icon        = flag('icon') ?? await ask('Icon name (from the curated list, common-front/src/kwirthicons.ts)', 'Hub')
const website     = flag('website') ?? await ask('Website URL (optional)', '')
const tags        = await askTags(flag('tags'), interactive, ask)
/*
    The DCEs this plugin consumes (plan: plans/completed/dce/PRD.md).

    Asked for here because getting it right afterwards means touching three places — the dependency in
    package.json, the mapping in build.mjs and the one in watch.mjs — and forgetting the mapping is the
    expensive mistake: the plugin BUNDLES the DCE's code, builds its own object, and the single instance
    the type guarantees quietly becomes two, with nothing failing.
*/
const dceRaw      = flag('dce') ?? (interactive ? await ask('DCEs it consumes ([@scope/]id[:version], comma separated; empty for none)', '') : '')
if (rl) rl.close()

/*  A DCE is named ACROSS scopes: a paid plugin regularly consumes a public DCE, which is why the scope
    is part of what is typed here and is NOT assumed to be the plugin's own. Three forms are accepted:

      xyflow                                 → @<this plugin's publisher>/kwirth-dce-xyflow
      @kwirthmagnify/xyflow                  → @kwirthmagnify/kwirth-dce-xyflow
      @kwirthmagnify/kwirth-dce-xyflow       → taken verbatim

    The third form lets anyone name a package exactly as it is published, whatever its shape. The id —
    what `requiresExtension` and the mapping key go by — is the same in all three: 'xyflow'. */
const dces = dceRaw.split(',').map(s => s.trim()).filter(Boolean).map(entry => {
    const colon   = entry.lastIndexOf(':')
    const spec    = colon > 0 ? entry.slice(0, colon) : entry
    const version = colon > 0 ? entry.slice(colon + 1) : '0.1.0'
    const slash   = spec.lastIndexOf('/')
    const scope   = slash >= 0 ? spec.slice(0, slash) : publisher
    const tail    = slash >= 0 ? spec.slice(slash + 1) : spec
    const dceId   = tail.replace(/^(kwirth-)?dce-/, '')
    return { id: dceId, version: version || '0.1.0', pkg: tail === dceId ? artifactName(scope, 'dce', dceId) : `${scope}/${tail}` }
})
for (const d of dces) {
    if (!/^[a-z][a-z0-9-]*$/.test(d.id)) {
        console.error(`Error: DCE id '${d.id}' must be lowercase kebab-case`)
        process.exit(1)
    }
    if (!d.pkg.startsWith('@')) {
        console.error(`Error: DCE '${d.id}' resolves to package '${d.pkg}', which is not scoped — pass the scope as @scope/${d.id}`)
        process.exit(1)
    }
}
// What goes into package.json, and the package → registry entry mapping the builds need.
const requiresExtension = dces.map(d => `{ "extensionType": "dce", "id": "${d.id}", "minVersion": "${d.version}" }`).join(', ')
const dceMappings = dces.map(d => `            '${d.pkg}': '${d.id}',`).join('\n')
// Declared as a real dependency too: the mapping only tells the BUILD what to resolve against the
// registry, and without the entry here neither npm install nor the typechecker ever sees the package.
const dceDeps = dces.map(d => `        "${d.pkg}": "^${d.version}",\n`).join('')

if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) {
    console.error('Error: Plugin ID must be lowercase kebab-case (e.g. my-plugin)')
    process.exit(1)
}

const className = id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join('')
const pluginDir = path.resolve('plugins', id)

if (fs.existsSync(pluginDir)) {
    console.error(`Error: Directory already exists: ${pluginDir}`)
    process.exit(1)
}

fs.mkdirSync(path.join(pluginDir, 'src', 'common'), { recursive: true })
fs.mkdirSync(path.join(pluginDir, 'src', 'back'), { recursive: true })
fs.mkdirSync(path.join(pluginDir, 'src', 'front'), { recursive: true })

// ─── package.json ──────────────────────────────────────────────────────────

const websiteLine = website ? `\n    "website": "${website}",` : ''
write('package.json', `{
    "id": "${id}",
    "name": "${artifactName(publisher, 'plugin', id)}",
    "displayName": "${name}",
    "extensionType": "plugin",
    "publisher": "${publisher}",
    "version": "0.1.0",
    "tags": ${JSON.stringify(tags)},
    "description": "${description}",
    "icon": "${icon}",${websiteLine}
    "requiresRestart": false,
    "requiresExtension": [${requiresExtension}],
    "type": "module",
    "scripts": {
        "build": "node build.mjs",
        "watch": "node watch.mjs"
    },
    "dependencies": {
${dceDeps}        "@kwirthmagnify/kwirth-common": "^0.5.100",
        "@kwirthmagnify/kwirth-common-back": "^0.6.22",
        "@kwirthmagnify/kwirth-common-front": "^0.5.102"
    },
    "devDependencies": {
        "@mui/icons-material": "9.5.0",
        "@mui/material": "9.5.0",
        "@types/express": "^4.17.21",
        "@types/node": "^20.12.13",
        "@types/react": "^18.3.0",
        "esbuild": "^0.27.2",
        "react": "^18.3.0",
        "react-dom": "^18.3.0",
        "typescript": "^5.4.0"
    }
}
`)

// ─── README.md ─────────────────────────────────────────────────────────────

// The build copies it into dist, so it is what npm shows: what the plugin is, what it needs, and the link to Kwirth.
const websiteReadme = website ? `\n- Website: ${website}` : ''
write('README.md', `# ${name}: a channel plugin for Kwirth

${description}.

- Kwirth: https://kwirthmagnify.dev${websiteReadme}

## What it does

(Describe what the channel shows and what the user can do with it.)

## Requirements

- Kwirth, with this plugin installed from the marketplace.
- (The scopes the user's access key needs, and the providers or DCEs it requires, if any.)

## Building

\`\`\`
npm install
npm run build      # typecheck + bundle into dist/
cd dist
npm publish --access=public
\`\`\`
`)

// ─── tsconfig.json ─────────────────────────────────────────────────────────

// It is not decorative: the build runs it with 'tsc --noEmit' before packaging. It carries jsx and lib
// DOM because src/front has .tsx, just like the tsconfig of any extension with a front end.
write('tsconfig.json', `{
    "compilerOptions": {
        "target": "ES2020",
        "module": "ESNext",
        "moduleResolution": "bundler",
        "jsx": "react",
        "strict": true,
        "lib": ["ES2020", "DOM"],
        "skipLibCheck": true,
        "esModuleInterop": true
    },
    "include": ["src"]
}
`)

/*
    The esbuild plugin that resolves a DCE's package against the REGISTRY instead of bundling it.

    This is the piece that keeps the single instance single: the consumer installs the DCE's package for
    its TYPES and, at runtime, gets the object kwirth already built. Bundled, it would carry its own copy
    of the code and build a second object — and nothing would fail, which is what makes it expensive.

    Empty when the plugin consumes no DCE: the scaffold does not leave machinery nobody asked for.
*/
const dcePluginSrc = dces.length ? `
const DCE_PACKAGES = {
${dceMappings}
}

const dceGlobal = (registry) => ({
    name: 'kwirth-dce-globals',
    setup(build) {
        // A fixed filter, and the decision inside: DCE_PACKAGES is what actually decides, so the regex
        // only has to be wide enough to let every entry reach it — no regex per id, no escaping to get
        // wrong. 🔴 It matches ANY scope on purpose: a paid plugin consuming a public DCE is the normal
        // case, and a filter pinned to one house silently skipped those imports, leaving the DCE bundled
        // in instead of resolved against the registry — the exact duplicate-instance bug the mapping is
        // there to prevent. The 'kwirth-' is optional so a DCE published under any other shape still
        // reaches DCE_PACKAGES, which is what decides.
        build.onResolve({ filter: /^@[^/]+\\/(kwirth-)?dce-/ }, (args) => (
            DCE_PACKAGES[args.path] ? { path: args.path, namespace: 'kwirth-dce' } : undefined
        ))
        build.onLoad({ filter: /.*/, namespace: 'kwirth-dce' }, (args) => ({
            // The instance kwirth built, never a copy of the code.
            contents: 'const _e = ' + registry + "['" + DCE_PACKAGES[args.path] + "']; module.exports = _e && _e.instance ? _e.instance : {};",
            loader: 'js',
        }))
    },
})
` : ''
const frontPlugins = dces.length ? `[kwirthGlobalsPlugin, dceGlobal('window.__kwirth_dce__')]` : `[kwirthGlobalsPlugin]`
const backPlugins  = dces.length ? `[kwirthBackGlobalsPlugin, dceGlobal('global.__kwirth_dce__')]` : `[kwirthBackGlobalsPlugin]`

// ─── build.mjs ─────────────────────────────────────────────────────────────

write('build.mjs', `import esbuild from 'esbuild'
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'

const kwirthGlobalsPlugin = {
    name: 'kwirth-globals',
    setup(build) {
        const globals = {
            'react': 'window.__kwirth__.React',
            '@mui/material': 'window.__kwirth__.MUI.material',
            '@mui/icons-material': 'window.__kwirth__.MUI.icons',
            // the curated icon list: the same object as above, which the core publishes once. Without it
            // esbuild bundles kwirthicons.js and, through it, MUI and emotion: the build breaks
            '@kwirthmagnify/kwirth-common-front/icons': 'window.__kwirth__.MUI.icons',
            '@kwirthmagnify/kwirth-common': 'window.__kwirth__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-front': 'window.__kwirth__.kwirthCommonFront',
            /*
                🔴 Everything the core publishes on window.__kwirth__ goes HERE, used or not: a
                package that is NOT on this map gets BUNDLED. llm-router (then vllm) shipped a 1 MB front.js without
                noticing, because importing recharts dragged in d3 and 382 lodash modules; with it
                mapped, the same bundle is 59 KB. If you use another library from the runtime barrel
                (codemirror, the file manager…), add it here too.
            */
            'recharts': 'window.__kwirth__.recharts',
            'react-dom': 'window.__kwirth__.ReactDOM',
            '@kwirthmagnify/kwirth-common-ai/front': 'window.__kwirth__.kwirthCommonAiFront',
            '@codemirror/view': 'window.__kwirth__.codeMirrorView',
            '@codemirror/state': 'window.__kwirth__.codeMirrorState',
            '@codemirror/commands': 'window.__kwirth__.codeMirrorCommands',
            '@codemirror/search': 'window.__kwirth__.codeMirrorSearch',
            '@codemirror/language': 'window.__kwirth__.codeMirrorLanguage',
            '@codemirror/lang-yaml': 'window.__kwirth__.codeMirrorLangYaml',
            '@codemirror/theme-one-dark': 'window.__kwirth__.codeMirrorThemeOneDark',
            '@uiw/react-codemirror': 'window.__kwirth__.uiwReactCodeMirror',
            '@jfvilas/react-file-manager': 'window.__kwirth__.jfvilasReactFileManager',
            'js-sha256': 'window.__kwirth__.jsSha256',
        }
        for (const pkg of Object.keys(globals)) {
            build.onResolve({ filter: new RegExp(\`^\${pkg.replace(/[.*+?^\$\{\}()|[\\\\]\\\\]/g, '\\\\$&')}$\`) }, () => ({ path: pkg, namespace: 'kwirth-globals' }))
        }
        build.onLoad({ filter: /.*/, namespace: 'kwirth-globals' }, (args) => ({
            contents: \`const _m = \${globals[args.path]}; let _d = (_m != null && 'default' in Object(_m)) ? _m.default : _m; if (typeof _d !== 'function' && _d != null && typeof _d.default !== 'undefined') _d = _d.default; module.exports = Object.assign({}, (typeof _m === 'object' && _m !== null) ? _m : {}, {default: _d, __esModule: true});\`,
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
        build.onResolve({ filter: /^@kwirthmagnify\\/kwirth-common(-back)?$/ }, (args) => {
            if (backGlobals[args.path]) return { path: args.path, namespace: 'kwirth-back-globals' }
        })
        build.onLoad({ filter: /.*/, namespace: 'kwirth-back-globals' }, (args) => ({
            contents: 'module.exports = ' + backGlobals[args.path],
            loader: 'js',
        }))
    },
}
${dcePluginSrc}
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

await esbuild.build({
    entryPoints: ['src/front/index.ts'],
    bundle: true,
    format: 'iife',
    outfile: 'dist/front.js',
    plugins: ${frontPlugins},
    loader: { '.tsx': 'tsx', '.ts': 'ts' },
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    target: 'es2020',
    minify: false,
})
console.log('Built dist/front.js')

await esbuild.build({
    entryPoints: ['src/back/index.ts'],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    outfile: 'dist/back.js',
    plugins: ${backPlugins},
    external: ['express'],
    loader: { '.ts': 'ts' },
    minify: false,
})
console.log('Built dist/back.js')

const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
const distMeta = {
    id: meta.id,
    name: \`\${meta.publisher}/kwirth-plugin-\${meta.id}\`,
    displayName: meta.displayName,
    extensionType: 'plugin',
    version: meta.version,
    description: meta.description,
    icon: meta.icon,
    ...(meta.website ? { website: meta.website } : {}),
    requiresRestart: meta.requiresRestart ?? false,
    requiresExtension: meta.requiresExtension ?? [],
    tags: meta.tags ?? [],
}
fs.writeFileSync(path.join('dist', 'package.json'), JSON.stringify(distMeta, null, 2))
// npm shows the README of the tarball: without it nobody knows what the package is, nor that it is for Kwirth
fs.copyFileSync('README.md', path.join('dist', 'README.md'))
console.log('Wrote dist/package.json and copied README.md to dist/')

const npmName = \`\${meta.publisher}/kwirth-plugin-\${meta.id}\`
console.log("Done. Run 'npm publish --access=public' on your 'dist' folder in order to publish your package to npmjs.")
console.log(\`Package will be accessible (and installable on Kwirth) via this URL: https://registry.npmjs.org/\${npmName}/-/kwirth-plugin-\${meta.id}-\${meta.version}.tgz\`)
`)

// ─── watch.mjs ─────────────────────────────────────────────────────────────

write('watch.mjs', `import esbuild from 'esbuild'
import fs from 'fs'
import path from 'path'

const kwirthGlobalsPlugin = {
    name: 'kwirth-globals',
    setup(build) {
        const globals = {
            'react': 'window.__kwirth__.React',
            '@mui/material': 'window.__kwirth__.MUI.material',
            '@mui/icons-material': 'window.__kwirth__.MUI.icons',
            // the curated icon list: the same object as above, which the core publishes once. Without it
            // esbuild bundles kwirthicons.js and, through it, MUI and emotion: the build breaks
            '@kwirthmagnify/kwirth-common-front/icons': 'window.__kwirth__.MUI.icons',
            '@kwirthmagnify/kwirth-common': 'window.__kwirth__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-front': 'window.__kwirth__.kwirthCommonFront',
            /*
                🔴 Everything the core publishes on window.__kwirth__ goes HERE, used or not: a
                package that is NOT on this map gets BUNDLED. llm-router (then vllm) shipped a 1 MB front.js without
                noticing, because importing recharts dragged in d3 and 382 lodash modules; with it
                mapped, the same bundle is 59 KB. If you use another library from the runtime barrel
                (codemirror, the file manager…), add it here too.
            */
            'recharts': 'window.__kwirth__.recharts',
            'react-dom': 'window.__kwirth__.ReactDOM',
            '@kwirthmagnify/kwirth-common-ai/front': 'window.__kwirth__.kwirthCommonAiFront',
            '@codemirror/view': 'window.__kwirth__.codeMirrorView',
            '@codemirror/state': 'window.__kwirth__.codeMirrorState',
            '@codemirror/commands': 'window.__kwirth__.codeMirrorCommands',
            '@codemirror/search': 'window.__kwirth__.codeMirrorSearch',
            '@codemirror/language': 'window.__kwirth__.codeMirrorLanguage',
            '@codemirror/lang-yaml': 'window.__kwirth__.codeMirrorLangYaml',
            '@codemirror/theme-one-dark': 'window.__kwirth__.codeMirrorThemeOneDark',
            '@uiw/react-codemirror': 'window.__kwirth__.uiwReactCodeMirror',
            '@jfvilas/react-file-manager': 'window.__kwirth__.jfvilasReactFileManager',
            'js-sha256': 'window.__kwirth__.jsSha256',
        }
        for (const pkg of Object.keys(globals)) {
            build.onResolve({ filter: new RegExp(\`^\${pkg.replace(/[.*+?^\$\{\}()|[\\\\]\\\\]/g, '\\\\$&')}$\`) }, () => ({ path: pkg, namespace: 'kwirth-globals' }))
        }
        build.onLoad({ filter: /.*/, namespace: 'kwirth-globals' }, (args) => ({
            contents: \`const _m = \${globals[args.path]}; let _d = (_m != null && 'default' in Object(_m)) ? _m.default : _m; if (typeof _d !== 'function' && _d != null && typeof _d.default !== 'undefined') _d = _d.default; module.exports = Object.assign({}, (typeof _m === 'object' && _m !== null) ? _m : {}, {default: _d, __esModule: true});\`,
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
        build.onResolve({ filter: /^@kwirthmagnify\\/kwirth-common(-back)?$/ }, (args) => {
            if (backGlobals[args.path]) return { path: args.path, namespace: 'kwirth-back-globals' }
        })
        build.onLoad({ filter: /.*/, namespace: 'kwirth-back-globals' }, (args) => ({
            contents: 'module.exports = ' + backGlobals[args.path],
            loader: 'js',
        }))
    },
}
${dcePluginSrc}
fs.mkdirSync('dist', { recursive: true })

const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
fs.writeFileSync(path.join('dist', 'package.json'), JSON.stringify({
    id: meta.id, name: \`\${meta.publisher}/kwirth-plugin-\${meta.id}\`, displayName: meta.displayName,
    version: meta.version, description: meta.description, icon: meta.icon,
    ...(meta.website ? { website: meta.website } : {}),
    requiresRestart: meta.requiresRestart ?? false, requiresExtension: meta.requiresExtension ?? [], tags: meta.tags ?? []
}, null, 2))

const frontCtx = await esbuild.context({
    entryPoints: ['src/front/index.ts'],
    bundle: true,
    format: 'iife',
    outfile: 'dist/front.js',
    plugins: ${frontPlugins},
    loader: { '.tsx': 'tsx', '.ts': 'ts' },
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    target: 'es2020',
    minify: false,
})

const backCtx = await esbuild.context({
    entryPoints: ['src/back/index.ts'],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    outfile: 'dist/back.js',
    plugins: ${backPlugins},
    external: ['express'],
    loader: { '.ts': 'ts' },
    minify: false,
})

await frontCtx.watch()
await backCtx.watch()

console.log('[watch] Watching src/ — front.js and back.js rebuild on every change.')
console.log('[watch] kwirth backend hot-reloads back.js automatically.')
console.log('[watch] kwirth frontend polls for front.js changes every 2s.')
`)

// ─── src/common/<Name>Types.ts ─────────────────────────────────────────────

write(`src/common/${className}Types.ts`, `import { IInstanceMessage } from '@kwirthmagnify/kwirth-common'

export interface I${className}InstanceConfig {
}

export interface I${className}Message extends IInstanceMessage {
    msgtype: '${id}message'
}

export interface I${className}MessageResponse extends IInstanceMessage {
    msgtype: '${id}messageresponse'
    text: string
}
`)

// ─── src/back/index.ts ─────────────────────────────────────────────────────

write('src/back/index.ts', `import {
    IInstanceConfig, ISignalMessage, IInstanceMessage, AccessKey, accessKeyDeserialize,
    EClusterType, BackChannelData, EInstanceMessageType,
    EInstanceMessageAction, EInstanceMessageFlow, ESignalMessageLevel,
    IBackChannelRequirements
} from '@kwirthmagnify/kwirth-common'
import { IChannelInstances } from '@kwirthmagnify/kwirth-common'
import { IBackChannelObject, IChannel } from '@kwirthmagnify/kwirth-common-back'
import { Request, Response } from 'express'
import { I${className}InstanceConfig, I${className}MessageResponse } from '../common/${className}Types'

interface IAsset {
    podNamespace: string
    podName: string
    containerName: string
}

interface IInstance {
    instanceId: string
    accessKey: AccessKey
    config: I${className}InstanceConfig
    paused: boolean
    assets: IAsset[]
}

// 'implements IChannel' is what makes the compiler hold this class to the contract: without it, a method
// the core requires (getInstances, for instance) can be missing and the build still passes.
export class ${className}Channel implements IChannel {
    readonly channelId = '${id}'
    readonly requirements: IBackChannelRequirements = { storage: false, providers: [] }

    clusterInfo: any
    backChannelObject: IBackChannelObject
    private webSockets: { ws: WebSocket; lastRefresh: number; instances: IInstance[] }[] = []

    constructor(clusterInfo: any, backChannelObject: IBackChannelObject) {
        this.clusterInfo = clusterInfo
        this.backChannelObject = backChannelObject
    }

    getChannelData = (): BackChannelData => ({
        id: '${id}',
        routable: false,
        pauseable: false,
        modifiable: false,
        reconnectable: false,
        metrics: false,
        sources: [EClusterType.KUBERNETES],
        endpoints: [],
        websocket: false,
        cluster: false,
        resourced: true
    })

    getChannelScopeLevel = (scope: string): number => ['', 'none', 'cluster'].indexOf(scope)

    startChannel = async (): Promise<void> => {}
    processProviderEvent = (_providerId: string, _obj: unknown): void => {}
    endpointRequest = async (_endpoint: string, _req: Request, _res: Response): Promise<void> => {}
    websocketRequest = async (_ws: WebSocket): Promise<void> => {}

    processCommand = async (webSocket: WebSocket, instanceMessage: IInstanceMessage): Promise<boolean> => {
        if (!this.getInstance(webSocket, instanceMessage.instance)) {
            this.sendSignal(webSocket, EInstanceMessageAction.NONE, EInstanceMessageFlow.RESPONSE, ESignalMessageLevel.ERROR, instanceMessage.instance, 'Instance not found')
            return false
        }
        return true
    }

    addObject = async (webSocket: WebSocket, instanceConfig: IInstanceConfig, podNamespace: string, podName: string, containerName: string): Promise<boolean> => {
        let socket = this.webSockets.find(s => s.ws === webSocket)
        if (!socket) {
            this.webSockets.push({ ws: webSocket, lastRefresh: Date.now(), instances: [] })
            socket = this.webSockets[this.webSockets.length - 1]
        }
        let instance = socket.instances.find(i => i.instanceId === instanceConfig.instance)
        if (!instance) {
            instance = { instanceId: instanceConfig.instance, accessKey: accessKeyDeserialize(instanceConfig.accessKey), config: instanceConfig.data as I${className}InstanceConfig, paused: false, assets: [] }
            socket.instances.push(instance)
        }
        instance.assets.push({ podNamespace, podName, containerName })
        this.sendData(webSocket, instanceConfig.instance, \`Hello from ${name}! Monitoring \${podNamespace}/\${podName}/\${containerName}\`)
        return true
    }

    deleteObject = async (_ws: WebSocket, _cfg: IInstanceConfig, _ns: string, _pod: string, _ctr: string): Promise<boolean> => true

    pauseContinueInstance = (webSocket: WebSocket, instanceConfig: IInstanceConfig, action: EInstanceMessageAction): void => {
        const instance = this.getInstance(webSocket, instanceConfig.instance)
        if (instance) instance.paused = action === EInstanceMessageAction.PAUSE
    }

    modifyInstance = (_ws: WebSocket, _cfg: IInstanceConfig): void => {}

    stopInstance = (webSocket: WebSocket, instanceConfig: IInstanceConfig): void => {
        this.removeInstance(webSocket, instanceConfig.instance)
        this.sendSignal(webSocket, EInstanceMessageAction.STOP, EInstanceMessageFlow.RESPONSE, ESignalMessageLevel.INFO, instanceConfig.instance, '${name} stopped')
    }

    removeInstance = (webSocket: WebSocket, instanceId: string): void => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (socket) socket.instances = socket.instances.filter(i => i.instanceId !== instanceId)
    }

    /*
        ── Configuration portability (IExtension) ──────────────────────────────────────────────────

        Kwirth knows how to export and import a whole installation's configuration (Settings -> Kwirth
        -> Export). Of this plugin, what the CORE stores already travels — its installation
        configuration — without you having to do anything.

        What the core CANNOT export is whatever YOU store: should this channel start persisting
        configuration of its own (\`backChannelObject.writeStorage\`, a database, an external service),
        uncomment these two methods and fill them in. They are optional: as long as you do not
        implement them, the plugin is declared as not yet exporting its own, which is the truth.

        THREE RULES, and all three get forgotten:

          1. WHAT TRAVELS. Configuration only: what somebody put together by hand and would hate to
             redo. NOT the data you accumulate, nor THIS installation's preferences. When in doubt:
             would you want this the same in another cluster? If the answer is "it depends on the
             cluster", it does not travel.
          2. SECRETS. With \`includeCredentials\` false, the secret fields are returned EMPTY, they are
             not omitted: the destination has to be able to say which ones to fill in. And on
             importing, an empty secret must NOT delete the one that was already here.
          3. IDEMPOTENCE. Importing what you exported yourself cannot change anything. And what
             arrives may come from another cluster or be edited by hand: validate it.

        import { IExtensionExportOptions, IExtensionImportResult } from '@kwirthmagnify/kwirth-common'

        exportConfig = async (options: IExtensionExportOptions): Promise<unknown> => {
            const config = await this.backChannelObject.readStorage!('${id}-config', false) ?? {}
            void options
            return { config }
        }

        importConfig = async (data: unknown): Promise<IExtensionImportResult> => {
            const incoming = (data as { config?: unknown })?.config
            if (!incoming || typeof incoming !== 'object') {
                return { applied: 0, skipped: 0, warnings: ['no configuration found in the imported data'] }
            }
            await this.backChannelObject.writeStorage!('${id}-config', false, incoming)
            return { applied: 1, skipped: 0, warnings: [] }
        }
    \*/

    containsAsset = (_ws: WebSocket, _ns: string, _pod: string, _ctr: string): boolean => false

    containsInstance = (instanceId: string): boolean =>
        this.webSockets.some(s => s.instances.some(i => i.instanceId === instanceId))

    // What this channel has running, for the Status channel's Plugins tab. A connection counts while it
    // carries an instance: one left with none is on its way out.
    getInstances = (): IChannelInstances => {
        const carrying = this.webSockets.filter(s => s.instances.length > 0)
        return { instances: carrying.reduce((n, s) => n + s.instances.length, 0), connections: carrying.length }
    }

    containsConnection = (webSocket: WebSocket): boolean =>
        Boolean(this.webSockets.find(s => s.ws === webSocket))

    removeConnection = (webSocket: WebSocket): void => {
        this.webSockets = this.webSockets.filter(s => s.ws !== webSocket)
    }

    refreshConnection = (webSocket: WebSocket): boolean => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        if (socket) { socket.lastRefresh = Date.now(); return true }
        return false
    }

    updateConnection = (newWebSocket: WebSocket, instanceId: string): boolean => {
        for (const entry of this.webSockets) {
            if (entry.instances.some(i => i.instanceId === instanceId)) {
                entry.ws = newWebSocket
                return true
            }
        }
        return false
    }

    private sendData = (ws: WebSocket, instanceId: string, text: string): void => {
        const msg: I${className}MessageResponse = {
            channel: '${id}',
            action: EInstanceMessageAction.NONE,
            flow: EInstanceMessageFlow.UNSOLICITED,
            type: EInstanceMessageType.DATA,
            instance: instanceId,
            msgtype: '${id}messageresponse',
            text
        }
        ws.send(JSON.stringify(msg))
    }

    private sendSignal = (ws: WebSocket, action: EInstanceMessageAction, flow: EInstanceMessageFlow, level: ESignalMessageLevel, instanceId: string, text: string): void => {
        const msg: ISignalMessage = { action, flow, channel: '${id}', instance: instanceId, type: EInstanceMessageType.SIGNAL, text, level }
        ws.send(JSON.stringify(msg))
    }

    private getInstance = (webSocket: WebSocket, instanceId: string): IInstance | undefined => {
        const socket = this.webSockets.find(s => s.ws === webSocket)
        return socket?.instances.find(i => i.instanceId === instanceId)
    }
}
`)

// ─── src/front/index.ts ────────────────────────────────────────────────────

write('src/front/index.ts', `import { ${className}Channel } from './${className}Channel'

declare global {
    interface Window { __kwirth_plugins__: Record<string, unknown> }
}

if (!window.__kwirth_plugins__) window.__kwirth_plugins__ = {}
window.__kwirth_plugins__['${id}'] = ${className}Channel
`)

// ─── src/front/<Name>Channel.tsx ───────────────────────────────────────────

write(`src/front/${className}Channel.tsx`, `import { FC } from 'react'
import { IChannel, IChannelRequirements, IChannelObject, IContentProps, ISetupProps, EChannelRefreshAction, IChannelMessageAction } from '@kwirthmagnify/kwirth-common-front'
import { EInstanceConfigScope } from '@kwirthmagnify/kwirth-common'
import { ${className}Setup, ${className}Icon } from './${className}Setup'
import { ${className}TabContent } from './${className}TabContent'
import { ${className}Config, ${className}InstanceConfig } from './${className}Config'
import { I${className}Data, ${className}Data } from './${className}Data'
import { I${className}MessageResponse } from '../common/${className}Types'

export class ${className}Channel implements IChannel {
    private setupVisible = false
    SetupDialog: FC<ISetupProps> = ${className}Setup
    TabContent: FC<IContentProps> = ${className}TabContent
    channelId = '${id}'

    requirements: IChannelRequirements = {
        accessString: false,
        clusterUrl: false,
        clusterInfo: false,
        exit: false,
        frontChannels: false,
        backChannels: false,
        metrics: false,
        notifier: false,
        notifications: false,
        setup: true,
        settings: false,
        palette: false,
        userSettings: false,
        webSocket: false,
    }

    getScope = () => EInstanceConfigScope.NONE
    getChannelIcon = (): JSX.Element => ${className}Icon
    getSetupVisibility = (): boolean => this.setupVisible
    setSetupVisibility = (v: boolean): void => { this.setupVisible = v }

    processChannelMessage = (channelObject: IChannelObject, wsEvent: MessageEvent): IChannelMessageAction => {
        const msg = JSON.parse(wsEvent.data) as I${className}MessageResponse
        const data = channelObject.data as I${className}Data
        if (msg.text) data.messages.push(msg.text)
        return { action: EChannelRefreshAction.REFRESH }
    }

    initChannel = async (channelObject: IChannelObject): Promise<boolean> => {
        channelObject.data = new ${className}Data()
        channelObject.instanceConfig = new ${className}InstanceConfig()
        channelObject.config = new ${className}Config()
        return false
    }

    startChannel = (channelObject: IChannelObject): boolean => {
        const data = channelObject.data as I${className}Data
        data.messages = []
        data.started = true
        return true
    }

    // 'started' is what the tab reads to show the common not-started screen (ChannelNotStarted) again.
    stopChannel = (channelObject: IChannelObject): boolean => {
        (channelObject.data as I${className}Data).started = false
        return true
    }
    pauseChannel = (_channelObject: IChannelObject): boolean => true
    continueChannel = (_channelObject: IChannelObject): boolean => true
    socketDisconnected = (_channelObject: IChannelObject): boolean => false
    socketReconnect = (_channelObject: IChannelObject): boolean => false
}
`)

// ─── src/front/<Name>Config.ts ─────────────────────────────────────────────

write(`src/front/${className}Config.ts`, `export { I${className}InstanceConfig } from '../common/${className}Types'

export interface I${className}Config {
}

export class ${className}Config implements I${className}Config {
}

export class ${className}InstanceConfig {
}
`)

// ─── src/front/<Name>Data.ts ───────────────────────────────────────────────

write(`src/front/${className}Data.ts`, `export interface I${className}Data {
    messages: string[]
    paused: boolean
    started: boolean
}

export class ${className}Data implements I${className}Data {
    messages: string[] = []
    paused = false
    started = false
}
`)

// ─── src/front/<Name>Setup.tsx ─────────────────────────────────────────────

write(`src/front/${className}Setup.tsx`, `import React from 'react'
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material'
import { ${icon} } from '@kwirthmagnify/kwirth-common-front/icons'
import { ISetupProps } from '@kwirthmagnify/kwirth-common-front'
import { ${className}Config, ${className}InstanceConfig } from './${className}Config'

const ${className}Icon = <${icon} />

const ${className}Setup: React.FC<ISetupProps> = (props: ISetupProps) => {
    const instanceConfig: ${className}InstanceConfig = props.setupConfig?.channelInstanceConfig || new ${className}InstanceConfig()
    const config: ${className}Config = props.setupConfig?.channelConfig || new ${className}Config()

    const ok = () => {
        props.onChannelSetupClosed(props.channel, { channelId: props.channel.channelId, channelConfig: config, channelInstanceConfig: instanceConfig }, true, false)
    }

    const cancel = () => {
        props.onChannelSetupClosed(props.channel, { channelId: props.channel.channelId, channelConfig: undefined, channelInstanceConfig: undefined }, false, false)
    }

    return (
        <Dialog open={true}>
            <DialogTitle>${name} settings</DialogTitle>
            <DialogContent>
            </DialogContent>
            <DialogActions>
                <Button variant='contained' onClick={ok}>OK</Button>
                <Button onClick={cancel}>Cancel</Button>
            </DialogActions>
        </Dialog>
    )
}

export { ${className}Setup, ${className}Icon }
`)

// ─── src/front/<Name>TabContent.tsx ────────────────────────────────────────

write(`src/front/${className}TabContent.tsx`, `import React, { useEffect, useRef, useState } from 'react'
import { IContentProps, ChannelNotStarted } from '@kwirthmagnify/kwirth-common-front'
import { Box, List, ListItem, ListItemText, Typography } from '@mui/material'
import { ${icon} } from '@kwirthmagnify/kwirth-common-front/icons'
import { I${className}Data } from './${className}Data'

export const ${className}TabContent: React.FC<IContentProps> = (props: IContentProps) => {
    const data = props.channelObject?.data as I${className}Data
    const messages = data?.messages ?? []

    // The tab fills the window from wherever it starts; the top is measured against the PAGE (+ scrollY), not the
    // viewport: measured against the viewport, any scroll of the page makes the tab grow by that much, for ever.
    const containerRef = useRef<HTMLDivElement | null>(null)
    const [containerTop, setContainerTop] = useState(0)
    useEffect(() => {
        const update = () => { if (containerRef.current) setContainerTop(containerRef.current.getBoundingClientRect().top + window.scrollY) }
        update()
        const ro = new ResizeObserver(update)
        ro.observe(document.body)
        return () => ro.disconnect()
    }, [])

    // Not started: the common screen every extension shows (icon and name, what starting gives, a Start button).
    if (!data?.started) {
        return (
            <Box ref={containerRef} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', height: \`calc(100vh - \${containerTop}px - 8px)\`, px: 4 }}>
                <ChannelNotStarted icon={<${icon} color='primary' />} name='${name}' hint='${name} not started. Start the channel to see its data.' channelObject={props.channelObject} />
            </Box>
        )
    }

    return (
        <Box ref={containerRef} sx={{ display: 'flex', flexDirection: 'column', height: \`calc(100vh - \${containerTop}px - 8px)\`, p: 2, gap: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <${icon} color='primary' />
                <Typography variant='h6'>${name}</Typography>
            </Box>
            <List dense sx={{ overflow: 'auto', flex: 1 }}>
                {messages.map((msg, i) => (
                    <ListItem key={i} disablePadding>
                        <ListItemText primary={msg} slotProps={{ primary: { variant: 'body2', sx: { fontFamily: 'monospace' } } }} />
                    </ListItem>
                ))}
            </List>
        </Box>
    )
}
`)

// ─── done ──────────────────────────────────────────────────────────────────

console.log(`
✓ Plugin scaffolded at plugins/${id}/

Next steps:
  cd plugins/${id}
  npm install
  npm run build        # one-shot build
  npm run watch        # dev mode (hot-reload)
  cd dist
  npm publish          # publish to npmjs
`)

// ─── helpers ───────────────────────────────────────────────────────────────

function write(file, content) {
    const fullPath = path.join(pluginDir, file)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, content, 'utf-8')
    console.log(`  wrote ${file}`)
}
