type Command = readonly string[]

type Suite = {
  readonly name: string
  readonly job: string
  readonly root: string | null
  readonly inputs: readonly string[]
  readonly commands: readonly Command[]
  readonly shards: number
}

const E2E_SHARDS = 8

const GLOBAL_INPUTS = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  '.prettierrc.json',
  '.github/workflows/deploy.yml',
  'scripts/checks/test-inputs.ts',
  'scripts/checks/test-fingerprint.ts',
  'scripts/checks/test-evidence.ts',
]

const TRUSTED_FILES = [
  '.github/workflows/deploy.yml',
  'scripts/checks/test-inputs.ts',
  'scripts/checks/test-fingerprint.ts',
  'scripts/checks/test-evidence.ts',
]

const pnpmRun = (pkg: string, scripts: readonly string[]): Command[] =>
  scripts.map((script) => ['pnpm', '--filter', pkg, 'run', script])

const FAST_SUITES: readonly Suite[] = [
  {
    name: 'scripts-fast',
    job: 'checks',
    root: 'scripts/checks',
    inputs: [
      'scripts/checks',
      '.githooks/pre-push',
      'apps/client/e2e/verification/qq-farm.verify.json',
      'apps/client/e2e/ui/farm-responsive.spec.ts',
      'checkignore.json',
      'apps/client/package.json',
      'apps/firestore/scripts/seed-emulator.mjs',
    ],
    commands: [['node', '--test', 'scripts/checks/*.test.mjs', 'scripts/checks/*.test.ts']],
    shards: 1,
  },
  {
    name: 'client-fast',
    job: 'checks',
    root: 'apps/client',
    inputs: [
      'apps/client',
      'firebase.json',
      'apps/firestore/firestore.rules.tmpl',
      'apps/firestore/database.rules.tmpl.json',
      'apps/t3-link/schemas',
    ],
    commands: pnpmRun('@t3-gather/client', ['check', 'lint', 'format:check', 'test', 'build']),
    shards: 1,
  },
  {
    name: 'gather-agent-fast',
    job: 'checks',
    root: 'apps/gather-agent',
    inputs: ['apps/gather-agent'],
    commands: pnpmRun('@t3-gather/gather-agent', ['check', 'lint', 'format:check', 'test']),
    shards: 1,
  },
  {
    name: 't3-link-fast',
    job: 'checks',
    root: 'apps/t3-link',
    inputs: ['apps/t3-link', 'firebase.json'],
    commands: pnpmRun('@t3-gather/t3-link', ['check', 'lint', 'format:check', 'test']),
    shards: 1,
  },
  {
    name: 'firestore-fast',
    job: 'checks',
    root: 'apps/firestore',
    inputs: ['apps/firestore', 'apps/client/package.json'],
    commands: pnpmRun('@t3-gather/firestore', ['lint', 'format:check', 'test']),
    shards: 1,
  },
]

const INTEGRATION_SUITES: readonly Suite[] = [
  {
    name: 'emulator',
    job: 'emulator',
    root: null,
    inputs: ['.'],
    commands: [['pnpm', 'test:emulator']],
    shards: 1,
  },
  {
    name: 'e2e',
    job: 'e2e',
    root: null,
    inputs: ['.'],
    commands: [['playwright', 'test', `--shard=*/${E2E_SHARDS}`]],
    shards: E2E_SHARDS,
  },
]

const featureSuite = (slugs: readonly string[]): Suite => ({
  name: 'feature-e2e',
  job: 'feature_e2e',
  root: null,
  inputs: ['.'],
  commands: [...slugs].sort().map((slug) => ['pnpm', 'verify:feature', slug]),
  shards: 1,
})

const findSuite = (name: string, featureSlugs: readonly string[] = []): Suite => {
  if (name === 'feature-e2e') {
    return featureSuite(featureSlugs)
  }
  const suite = [...FAST_SUITES, ...INTEGRATION_SUITES].find((entry) => entry.name === name)
  if (!suite) {
    throw new Error(`Unknown test suite: ${name}`)
  }
  return suite
}

const jobName = (suite: Suite, shard: number): string =>
  suite.shards > 1 ? `${suite.job} (${shard})` : suite.job

export {
  E2E_SHARDS,
  FAST_SUITES,
  GLOBAL_INPUTS,
  INTEGRATION_SUITES,
  TRUSTED_FILES,
  featureSuite,
  findSuite,
  jobName,
}
export type { Command, Suite }
