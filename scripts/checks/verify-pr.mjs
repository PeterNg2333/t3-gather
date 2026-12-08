import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDefaultBaseRef } from './base-ref.mjs'
import {
  LOCAL_EVIDENCE_REL,
  fingerprint,
  formatJst,
  git,
  listWorkingInputs,
  localToolchain,
  readLocalEvidence,
  readPnpmVersion,
  suitePathspecs,
  writeLocalEvidence,
} from './test-fingerprint.ts'
import { FAST_SUITES } from './test-inputs.ts'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = new Set(process.argv.slice(2))
const fastMode = args.has('--fast')
const strictContributor = args.has('--strict-contributor')
const reuseEnabled = !args.has('--no-reuse')
const baseRef = resolveDefaultBaseRef(repoRoot)
const pnpmVersion = readPnpmVersion(repoRoot)

const diffSteps = [
  {
    name: 'Safety & layout check',
    command: 'node',
    args: strictContributor
      ? ['scripts/checks/safety-check.mjs', '--base', baseRef, '--strict-contributor']
      : ['scripts/checks/safety-check.mjs'],
  },
  {
    name: 'Code smells & maintainability',
    command: 'node',
    args: ['scripts/checks/code-smells.mjs', '--base', baseRef],
  },
  {
    name: 'Feature verification contracts',
    command: 'node',
    args: ['scripts/checks/verification-gate.mjs', '--base', baseRef],
  },
]

const integrationSteps = fastMode
  ? []
  : [
      { name: 'Firebase rules & emulator integration', command: 'pnpm', args: ['test:emulator'] },
      { name: 'Playwright browser E2E', command: 'pnpm', args: ['test:e2e'] },
    ]

const suiteFingerprint = (suite) =>
  fingerprint(
    suite,
    listWorkingInputs(repoRoot, suitePathspecs(suite)),
    localToolchain(repoRoot, suite, pnpmVersion),
  )

const runStep = (name, command, commandArgs) => {
  console.log(`\n==> ${name}`)
  const startedAt = Date.now()
  const run = spawnSync(command, commandArgs, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  return {
    name,
    status: run.status === 0 ? 'PASS' : 'FAIL',
    elapsedSec: (Date.now() - startedAt) / 1000,
  }
}

const runSuite = (suite, store) => {
  const before = suiteFingerprint(suite)
  const previous = store[suite.name]
  if (reuseEnabled && previous?.fingerprint === before) {
    const note = `fp ${before.slice(0, 12)} from local run ${formatJst(previous.createdAt)} (HEAD ${previous.head.slice(0, 7)})`
    console.log(`\n==> [reuse] ${suite.name}: ${note}`)
    return {
      results: [{ name: `${suite.name} (reused: ${note})`, status: 'REUSE', elapsedSec: 0 }],
    }
  }
  console.log(
    `\n==> [run] ${suite.name}: ${previous ? 'inputs or toolchain changed' : 'no local evidence'}`,
  )
  const results = []
  for (const [bin, ...rest] of suite.commands) {
    const result = runStep(`${suite.name}: ${[bin, ...rest].join(' ')}`, bin, rest)
    results.push(result)
    if (result.status === 'FAIL') {
      return { results }
    }
  }
  return { results, fingerprint: before }
}

const recordPassedSuites = (store, passed) => {
  const head = git(repoRoot, ['rev-parse', 'HEAD']).trim()
  const createdAt = new Date().toISOString()
  for (const { suite, fingerprint: before } of passed) {
    if (suiteFingerprint(suite) === before) {
      store[suite.name] = { fingerprint: before, head, createdAt }
    } else {
      console.log(`Not recording ${suite.name}: files changed while it was running.`)
    }
  }
  writeLocalEvidence(repoRoot, store)
  console.log(`Local fast-suite evidence saved to ${LOCAL_EVIDENCE_REL}`)
}

const store = readLocalEvidence(repoRoot)
const results = []
const passedSuites = []
let failed = false

for (const step of diffSteps) {
  const result = runStep(step.name, step.command, step.args)
  results.push(result)
  failed = result.status === 'FAIL'
  if (failed) break
}

for (const suite of failed ? [] : FAST_SUITES) {
  const outcome = runSuite(suite, store)
  results.push(...outcome.results)
  if (outcome.fingerprint) passedSuites.push({ suite, fingerprint: outcome.fingerprint })
  failed = outcome.results.some((result) => result.status === 'FAIL')
  if (failed) break
}

for (const step of failed ? [] : integrationSteps) {
  const result = runStep(step.name, step.command, step.args)
  results.push(result)
  failed = result.status === 'FAIL'
  if (failed) break
}

if (passedSuites.length > 0) {
  recordPassedSuites(store, passedSuites)
}

console.log('\n=== PR Verification Summary ===')
for (const result of results) {
  console.log(`- [${result.status}] ${result.name} (${result.elapsedSec.toFixed(1)}s)`)
}

if (failed) {
  console.error('\nVerification failed.')
  process.exit(1)
}
