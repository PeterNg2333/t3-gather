import { spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const evidence = join(root, '.state', 'fx-pictures')
const base = Number(process.argv[2] ?? 29000)
if (!Number.isInteger(base) || base < 1024 || base > 60000)
  throw new Error('Select an integer base port from 1024 to 60000.')

const manager = [
  process.env.npm_execpath,
  join(dirname(process.execPath), 'node_modules/corepack/dist/pnpm.js'),
  resolve(dirname(process.execPath), '../lib/node_modules/corepack/dist/pnpm.js'),
].find((candidate) => candidate && /pnpm\.(?:c?js)$/.test(candidate) && existsSync(candidate))
if (!manager)
  throw new Error('Install Corepack beside Node, or run this harness from a pnpm script.')

const env = {
  ...process.env,
  VITE_FIREBASE_EMULATORS: 'true',
  VITE_FIREBASE_DATABASE_EMULATOR_PORT: String(base),
  VITE_FIREBASE_AUTH_EMULATOR_PORT: String(base + 1),
  VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: String(base + 2),
  E2E_PORT: String(base + 6),
  PLAYWRIGHT_JSON_OUTPUT_NAME: join(evidence, 'browser.json'),
}
const steps: { name: string; exitCode: number | null; log: string }[] = []
mkdirSync(evidence, { recursive: true })
const configPath = join(evidence, 'firebase.json')
writeFileSync(
  configPath,
  JSON.stringify(
    {
      database: { rules: join(root, 'apps/firestore/.generated/database.rules.json') },
      firestore: {
        rules: join(root, 'apps/firestore/.generated/firestore.rules'),
        indexes: join(root, 'apps/firestore/firestore.indexes.json'),
      },
      emulators: {
        singleProjectMode: true,
        database: { host: '127.0.0.1', port: base },
        auth: { host: '127.0.0.1', port: base + 1 },
        firestore: { host: '127.0.0.1', port: base + 2, websocketPort: base + 5 },
        hub: { host: '127.0.0.1', port: base + 3 },
        logging: { host: '127.0.0.1', port: base + 4 },
        ui: { enabled: false },
      },
    },
    null,
    2,
  ),
  { flag: 'wx' },
)

const run = (name: string, args: readonly string[]): void => {
  console.log(`Running ${name}`)
  const result = spawnSync(process.execPath, [manager, ...args], {
    cwd: root,
    env,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  })
  const log = join(evidence, `${name}.log`)
  writeFileSync(log, `${result.stdout ?? ''}${result.stderr ?? ''}`)
  steps.push({ name, exitCode: result.status, log })
  if (result.status !== 0) throw new Error(`${name} failed. Read ${log}`, { cause: result.error })
}

const startedAt = new Date().toISOString()
const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim()
const workingTree = spawnSync('git', ['status', '--short'], { cwd: root, encoding: 'utf8' }).stdout
try {
  run('unit', [
    '--filter',
    '@t3-gather/client',
    'exec',
    'vitest',
    'run',
    '--project',
    'unit',
    'tests/shared/lobby/fx',
    'tests/shared/lobby/skill',
    'tests/engine/lobby-fx.layer.test.ts',
    'tests/engine/fx/fx-picture-texture.test.ts',
    'tests/plugins/lobby/cache',
    'tests/plugins/lobby/fx/fx-broadcast.service.test.ts',
    'tests/plugins/lobby/skill/skill-cast-feed.service.test.ts',
    'tests/plugins/lobby/skill/skill.service.test.ts',
    'tests/plugins/lobby/arena',
  ])
  run('generation', ['--filter', '@t3-gather/t3-link', 'verify:gen'])
  run('rules-build', ['--filter', '@t3-gather/firestore', 'rules:build:emulator'])
  run('surface', [
    '--filter',
    '@t3-gather/firestore',
    'exec',
    'firebase',
    '--config',
    configPath,
    'emulators:exec',
    '--project',
    'demo-t3-gather',
    '--only',
    'auth,firestore,database',
    'pnpm --filter @t3-gather/client exec vitest run --project emulator tests/kernel/firebase/fx-pictures.emulator.test.ts tests/kernel/firebase/skill-body.emulator.test.ts tests/kernel/firebase/presence.emulator.test.ts && pnpm --filter @t3-gather/client exec playwright test e2e/ui/fx-commands.spec.ts e2e/ui/fx-pictures.spec.ts e2e/ui/skill-local-cache.spec.ts --reporter=list,json',
  ])
  const screenshots = join(evidence, 'screenshots')
  mkdirSync(screenshots, { recursive: true })
  const results = join(root, 'apps/client/test-results/emulator')
  const images = readdirSync(results, { recursive: true, withFileTypes: true }).filter(
    (entry) => entry.isFile() && entry.name.startsWith('picture-') && entry.name.endsWith('.png'),
  )
  for (const image of images)
    copyFileSync(join(image.parentPath, image.name), join(screenshots, image.name))
  console.log(`FX picture verification passed. Evidence: ${evidence}`)
} finally {
  writeFileSync(
    join(evidence, 'run.json'),
    JSON.stringify(
      {
        head,
        workingTree,
        startedAt,
        finishedAt: new Date().toISOString(),
        basePort: base,
        steps,
      },
      null,
      2,
    ),
  )
  unlinkSync(configPath)
}
