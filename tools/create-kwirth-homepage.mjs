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
Usage: node tools/create-kwirth-homepage.mjs [options]

With no options the script asks everything interactively. Passing --id skips every
prompt and takes the remaining values from the flags (or their defaults).

  --id <kebab-case>
  --name <text>
  --publisher <@scope>
  --description <text>
  --website <url>
  --tags <a,b,...>          what it is for, from the catalogue (required with --id)
  --help                    this text
`)
    process.exit(0)
}

const interactive = !flag('id')
const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : undefined
const ask = (q, def) => interactive
    ? rl.question(def ? `${q} [${def}]: ` : `${q}: `).then(v => v.trim() || def || '')
    : Promise.resolve(def || '')

if (interactive) console.log('\n── Kwirth homepage scaffold ────────────────────────────────\n')

const id          = flag('id') ?? await ask('Homepage ID (kebab-case, e.g. my-homepage)')
const displayName = flag('name') ?? await ask('Display name', id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join(' '))
const description = flag('description') ?? await ask('Description', `${displayName} homepage for Kwirth`)
/*
    🔴 It is ASKED FOR, never assumed. This scaffolder used to write "@kwirthmagnify" into both the
    package name and the publisher, so anybody generating a homepage walked away with OUR scope inside
    their extension — and these tools exist precisely so that anyone can build one.

    The same shape the plugin, provider, dce and aitoolset scaffolders already use. The
    '@kwirthmagnify/kwirth-common-*' further down are DEPENDENCIES on Kwirth's own libraries, which is a
    different thing and stays as it is.
*/
requirePublisher(flag('publisher'), interactive)
const publisher   = flag('publisher') ?? await ask('Publisher name (e.g. @my-scope)', '@my-scope')
const website     = flag('website') ?? await ask('Website URL (optional)', '')
const tags        = await askTags(flag('tags'), interactive, ask)
if (rl) rl.close()

if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) {
    console.error('Error: Homepage ID must be lowercase kebab-case (e.g. my-homepage)')
    process.exit(1)
}

const className   = id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join('')
const homepageDir = path.resolve('homepages', id)

if (fs.existsSync(homepageDir)) {
    console.error(`Error: Directory already exists: ${homepageDir}`)
    process.exit(1)
}

fs.mkdirSync(path.join(homepageDir, 'src', 'front'), { recursive: true })

// ─── package.json ──────────────────────────────────────────────────────────────

const websiteLine = website ? `\n    "website": "${website}",` : ''
write('package.json', `{
    "id": "${id}",
    "name": "${artifactName(publisher, 'homepage', id)}",
    "displayName": "${displayName}",
    "extensionType": "homepage",
    "publisher": "${publisher}",
    "version": "0.1.0",
    "tags": ${JSON.stringify(tags)},
    "description": "${description}",${websiteLine}
    "requiresRestart": false,
    "requiresExtension": [],
    "type": "module",
    "scripts": {
        "build": "node build.mjs",
        "watch": "node watch.mjs"
    },
    "devDependencies": {
        "@kwirthmagnify/kwirth-common-front": "^0.5.102",
        "@mui/icons-material": "9.5.0",
        "@mui/material": "9.5.0",
        "@types/react": "^18.3.0",
        "esbuild": "^0.27.2",
        "react": "^18.3.0",
        "typescript": "^5.4.0"
    }
}
`)

// ─── README.md ─────────────────────────────────────────────────────────────────

// The build copies it into dist, so it is what npm shows: what the homepage is and the link to Kwirth.
write('README.md', `# ${displayName}: a homepage for Kwirth

${description}.

- Kwirth: https://kwirthmagnify.dev${website ? `\n- Website: ${website}` : ''}

Install it from Kwirth's marketplace and pick it as the homepage in the user settings.

## Building

\`\`\`
npm install
npm run build      # typecheck + bundle into dist/
cd dist
npm publish --access=public
\`\`\`
`)

// ─── tsconfig.json ─────────────────────────────────────────────────────────────

write('tsconfig.json', `{
    "compilerOptions": {
        "target": "ES2020",
        "module": "ESNext",
        "moduleResolution": "bundler",
        "strict": true,
        "lib": ["ES2020", "DOM"],
        "jsx": "react",
        "noEmit": true,
        "skipLibCheck": true
    },
    "include": ["src"]
}
`)

