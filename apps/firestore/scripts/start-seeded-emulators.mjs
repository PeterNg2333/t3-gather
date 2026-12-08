import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveSnapshotPath, seedEmulator } from './seed-emulator.mjs'

const FIRESTORE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = path.resolve(FIRESTORE_DIR, '../..')

const args = process.argv.slice(2)
const preferPrivate = args.includes('--private')
const fileIndex = args.indexOf('--file')
const explicitFile = fileIndex >= 0 && args[fileIndex + 1] ? args[fileIndex + 1] : null
const snapshotPath = resolveSnapshotPath({ preferPrivate, explicitFile })

const rulesBuild = spawnSync(
  process.execPath,
  [path.join(FIRESTORE_DIR, 'build-rules.mjs'), '--emulator'],
  {
    cwd: FIRESTORE_DIR,
    stdio: 'inherit',
  },
)
if (rulesBuild.status !== 0) {
  process.exit(rulesBuild.status ?? 1)
}

const firebaseCli = path.join(
  FIRESTORE_DIR,
  'node_modules',
  'firebase-tools',
  'lib',
  'bin',
  'firebase.js',
)

const emulator = spawn(
  process.execPath,
  [
    firebaseCli,
    'emulators:start',
    '--project',
    'demo-t3-gather',
    '--only',
    'auth,firestore,database,ui',
  ],
  {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  },
)

const stopEmulator = () => {
  if (!emulator.killed) {
    emulator.kill('SIGINT')
  }
}

process.on('SIGINT', stopEmulator)
process.on('SIGTERM', stopEmulator)

emulator.on('exit', (code) => {
  process.exit(code ?? 0)
})

try {
  const summary = await seedEmulator({ snapshotPath })
  console.log(
    `\n[seeded-emulators] Ready with ${path.relative(REPO_ROOT, summary.snapshotPath)} (${summary.accounts} accounts, ${summary.firestoreDocs} Firestore docs).`,
  )
  console.log(
    '[seeded-emulators] Sign in via http://127.0.0.1:5173 using alice@example.com, bob@example.com, legacy@team.example.com, or maxed@team.example.com.\n',
  )
} catch (error) {
  console.error(`[seeded-emulators] Failed to seed snapshot: ${error.message}`)
  stopEmulator()
  process.exit(1)
}
