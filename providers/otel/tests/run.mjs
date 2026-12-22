// Unit test runner of the otel provider (the fluentbit/trivy pattern).
// Bundles tests/**/*.test.ts with esbuild -> tests/.out (ESM node20) and runs them with `node --test`.
// The tests import ../src directly (the real code, not the dist).
import esbuild from 'esbuild'
import { readdirSync, mkdirSync, rmSync } from 'fs'
import { execFileSync } from 'child_process'
import path from 'path'

const TEST_DIR = 'tests'
const OUT_DIR = 'tests/.out'

const entries = readdirSync(TEST_DIR, { recursive: true })
    .map(String)
    .filter(f => f.endsWith('.test.ts'))
    .map(f => path.join(TEST_DIR, f))

if (entries.length === 0) { console.log('No tests (tests/**/*.test.ts).'); process.exit(0) }

rmSync(OUT_DIR, { recursive: true, force: true })
mkdirSync(OUT_DIR, { recursive: true })

// express, the kwirth packages and the OpenTelemetry SDK (devDependencies, used to produce real OTLP
// payloads) are resolved at runtime from node_modules
await esbuild.build({
    entryPoints: entries,
    bundle: true, format: 'esm', platform: 'node', target: 'node20',
    outdir: OUT_DIR, outbase: TEST_DIR, outExtension: { '.js': '.mjs' },
    external: ['express', '@kwirthmagnify/*', '@opentelemetry/*'],
    loader: { '.ts': 'ts' },
})

const bundled = readdirSync(OUT_DIR, { recursive: true }).map(String)
    .filter(f => f.endsWith('.mjs')).map(f => path.join(OUT_DIR, f))
try { execFileSync(process.execPath, ['--test', ...bundled], { stdio: 'inherit' }) }
catch { process.exit(1) }