// ─── build.mjs ─────────────────────────────────────────────────────────────────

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
            '@kwirthmagnify/kwirth-common': 'window.__kwirth__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-front': 'window.__kwirth__.kwirthCommonFront',
            'recharts': 'window.__kwirth__.recharts',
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
    plugins: [kwirthGlobalsPlugin],
    loader: { '.tsx': 'tsx', '.ts': 'ts' },
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    target: 'es2020',
    minify: false,
})
console.log('Built dist/front.js')

const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
const distMeta = {
    id: meta.id,
    name: meta.name,
    displayName: meta.displayName,
    extensionType: 'homepage',
    version: meta.version,
    description: meta.description,
    ...(meta.website ? { website: meta.website } : {}),
    requiresRestart: meta.requiresRestart ?? false,
    requiresExtension: meta.requiresExtension ?? [],
    tags: meta.tags ?? [],
}
fs.writeFileSync(path.join('dist', 'package.json'), JSON.stringify(distMeta, null, 2))
// npm shows the README of the tarball: without it nobody knows what the package is, nor that it is for Kwirth
if (fs.existsSync('README.md')) fs.copyFileSync('README.md', path.join('dist', 'README.md'))
else console.warn('WARNING: no README.md — the published package would have none')
console.log('Wrote dist/package.json and README.md')

console.log(\`Done. Run 'npm publish --access=public' on your 'dist' folder to publish to npmjs.\`)
console.log(\`Package URL: https://registry.npmjs.org/\${meta.name}/-/\${meta.name.split('/').pop()}-\${meta.version}.tgz\`)
`)

// ─── watch.mjs ─────────────────────────────────────────────────────────────────

write('watch.mjs', `import esbuild from 'esbuild'

const kwirthGlobalsPlugin = {
    name: 'kwirth-globals',
    setup(build) {
        const globals = {
            'react': 'window.__kwirth__.React',
            '@mui/material': 'window.__kwirth__.MUI.material',
            '@mui/icons-material': 'window.__kwirth__.MUI.icons',
            '@kwirthmagnify/kwirth-common': 'window.__kwirth__.kwirthCommon',
            '@kwirthmagnify/kwirth-common-front': 'window.__kwirth__.kwirthCommonFront',
            'recharts': 'window.__kwirth__.recharts',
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

const ctx = await esbuild.context({
    entryPoints: ['src/front/index.ts'],
    bundle: true,
    format: 'iife',
    outfile: 'dist/front.js',
    plugins: [kwirthGlobalsPlugin],
    loader: { '.tsx': 'tsx', '.ts': 'ts' },
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    target: 'es2020',
    minify: false,
})

await ctx.watch()
console.log('Watching src/front/ for changes...')
`)

// ─── src/front/index.ts ────────────────────────────────────────────────────────

write('src/front/index.ts', `import { ${className} } from './${className}'

;(window as any).__kwirth_homepages__['${id}'] = {
    homepageId: '${id}',
    displayName: '${displayName}',
    Component: ${className}
}
`)

// ─── src/front/{ClassName}.tsx ─────────────────────────────────────────────────

write(`src/front/${className}.tsx`, `import React from 'react'
import { Box, Typography } from '@mui/material'
import { IHomepageProps } from '@kwirthmagnify/kwirth-common-front'

const ${className}: React.FC<IHomepageProps> = (props) => {
    return (
        <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 2, height: '100%', overflowY: 'auto' }}>
            <Typography variant="h5">${displayName}</Typography>
            {props.clusters.map(cluster => (
                <Box key={cluster.name} sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                    <Typography variant="body1">{cluster.name}</Typography>
                    <Typography variant="caption" color="text.secondary">{cluster.url}</Typography>
                </Box>
            ))}
            {props.clusters.length === 0 && (
                <Typography variant="body2" color="text.secondary">
                    No clusters defined. Add a cluster to get started.
                </Typography>
            )}
        </Box>
    )
}

export { ${className} }
`)

// ─── done ──────────────────────────────────────────────────────────────────────

console.log(`
✓ Homepage scaffolded at homepages/${id}/

Next steps:
  cd homepages/${id}
  npm install
  # Implement your homepage in src/front/${className}.tsx
  npm run build        # one-shot build
  npm run watch        # dev mode (hot-reload)
  cd dist
  npm publish --access=public   # publish to npmjs
`)

// ─── helpers ───────────────────────────────────────────────────────────────────

function write(file, content) {
    const fullPath = path.join(homepageDir, file)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, content, 'utf-8')
    console.log(`  wrote ${file}`)
}
