import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveDefaultBaseRef } from './base-ref.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = new Set(process.argv.slice(2))
const fastMode = args.has('--fast')
const strictContributor = args.has('--strict-contributor')
const baseRef = resolveDefaultBaseRef(repoRoot)

const steps = [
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
  { name: 'Script unit tests', command: 'node', args: ['--test', 'scripts/checks/*.test.mjs'] },
  { name: 'TypeScript check', command: 'pnpm', args: ['check'] },
  { name: 'Lint & dependency boundaries', command: 'pnpm', args: ['lint'] },
  { name: 'Format check', command: 'pnpm', args: ['format:check'] },
  { name: 'Workspace unit tests', command: 'pnpm', args: ['test'] },
  ...(fastMode
    ? []
    : [
        {
          name: 'Firebase rules & emulator integration',
          command: 'pnpm',
          args: ['test:emulator'],
        },
        { name: 'Playwright browser E2E', command: 'pnpm', args: ['test:e2e'] },
      ]),
  { name: 'Production build', command: 'pnpm', args: ['build'] },
]

const results = []

for (const step of steps) {
  console.log(`\n==> ${step.name}`)
  const startedAt = Date.now()
  const run = spawnSync(step.command, step.args, {
    cwd: repoRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  })
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1)
  const passed = run.status === 0
  results.push({ name: step.name, passed, elapsedSec })
  if (!passed) {
    console.error(`\nFAILED: ${step.name} (${elapsedSec}s)`)
    break
  }
}

console.log('\n=== PR Verification Summary ===')
for (const result of results) {
  console.log(`- [${result.passed ? 'PASS' : 'FAIL'}] ${result.name} (${result.elapsedSec}s)`)
}

if (results.some((r) => !r.passed) || results.length < steps.length) {
  process.exit(1)
}
