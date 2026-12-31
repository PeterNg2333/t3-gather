import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { decideSuite, planOutputs } from './test-evidence.ts'
import type {
  ArtifactRef,
  Decision,
  EvidenceApi,
  EvidenceRecord,
  PlanContext,
  SuiteState,
} from './test-evidence.ts'
import {
  findUndeclaredReferences,
  fingerprint,
  git,
  listTreeInputs,
  listWorkingInputs,
  suitePathspecs,
} from './test-fingerprint.ts'
import type { Toolchain } from './test-fingerprint.ts'
import { E2E_SHARDS, FAST_SUITES, TRUSTED_FILES, findSuite } from './test-inputs.ts'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const TOOLCHAIN: Toolchain = { runner: 'ubuntu24/20261201.1', arch: 'X64', node: 'v24.0.0' }

const FIXTURE_FILES: Record<string, string> = {
  'package.json': '{"name":"fixture"}\n',
  'pnpm-lock.yaml': 'lockfileVersion: 9\n',
  'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n",
  '.prettierrc.json': '{"semi":false}\n',
  '.github/workflows/deploy.yml': 'name: Verify and deploy\n',
  'scripts/checks/test-inputs.ts': 'export {}\n',
  'scripts/checks/test-fingerprint.ts': 'export {}\n',
  'scripts/checks/test-evidence.ts': 'export {}\n',
  'scripts/checks/safety-check.mjs': 'export {}\n',
  'checkignore.json': '{}\n',
  'firebase.json': '{}\n',
  'apps/client/package.json': '{"name":"@t3-gather/client"}\n',
  'apps/client/src/shared/helpers.ts': 'export const add = (a: number, b: number) => a + b\n',
  'apps/client/tests/shared/fx-schema.test.ts':
    "import schema from '@repo/apps/t3-link/schemas/fx.json?raw'\n",
  'apps/firestore/firestore.rules.tmpl': 'rules_version = "2"\n',
  'apps/firestore/database.rules.tmpl.json': '{}\n',
  'apps/firestore/build-rules.mjs': 'export {}\n',
  'apps/gather-agent/src/cli.ts': 'export {}\n',
  'apps/t3-link/schemas/fx.json': '{"type":"object"}\n',
  'apps/t3-link/server.ts': 'export {}\n',
  'docs/guide.md': '# Guide\n',
}

const writeFiles = (root: string, files: Record<string, string>): void => {
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    writeFileSync(path.join(root, rel), content, 'utf8')
  }
}

