import { defineConfig } from '@playwright/test'
import base from './playwright.config.js'

/**
 * Phase 16 (C8): screenshots of the main pages at phone and desktop sizes, saved to
 * docs/phase-reports/phase-16-screens/ for review. Not a gate: CI and `npm run e2e` do not run it.
 * Run with `npm run screens` (same servers as the E2E suite).
 */
const project = (name) => {
  const found = base.projects.find((candidate) => candidate.name === name)
  return { ...found, testMatch: undefined, testIgnore: undefined }
}

export default defineConfig({
  ...base,
  testDir: './screens',
  outputDir: './test-results-screens',
  retries: 0,
  reporter: [['list']],
  projects: [
    { ...project('chromium'), name: 'desktop', testMatch: /desktop\.screens\.js/ },
    { ...project('phone-chromium'), name: 'phone', testMatch: /phone\.screens\.js/ },
  ],
})
