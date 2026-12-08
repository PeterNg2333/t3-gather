import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveSnapshotPath, seedEmulator } from '../../apps/firestore/scripts/seed-emulator.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const args = process.argv.slice(2)
const preferPrivate = args.includes('--private')
const positional = args.filter((arg) => !arg.startsWith('--'))
const [e2eSpec, slug = 'feature'] = positional

if (!e2eSpec) {
  console.error('Usage: run-seeded-playwright.mjs <e2e-spec-path> [slug] [--private]')
  process.exit(1)
}

const snapshotPath = resolveSnapshotPath({ preferPrivate })
const summary = await seedEmulator({ snapshotPath })
console.log(
  `[verify:feature] Seeded ${summary.accounts} accounts and ${summary.firestoreDocs} docs from ${path.relative(REPO_ROOT, summary.snapshotPath)}.`,
)

const clientDir = path.join(REPO_ROOT, 'apps', 'client')
const playwrightCli = path.join(clientDir, 'node_modules', '@playwright', 'test', 'cli.js')
const clientSpecPath = e2eSpec.replace(/^apps\/client\//, '')
const screenshotDir = path.join(REPO_ROOT, '.state', 'verify-screenshots', slug)

const clientBin = path.join(clientDir, 'node_modules', '.bin')
const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH'
const nextPath = process.env[pathKey] ? `${clientBin}${path.delimiter}${process.env[pathKey]}` : clientBin

const run = spawnSync(process.execPath, [playwrightCli, 'test', clientSpecPath], {
  cwd: clientDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    [pathKey]: nextPath,
    VERIFY_SCREENSHOT_DIR: screenshotDir,
  },
})

process.exit(run.status ?? 1)