const commitAll = (root: string, message: string): void => {
  git(root, ['add', '-A'])
  git(root, ['-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message])
}

const withFixtureRepo = (run: (root: string) => void): void => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'gather-evidence-test-'))
  try {
    git(root, ['init', '-q'])
    git(root, ['config', 'core.autocrlf', 'false'])
    writeFiles(root, FIXTURE_FILES)
    commitAll(root, 'base')
    run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const SUITE_NAMES = [
  'client-fast',
  'gather-agent-fast',
  't3-link-fast',
  'firestore-fast',
  'scripts-fast',
  'emulator',
] as const

const fingerprintsAt = (root: string, toolchain: Toolchain = TOOLCHAIN): Record<string, string> =>
  Object.fromEntries(
    SUITE_NAMES.map((name) => {
      const suite = findSuite(name)
      return [
        name,
        fingerprint(suite, listTreeInputs(root, 'HEAD', suitePathspecs(suite)), toolchain),
      ]
    }),
  )

const changedSuites = (root: string, files: Record<string, string>): string[] => {
  const before = fingerprintsAt(root)
  writeFiles(root, files)
  commitAll(root, 'change')
  const after = fingerprintsAt(root)
  return SUITE_NAMES.filter((name) => before[name] !== after[name])
}

test('client source edit invalidates client and whole-tree suites only', () => {
  withFixtureRepo((root) => {
    assert.deepEqual(
      changedSuites(root, { 'apps/client/src/shared/helpers.ts': 'export const add = 1\n' }),
      ['client-fast', 'emulator'],
    )
  })
})

test('firestore rules edit invalidates client-fast even though apps/client/src/shared is unchanged', () => {
  withFixtureRepo((root) => {
    assert.deepEqual(
      changedSuites(root, { 'apps/firestore/firestore.rules.tmpl': 'rules_version = "3"\n' }),
      ['client-fast', 'firestore-fast', 'emulator'],
    )
  })
})

test('t3-link schema edit invalidates client-fast through the @repo raw import', () => {
  withFixtureRepo((root) => {
    assert.deepEqual(
      changedSuites(root, { 'apps/t3-link/schemas/fx.json': '{"type":"array"}\n' }),
      ['client-fast', 't3-link-fast', 'emulator'],
    )
  })
})

test('t3-link server edit leaves client, gather-agent, firestore and scripts evidence reusable', () => {
  withFixtureRepo((root) => {
    assert.deepEqual(changedSuites(root, { 'apps/t3-link/server.ts': 'export const x = 1\n' }), [
      't3-link-fast',
      'emulator',
    ])
  })
})

test('gather-agent edit leaves client, t3-link, firestore and scripts evidence reusable', () => {
  withFixtureRepo((root) => {
    assert.deepEqual(
      changedSuites(root, { 'apps/gather-agent/src/cli.ts': 'export const x = 1\n' }),
      ['gather-agent-fast', 'emulator'],
    )
  })
})

for (const file of new Set([
  'pnpm-lock.yaml',
  'package.json',
  'pnpm-workspace.yaml',
  '.prettierrc.json',
  '.github/workflows/deploy.yml',
  ...TRUSTED_FILES,
])) {
  test(`global input ${file} invalidates every suite`, () => {
    withFixtureRepo((root) => {
      assert.deepEqual(changedSuites(root, { [file]: `changed ${file}\n` }), [...SUITE_NAMES])
    })
  })
}

test('docs-only edit keeps fast suites reusable but invalidates whole-tree integration suites', () => {
  withFixtureRepo((root) => {
    assert.deepEqual(changedSuites(root, { 'docs/guide.md': '# Changed\n' }), ['emulator'])
  })
})

test('toolchain change invalidates every suite', () => {
  withFixtureRepo((root) => {
    const before = fingerprintsAt(root)
    for (const toolchain of [
      { ...TOOLCHAIN, node: 'v24.1.0' },
      { ...TOOLCHAIN, runner: 'ubuntu24/20261208.1' },
      { ...TOOLCHAIN, arch: 'ARM64' },
    ]) {
      const after = fingerprintsAt(root, toolchain)
      assert.ok(
        SUITE_NAMES.every((name) => before[name] !== after[name]),
        JSON.stringify(toolchain),
      )
    }
  })
})

test('command list and feature slugs are part of the fingerprint', () => {
  withFixtureRepo((root) => {
    const fp = (slugs: string[]): string => {
      const suite = findSuite('feature-e2e', slugs)
      return fingerprint(suite, listTreeInputs(root, 'HEAD', suitePathspecs(suite)), TOOLCHAIN)
    }
    assert.notEqual(fp(['qq-farm']), fp(['qq-farm', 'personal-base']))
    assert.equal(fp(['personal-base', 'qq-farm']), fp(['qq-farm', 'personal-base']))
  })
})

test('working-tree fingerprint equals committed fingerprint for identical content', () => {
  withFixtureRepo((root) => {
    const suite = findSuite('client-fast')
    const specs = suitePathspecs(suite)
    writeFiles(root, { 'apps/client/src/shared/helpers.ts': 'export const add = 2\n' })
    const dirty = fingerprint(suite, listWorkingInputs(root, specs), TOOLCHAIN)
    commitAll(root, 'commit edit')
    assert.equal(fingerprint(suite, listTreeInputs(root, 'HEAD', specs), TOOLCHAIN), dirty)
    assert.equal(fingerprint(suite, listWorkingInputs(root, specs), TOOLCHAIN), dirty)
  })
})

test('untracked file inside a suite root changes the local working-tree fingerprint', () => {
  withFixtureRepo((root) => {
    const suite = findSuite('client-fast')
    const specs = suitePathspecs(suite)
    const before = fingerprint(suite, listWorkingInputs(root, specs), TOOLCHAIN)
    writeFiles(root, { 'apps/client/tests/new.test.ts': 'export {}\n' })
    assert.notEqual(fingerprint(suite, listWorkingInputs(root, specs), TOOLCHAIN), before)
  })
})

test('every cross-package reference in this repository is a declared suite input', () => {
  assert.deepEqual(findUndeclaredReferences(REPO_ROOT), [])
})

test('coverage guard reports an undeclared @repo import and relative escape', () => {
  withFixtureRepo((root) => {
    writeFiles(root, {
      'apps/client/tests/shared/rules.test.ts':
        "import raw from '@repo/apps/firestore/seeds/x.json?raw'\n",
      'apps/t3-link/tests/a.test.ts': "import { x } from '../../client/src/shared/helpers.ts'\n",
    })
    commitAll(root, 'undeclared')
    const found = findUndeclaredReferences(root, FAST_SUITES).map((r) => `${r.suite}:${r.target}`)
    assert.deepEqual(found.sort(), [
      'client-fast:apps/firestore/seeds/x.json',
      't3-link-fast:apps/client/src/shared/helpers.ts',
    ])
  })
})

const FP = 'f'.repeat(64)
const HEAD_SHA = 'a'.repeat(40)
const TRUSTED = Object.fromEntries(TRUSTED_FILES.map((file) => [file, `blob-${file}`]))
const CTX: PlanContext = { trustedBlobs: TRUSTED, reuseEnabled: true, branches: ['feat/x', 'main'] }

const stateFor = (name: string): SuiteState => ({
  suite: findSuite(name),
  fingerprint: FP,
  toolchain: TOOLCHAIN,
  inputs: [['apps/client/src/a.ts', 'new-oid']],
})

const artifact = (name: string, overrides: Partial<ArtifactRef> = {}): ArtifactRef => ({
  id: 1,
  name,
  expired: false,
  createdAt: '2026-12-09T01:00:00Z',
  runId: 100,
  repositoryId: 7,
  headRepositoryId: 7,
  ...overrides,
})

const record = (
  suite: string,
  job: string,
  overrides: Partial<EvidenceRecord> = {},
): EvidenceRecord => ({
  schema: 1,
  suite,
  fingerprint: FP,
  sha: HEAD_SHA,
  runId: 100,
  runAttempt: 1,
  job,
  createdAt: '2026-12-09T01:00:00Z',
  toolchain: TOOLCHAIN,
  inputs: [['apps/client/src/a.ts', 'old-oid']],
  ...overrides,
})

type FakeOptions = {
  artifacts?: (name: string) => ArtifactRef[]
  workflowPath?: string
  blobs?: Record<string, string>
  evidence?: (name: string) => unknown
  conclusion?: string
  throwOn?: string
}

const fakeApi = (suite: string, options: FakeOptions = {}): EvidenceApi => {
  const guard = (method: string): void => {
    if (options.throwOn === method) throw new Error(`HTTP 502 from ${method}`)
  }
  return {
    listArtifacts: (name) => {
      guard('listArtifacts')
      return options.artifacts ? options.artifacts(name) : [artifact(name)]
    },
    listRunArtifacts: () => [artifact(`evidence-${suite}-${'0'.repeat(64)}`, { runId: 99 })],
    listSuccessfulRuns: (branch) => [
      {
        id: 99,
        path: '.github/workflows/deploy.yml',
        event: 'push',
        headSha: HEAD_SHA,
        headBranch: branch,
        url: 'u',
      },
    ],
    getRun: (runId) => ({
      id: runId,
      path: options.workflowPath ?? '.github/workflows/deploy.yml',
      event: 'pull_request',
      headSha: HEAD_SHA,
      headBranch: 'feat/x',
      url: `https://github.com/o/r/actions/runs/${runId}`,
    }),
    listJobs: () =>
      [
        'checks',
        'emulator',
        ...Array.from({ length: E2E_SHARDS }, (_, index) => `e2e (${index + 1})`),
      ].map((name) => ({
        name,
        conclusion: options.conclusion ?? 'success',
        runAttempt: 1,
      })),
    blobAt: (_sha, file) => ({ ...TRUSTED, ...options.blobs })[file] ?? null,
    downloadEvidence: (runId, name) => {
      if (options.evidence) return options.evidence(name)
      const job = name.includes('-shard-')
        ? `e2e (${name.split('-shard-')[1]})`
        : findSuite(suite).job
      return record(suite, job, { runId: runId === 99 ? 99 : 100 })
    },
  }
}

const decide = (suite: string, options: FakeOptions = {}, ctx: PlanContext = CTX): Decision =>
  decideSuite(fakeApi(suite, options), ctx, stateFor(suite))

test('trusted evidence with identical fingerprint is reused and traceable', () => {
  const decision = decide('client-fast')
  assert.equal(decision.action, 'reuse')
  assert.equal(decision.sources[0]?.runId, 100)
  assert.equal(decision.sources[0]?.sha, HEAD_SHA)
})

test('sharded e2e is reused only when every shard has trusted evidence', () => {
  assert.equal(decide('e2e').action, 'reuse')
  assert.equal(decide('e2e').sources.length, E2E_SHARDS)
  const missingShard = decide('e2e', {
    artifacts: (name) => (name.endsWith('-shard-3') ? [] : [artifact(name)]),
  })
  assert.equal(missingShard.action, 'run')
})

const REJECTIONS: [string, FakeOptions, RegExp][] = [
  ['expired artifact', { artifacts: (n) => [artifact(n, { expired: true })] }, /expired/],
  ['fork run', { artifacts: (n) => [artifact(n, { headRepositoryId: 8 })] }, /fork/],
  ['other workflow', { workflowPath: '.github/workflows/evil.yml' }, /workflow/],
  [
    'modified workflow at source',
    { blobs: { '.github/workflows/deploy.yml': 'other' } },
    /deploy\.yml differs/,
  ],
  [
    'modified evidence script at source',
    { blobs: { 'scripts/checks/test-evidence.ts': 'x' } },
    /test-evidence\.ts differs/,
  ],
  ['malformed evidence', { evidence: () => ({ hello: 'world' }) }, /does not match/],
  [
    'fingerprint mismatch inside evidence',
    { evidence: () => record('client-fast', 'checks', { fingerprint: 'e'.repeat(64) }) },
    /does not match/,
  ],
  ['failed producer job', { conclusion: 'failure' }, /not successful/],
]

for (const [label, options, reason] of REJECTIONS) {
  test(`rejects evidence: ${label}`, () => {
    const decision = decide('client-fast', options)
    assert.equal(decision.action, 'run')
    assert.match(decision.reason, reason)
    assert.deepEqual(decision.sources, [])
  })
}

test('API failure falls back to running the suite', () => {
  const decision = decide('client-fast', { throwOn: 'listArtifacts' })
  assert.equal(decision.action, 'run')
  assert.match(decision.reason, /lookup failed .*HTTP 502.*rerunning/)
})

test('missing evidence explains which inputs changed since the baseline run', () => {
  const decision = decide('client-fast', { artifacts: () => [] })
  assert.equal(decision.action, 'run')
  assert.match(decision.reason, /inputs changed: apps\/client\/src\/a\.ts/)
  assert.match(decision.reason, /vs run 99/)
})

test('manual dispatch never reuses evidence', () => {
  const decision = decide('client-fast', {}, { ...CTX, reuseEnabled: false })
  assert.equal(decision.action, 'run')
  assert.match(decision.reason, /manual dispatch/)
})

test('plan outputs skip a fast suite only when it is reused', () => {
  const d = (suite: string, action: 'run' | 'reuse'): Decision => ({
    suite,
    action,
    fingerprint: FP,
    reason: '',
    sources: [],
  })
  const outputs = planOutputs([
    d('client-fast', 'run'),
    d('t3-link-fast', 'reuse'),
    d('emulator', 'reuse'),
    d('e2e', 'run'),
  ])
  assert.equal(outputs.checks_run_suites, 'client-fast')
  assert.equal(outputs.reuse_checks, 'false')
  assert.equal(outputs.reuse_emulator, 'true')
  assert.equal(outputs.reuse_e2e, 'false')
  assert.equal(outputs.reuse_feature_e2e, 'false')
  assert.equal(planOutputs([d('client-fast', 'reuse')]).reuse_checks, 'true')
  assert.equal(planOutputs([]).reuse_checks, 'false')
})
