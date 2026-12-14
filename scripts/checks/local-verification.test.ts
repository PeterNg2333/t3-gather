import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { FAST_SUITES } from './test-inputs.ts'

const featureScript = fileURLToPath(new URL('./verify-feature.mjs', import.meta.url))

test('local PR checks and the pre-push hook leave integration tests to GitHub Actions', () => {
  const hook = readFileSync(new URL('../../.githooks/pre-push', import.meta.url), 'utf8')
  const gate = readFileSync(new URL('./verify-pr.mjs', import.meta.url), 'utf8')
  assert.match(hook, /verify:pr:fast/)
  assert.match(gate, /verification-gate\.mjs/)
  const commands = FAST_SUITES.flatMap((suite) => suite.commands.map((args) => args.join(' ')))
  for (const source of [hook, gate, ...commands]) {
    assert.doesNotMatch(source, /--require-proof|verify:feature|test:e2e|test:emulator|playwright|verify-feature\.mjs/i)
  }
})

// An empty search path makes the Java check fail before any emulator or browser can start.
const checkFeature = (actions: boolean, ...args: string[]) =>
  spawnSync(process.execPath, [featureScript, 'qq-farm', ...args], {
    encoding: 'utf8',
    env: { PATH: '', SystemRoot: process.env.SystemRoot, CI: 'true', GITHUB_ACTIONS: String(actions) },
  })

test('local feature checks validate the contract without Java, even with CI=true', () => {
  for (const args of [[], ['--allow-draft-ci']]) {
    const result = checkFeature(false, ...args)
    assert.equal(result.status, 0, result.stderr)
    assert.match(result.stdout, /E2E has not run/)
  }
})

test('GitHub Actions and explicit local runs require real E2E prerequisites', () => {
  for (const result of [checkFeature(true), checkFeature(false, '--local-e2e')]) {
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Java 21/)
  }
})

test('legacy draft flags cannot defer a required or explicitly requested run', () => {
  for (const result of [
    checkFeature(true, '--allow-draft-ci'),
    checkFeature(false, '--local-e2e', '--allow-draft-ci'),
  ]) {
    assert.equal(result.status, 1)
    assert.match(result.stderr, /Cannot defer/)
  }
})

test('private snapshots require an explicit local run and never run on GitHub Actions', () => {
  for (const result of [checkFeature(false, '--private'), checkFeature(true, '--private', '--local-e2e')]) {
    assert.equal(result.status, 1)
    assert.match(result.stderr, /--private/)
  }
})
