import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const args = new Set(process.argv.slice(2))
const fastMode = args.has('--fast')
const strictContributor = args.has('--strict-contributor')

const steps = [
  {
    name: 'Safety & layout check',
    command: 'node',
    args: strictContributor
      ? ['scripts/checks/safety-check.mjs', '--base', 'origin/main', '--strict-contributor']
      : ['scripts/checks/safety-check.mjs'],
  },
  { name: 'Script unit tests', command: 'node', args: ['--test', 'scripts/checks/*.test.mjs'] },
  { name: 'TypeScript check', command: 'corepack', args: ['pnpm', 'check'] },
  { name: 'Lint & dependency boundaries', command: 'corepack', args: ['pnpm', 'lint'] },
  { name: 'Format check', command: 'corepack', args: ['pnpm', 'format:check'] },
  { name: 'Workspace unit tests', command: 'corepack', args: ['pnpm', 'test'] },
  ...(fastMode
    ? []
    : [
        {
          name: 'Firebase rules & emulator integration',
          command: 'corepack',
          args: ['pnpm', 'test:emulator'],
        },
        { name: 'Playwright browser E2E', command: 'corepack', args: ['pnpm', 'test:e2e'] },
      ]),
  { name: 'Production build', command: 'corepack', args: ['pnpm', 'build'] },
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
