import { defineConfig } from '@playwright/test'
import { readFileSync } from 'fs'
import { join } from 'path'

// URL and credentials come from a LOCAL file (.creds.json, gitignored): never on the command line, never committed.
try {
    const c = JSON.parse(readFileSync(join(__dirname, '.creds.json'), 'utf-8'))
    const put = (k: string, v: unknown): void => { if (v !== undefined && v !== null && process.env[k] === undefined) process.env[k] = String(v) }
    put('TRACES_E2E_URL', c.url)
    put('TRACES_E2E_BACK', c.back)
    put('TRACES_E2E_USER', c.user)
    put('TRACES_E2E_PASS', c.pass)
    put('TRACES_E2E_CLUSTER', c.cluster)
}
catch { /* no file: env and defaults */ }

// E2E of the Traces plugin against the running dev environment. The build never imports it.
export default defineConfig({
    testDir: './tests',
    timeout: 180_000,   // the front's dev server recompiles and the login alone can take ~1 min
    fullyParallel: false,
    workers: 1,
    retries: 0,
    reporter: [['list']],
    use: {
        baseURL: process.env.TRACES_E2E_URL ?? 'http://localhost:3000',
        headless: true,
        screenshot: 'off',
        trace: 'off',
        video: 'off',
        ignoreHTTPSErrors: true,
        actionTimeout: 15_000,
        viewport: { width: 1600, height: 1000 }
    }
})
