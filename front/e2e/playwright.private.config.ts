import { defineConfig } from '@playwright/test'
import base from './playwright.config'

/*
    Config to run the PRIVATE specs from the core's Playwright project.

    'front/e2e/playwright.config.ts' ignores the private specs unless PRIVATE is set, and 'testIgnore'
    applies even when the file is named on the command line. The only change is dropping that pattern;
    everything else is inherited.

    It lives in Ianus's repo and NOT in the core's: the 'kwirth' repo is public and cannot carry files
    that name a paid plugin. It is copied to 'front/e2e/' to run, along with the specs. It has to be
    INSIDE 'front/e2e' for '@playwright/test' to resolve.
*/
export default defineConfig({ ...base, testIgnore: [] })
