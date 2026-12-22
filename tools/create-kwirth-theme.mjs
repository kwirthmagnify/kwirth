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
Usage: node tools/create-kwirth-theme.mjs [options]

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

if (interactive) console.log('\n── Kwirth theme scaffold ───────────────────────────────────\n')

const id          = flag('id') ?? await ask('Theme ID (kebab-case, e.g. my-theme)')
const displayName = flag('name') ?? await ask('Display name', id.split('-').map(s => s[0].toUpperCase() + s.slice(1)).join(' '))
const description = flag('description') ?? await ask('Description', `${displayName} theme for Kwirth`)
/*
    🔴 It is ASKED FOR, never assumed. This scaffolder used to write "@kwirthmagnify" into both the
    package name and the publisher, so anybody generating a theme walked away with OUR scope inside
    their extension — and these tools exist precisely so that anyone can build one.

    The same shape the plugin, provider, dce and aitoolset scaffolders already use.
*/
requirePublisher(flag('publisher'), interactive)
const publisher   = flag('publisher') ?? await ask('Publisher name (e.g. @my-scope)', '@my-scope')
const website     = flag('website') ?? await ask('Website URL (optional)', '')
const tags        = await askTags(flag('tags'), interactive, ask)
if (rl) rl.close()

if (!id || !/^[a-z][a-z0-9-]*$/.test(id)) {
    console.error('Error: Theme ID must be lowercase kebab-case (e.g. my-theme)')
    process.exit(1)
}

const themeDir = path.resolve('themes', id)

if (fs.existsSync(themeDir)) {
    console.error(`Error: Directory already exists: ${themeDir}`)
    process.exit(1)
}

fs.mkdirSync(path.join(themeDir, 'src', 'front'), { recursive: true })

// ─── package.json ──────────────────────────────────────────────────────────────

const websiteLine = website ? `\n    "website": "${website}",` : ''
write('package.json', `{
    "id": "${id}",
    "name": "${artifactName(publisher, 'theme', id)}",
    "publisher": "${publisher}",
    "version": "0.1.0",
    "tags": ${JSON.stringify(tags)},
    "displayName": "${displayName}",
    "extensionType": "theme",
    "description": "${description}",${websiteLine}
    "requiresRestart": false,
    "requiresExtension": [],
    "type": "module",
    "scripts": {
        "build": "node build.mjs",
        "watch": "node watch.mjs"
    },
    "devDependencies": {
        "@types/node": "^20.12.13",
        "esbuild": "^0.27.2",
        "typescript": "^5.4.0"
    }
}
`)

// ─── README.md ─────────────────────────────────────────────────────────────────

// The build copies it into dist, so it is what npm shows: what the theme is and the link to Kwirth.
write('README.md', `# ${displayName}: a theme for Kwirth

${description}.

- Kwirth: https://kwirthmagnify.dev${website ? `\n- Website: ${website}` : ''}

Install it from Kwirth's marketplace and pick it in the user settings.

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
        "noEmit": true
    },
    "include": ["src"]
}
`)

// ─── build.mjs ─────────────────────────────────────────────────────────────────

write('build.mjs', `import esbuild from 'esbuild'
import { execFileSync } from 'child_process'
import fs from 'fs'
import path from 'path'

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
    loader: { '.ts': 'ts' },
    target: 'es2020',
    minify: false,
})
console.log('Built dist/front.js')

const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
const distMeta = {
    id: meta.id,
    name: meta.name,
    displayName: meta.displayName,
    extensionType: 'theme',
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
import fs from 'fs'
import path from 'path'

fs.mkdirSync('dist', { recursive: true })

const meta = JSON.parse(fs.readFileSync('package.json', 'utf-8'))
fs.writeFileSync(path.join('dist', 'package.json'), JSON.stringify({
    id: meta.id,
    name: meta.name,
    displayName: meta.displayName,
    version: meta.version,
    description: meta.description,
    ...(meta.website ? { website: meta.website } : {}),
    requiresRestart: meta.requiresRestart ?? false, requiresExtension: meta.requiresExtension ?? [], tags: meta.tags ?? []
}, null, 2))

const frontCtx = await esbuild.context({
    entryPoints: ['src/front/index.ts'],
    bundle: true,
    format: 'iife',
    outfile: 'dist/front.js',
    loader: { '.ts': 'ts' },
    target: 'es2020',
    minify: false,
})

await frontCtx.watch()

console.log('[watch] Watching src/front — front.js rebuilds on every change.')
console.log('[watch] kwirth backend serves the updated front.js automatically (dev mode, no-cache).')
`)

// ─── src/front/index.ts ────────────────────────────────────────────────────────

write('src/front/index.ts', `declare global { interface Window { __kwirth_themes__: Record<string, unknown> } }
export {}

window.__kwirth_themes__ = window.__kwirth_themes__ ?? {}
window.__kwirth_themes__['${id}'] = {
    displayName: '${displayName}',
    getThemeOptions: (mode: 'light' | 'dark') => ({
        cssVariables: true,
        palette: {
            mode,
            primary:   { main: mode === 'dark' ? '#TODO_DARK_PRIMARY'   : '#TODO_LIGHT_PRIMARY' },
            secondary: { main: mode === 'dark' ? '#TODO_DARK_SECONDARY' : '#TODO_LIGHT_SECONDARY' },
            background: {
                default: mode === 'dark' ? '#TODO_DARK_BG'   : '#TODO_LIGHT_BG',
                paper:   mode === 'dark' ? '#TODO_DARK_PAPER' : '#TODO_LIGHT_PAPER',
            },
            text: {
                primary:   mode === 'dark' ? '#TODO_DARK_TEXT'  : '#TODO_LIGHT_TEXT',
                secondary: mode === 'dark' ? '#TODO_DARK_MUTED' : '#TODO_LIGHT_MUTED',
            },
            divider: mode === 'dark' ? '#TODO_DARK_DIVIDER' : '#TODO_LIGHT_DIVIDER',
        },
        shape: { borderRadius: 4 },
        typography: {
            fontFamily: "'TODO_FONT', sans-serif",
            fontSize: 13,
        },
        components: {
            // Add MUI component overrides here
        },
    }),
}
`)

// ─── done ──────────────────────────────────────────────────────────────────────

console.log(`
✓ Theme scaffolded at themes/${id}/

Next steps:
  cd themes/${id}
  npm install
  # Fill in your palette colors in src/front/index.ts
  npm run build        # one-shot build
  npm run watch        # dev mode (hot-reload)
  cd dist
  npm publish --access=public   # publish to npmjs
`)

// ─── helpers ───────────────────────────────────────────────────────────────────

function write(file, content) {
    const fullPath = path.join(themeDir, file)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    fs.writeFileSync(fullPath, content, 'utf-8')
    console.log(`  wrote ${file}`)
}
