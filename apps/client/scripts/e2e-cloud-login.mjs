import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from '@playwright/test'

const name = process.argv[2]
if (!name || !/^[a-z0-9][a-z0-9_-]{0,39}$/i.test(name)) {
  throw new Error(
    'Usage: corepack pnpm e2e:cloud:login <account-name> (letters, numbers, - and _).',
  )
}
const sessionDirectory = resolve(import.meta.dirname, '../../../.state/cloud')
const url = process.env.E2E_CLOUD_URL ?? 'https://t3-gather-daddc576.web.app'
const browser = await chromium.launch({ channel: 'chrome', headless: false })
try {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(url)
  console.log(
    'Sign in with Google in the opened Chrome window. This closes after the office loads.',
  )
  await page
    .getByRole('region', { name: 'Your profile' })
    .waitFor({ state: 'visible', timeout: 300_000 })
  await mkdir(sessionDirectory, { recursive: true })
  await context.storageState({ path: resolve(sessionDirectory, `${name}.json`), indexedDB: true })
  console.log(`Saved Google session ${name} in the gitignored .state/cloud directory.`)
} finally {
  await browser.close()
}
