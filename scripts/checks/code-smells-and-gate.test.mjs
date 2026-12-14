import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveDefaultBaseRef } from './base-ref.mjs'
import { inspectSourceFile } from './code-smells.mjs'
import { classifyChangedPath } from './safety-check.mjs'
import {
  PROOF_PATH_REL,
  getCurrentTreeHash,
  runVerificationGate,
  validateContractFile,
} from './verification-gate.mjs'

const cleanGitEnv = () => {
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_')) {
      delete env[key]
    }
  }
  return env
}

const makeTempGitRepo = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gather-gate-test-'))
  const env = cleanGitEnv()
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, env, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, env, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, env, stdio: 'ignore' })
  writeFileSync(path.join(dir, 'README.md'), '# test\n', 'utf8')
  execFileSync('git', ['add', '.'], { cwd: dir, env, stdio: 'ignore' })
  execFileSync('git', ['commit', '--no-gpg-sign', '-m', 'init'], { cwd: dir, env, stdio: 'ignore' })
  return dir
}

const sampleContract = (overrides = {}) => ({
  schemaVersion: 1,
  featureId: 'demo-game',
  ownerPaths: ['apps/client/src/plugins/games/demo-game/'],
  userJourney: {
    entryPoint: 'Open Settings -> Games -> Demo Game from the lobby.',
    action: 'Click Play and complete one round, then reload the browser.',
    expectedObservation: 'The score persists after reload inside the 16:9 frame.',
  },
  guardrails: {
    maxBounds: 'Max 50 items per player and 1000 coins cap.',
    legacySaveBehavior: 'Missing demo field defaults to empty object safely.',
    otherPlayersView: 'Other teammates see read-only score badge.',
    viewportCheck: 'Fits 1440x900 and 640x480 without horizontal overflow.',
  },
  verification: {
    e2eSpec: 'apps/client/e2e/ui/demo-game.spec.ts',
    controlledFailureCase: 'Zero-coin purchase button is disabled and leaves state unchanged.',
    snapshotAccounts: ['alice@example.com', 'legacy@team.example.com'],
    status: 'updated',
    changeNote: 'Added demo game verification contract.',
  },
  ...overrides,
})

test('classifyChangedPath treats e2e/verification contracts as Tier 1 safe-contributor', () => {
  assert.equal(
    classifyChangedPath('apps/client/e2e/verification/demo-game.verify.json'),
    'safe-contributor',
  )
})

test('code-smells flags too many inline constants and allows constants.ts', () => {
  const manyConstants = [
    'const MAX_HP = 100',
    'const MIN_HP = 0',
    'const DEFAULT_SPEED = 4',
    'const COOLDOWN_MS = 1000',
    'const BONUS_RATE = 2',
    'export const total = () => MAX_HP + MIN_HP + DEFAULT_SPEED + COOLDOWN_MS + BONUS_RATE',
  ].join('\n')

  const serviceFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/demo.service.ts',
    manyConstants,
  )
  assert.ok(serviceFindings.some((item) => item.rule === 'maintainable/extract-constants'))

  const constantsFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/constants.ts',
    manyConstants,
  )
  assert.equal(
    constantsFindings.some((item) => item.rule === 'maintainable/extract-constants'),
    false,
  )
})

test('code-smells flags boundary placement issues and honors @bypass', () => {
  const badCode = [
    "import React from 'react'",
    "import { x } from '../../../kernel/firebase/client.ts'",
    'export const attach = () => {',
    '  window.__secretState = { React, x }',
    '}',
  ].join('\n')

  const findings = inspectSourceFile('apps/client/src/plugins/games/demo/demo.dto.ts', badCode)
  const boundaryFindings = findings.filter((item) => item.rule === 'maintainable/boundary-placement')
  assert.ok(boundaryFindings.length >= 3)

  const bypassed = [
    'export const attach = () => {',
    '  /* @bypass maintainable/boundary-placement -- Intentional legacy bridge test. */',
    '  window.__secretState = 1',
    '}',
  ].join('\n')
  const bypassedFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/demo.helper.ts',
    bypassed,
  )
  assert.equal(
    bypassedFindings.some((item) => item.rule === 'maintainable/boundary-placement'),
    false,
  )

  const bareBypass = [
    'export const attach = () => {',
    '  /* @bypass maintainable/boundary-placement */',
    '  window.__secretState = 1',
    '}',
  ].join('\n')
  const bareBypassFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/demo.helper.ts',
    bareBypass,
  )
  assert.equal(
    bareBypassFindings.some((item) => item.rule === 'maintainable/boundary-placement'),
    true,
  )
})

test('code-smells flags deep nesting, long conditions, and long JSX className', () => {
  const nestedAndLong = [
    'export const View = (a: boolean, b: boolean, c: boolean, d: boolean, e: boolean, f: boolean, g: boolean) => {',
    '  if (a) { if (b) { if (c) { if (d) { if (e) { return null } } } } }',
    '  if (a && b && c && d && e && f && g) { return null }',
    `  return <div className="${'px-4 py-2 '.repeat(25)}">hi</div>`,
    '}',
  ].join('\n')
  const findings = inspectSourceFile('apps/client/src/plugins/games/demo/View.tsx', nestedAndLong)
  const rules = new Set(findings.map((item) => item.rule))
  assert.ok(rules.has('maintainable/max-depth'))
  assert.ok(rules.has('maintainable/long-condition'))
  assert.ok(rules.has('maintainable/long-jsx-class-name'))
})

test('code-smells flags nested ternaries, component effects, oversized effects, and expression-bodied long conditions', () => {
  const nestedTernary = [
    'export const label = (a: boolean, b: boolean) => (a ? "one" : b ? "two" : "three")',
    'export const single = (a: boolean) => (a ? "yes" : "no")',
    'export const chain = (a: boolean, b: boolean, c: boolean, d: boolean, e: boolean, f: boolean, g: boolean) => a && b && c && d && e && f && g',
  ].join('\n')
  const ternaryFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/demo.helper.ts',
    nestedTernary,
  )
  assert.equal(
    ternaryFindings.filter((item) => item.rule === 'maintainable/no-nested-ternary').length,
    1,
  )
  assert.ok(ternaryFindings.some((item) => item.rule === 'maintainable/long-condition'))

  const componentEffect = [
    "import { useEffect } from 'react'",
    'export const View = () => {',
    '  useEffect(() => {',
    '    return () => {}',
    '  }, [])',
    '  return <div />',
    '}',
  ].join('\n')
  const componentFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/View.tsx',
    componentEffect,
  )
  assert.ok(componentFindings.some((item) => item.rule === 'maintainable/no-effect-in-component'))

  const hugeEffectBody = Array.from({ length: 42 }, (_, index) => `  const v${index} = ${index}`).join('\n')
  const hookEffect = [
    "import { useEffect } from 'react'",
    'export const useBig = () => {',
    '  useEffect(() => {',
    hugeEffectBody,
    '  }, [])',
    '}',
  ].join('\n')
  const hookFindings = inspectSourceFile(
    'apps/client/src/plugins/games/demo/demo.hooks.ts',
    hookEffect,
  )
  assert.equal(
    hookFindings.some((item) => item.rule === 'maintainable/no-effect-in-component'),
    false,
  )
  assert.ok(hookFindings.some((item) => item.rule === 'maintainable/effect-too-large'))
})

test('code-smells flags save schemas that read game data from a catalog', () => {
  const rule = 'maintainable/save-limit-tracks-balance'
  const schemaFile = 'apps/client/src/plugins/games/demo/save.dto.ts'
  const findings = (file, lines) =>
    inspectSourceFile(file, lines.join('\n')).filter((item) => item.rule === rule)

  const tunable = findings(schemaFile, [
    "import { ANIMAL_IDS, ANIMAL_BALANCE, PASTURE_LIMITS as limits } from './pasture.catalog.ts'",
    'export const maxAnimals = limits.animals',
  ])
  assert.equal(tunable.length, 1)
  assert.match(tunable[0].message, /: ANIMAL_BALANCE, PASTURE_LIMITS\./)
  assert.equal(findings(schemaFile, ["import * as pasture from './pasture.catalog.ts'"]).length, 1)

  assert.deepEqual(
    findings(schemaFile, [
      "import { ANIMAL_IDS, type AnimalSpec } from './pasture.catalog.ts'",
      "import type { PondSpec } from './pond.catalog.ts'",
      "import { MAX_STORED_ANIMALS } from './schema-primitives.dto.ts'",
    ]),
    [],
  )
  assert.deepEqual(
    findings('apps/client/src/plugins/games/demo/pasture.helper.ts', [
      "import { PASTURE_LIMITS } from './pasture.catalog.ts'",
    ]),
    [],
  )
  assert.deepEqual(
    findings(schemaFile, [
      `/* @bypass ${rule} -- These legacy times describe old saves and never change. */`,
      "import { LEGACY_ANIMAL_TIMES } from './pasture.catalog.ts'",
    ]),
    [],
  )
})

test('verification-gate rejects uncovered Tier 1 plugins and accepts valid contract + matching proof', () => {
  const dir = makeTempGitRepo()
  try {
    mkdirSync(path.join(dir, 'apps/client/src/plugins/games/demo-game'), { recursive: true })
    writeFileSync(
      path.join(dir, 'apps/client/src/plugins/games/demo-game/plugin.ts'),
      'export const demo = 1\n',
      'utf8',
    )

    const missing = runVerificationGate({ repoRoot: dir, baseRef: 'main', requireProof: false })
    assert.ok(missing.violations.some((item) => item.rule === 'missing-verification-contract'))

    mkdirSync(path.join(dir, 'apps/client/e2e/verification'), { recursive: true })
    mkdirSync(path.join(dir, 'apps/client/e2e/ui'), { recursive: true })
    writeFileSync(
      path.join(dir, 'apps/client/e2e/ui/demo-game.spec.ts'),
      "import { expect, test } from '#e2e/support/fixtures.ts'\ntest('demo', async () => { const user = 'alice'; expect(user).toBe('alice'); expect(0).not.toBe(1) })\n",
      'utf8',
    )
    writeFileSync(
      path.join(dir, 'apps/client/e2e/verification/demo-game.verify.json'),
      JSON.stringify(sampleContract(), null, 2),
      'utf8',
    )

    const local = runVerificationGate({ repoRoot: dir, baseRef: 'main' })
    assert.equal(local.violations.length, 0)
    assert.deepEqual(local.affectedFeatures, ['demo-game'])

    const noProof = runVerificationGate({ repoRoot: dir, baseRef: 'main', requireProof: true })
    assert.ok(noProof.violations.some((item) => item.rule === 'missing-real-surface-proof'))

    const hash = getCurrentTreeHash(dir, 'main')
    mkdirSync(path.join(dir, '.state'), { recursive: true })
    writeFileSync(
      path.join(dir, PROOF_PATH_REL),
      JSON.stringify({
        schemaVersion: 1,
        features: {
          'demo-game': {
            featureId: 'demo-game',
            treeHash: hash,
            mode: 'local-emulator',
          },
        },
      }),
      'utf8',
    )

    const proofFile = path.join(dir, PROOF_PATH_REL)
    const proof = readFileSync(proofFile, 'utf8')
    writeFileSync(proofFile, proof.replace('local-emulator', 'ci-draft-pending'))
    const pending = runVerificationGate({ repoRoot: dir, baseRef: 'main', requireProof: true })
    assert.ok(pending.violations.some((item) => item.rule === 'missing-real-surface-proof'))
    writeFileSync(proofFile, proof)

    const passed = runVerificationGate({ repoRoot: dir, baseRef: 'main', requireProof: true })
    assert.equal(passed.violations.length, 0)
    assert.deepEqual(passed.affectedFeatures, ['demo-game'])

    writeFileSync(
      path.join(dir, 'apps/client/src/plugins/games/demo-game/plugin.ts'),
      'export const demo = 2\n',
      'utf8',
    )
    const stale = runVerificationGate({ repoRoot: dir, baseRef: 'main', requireProof: true })
    assert.ok(stale.violations.some((item) => item.rule === 'stale-real-surface-proof'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('validateContractFile rejects placeholder text and missing E2E spec', () => {
  const dir = makeTempGitRepo()
  try {
    mkdirSync(path.join(dir, 'apps/client/e2e/verification'), { recursive: true })
    const rel = 'apps/client/e2e/verification/demo-game.verify.json'
    writeFileSync(
      path.join(dir, rel),
      JSON.stringify(
        sampleContract({
          guardrails: {
            maxBounds: 'TBD later after merge',
            legacySaveBehavior: 'Legacy saves default safely without crashes.',
            otherPlayersView: 'Visitors see read-only score panel.',
            viewportCheck: 'Fits 1440x900 and 640x480 frames cleanly.',
          },
        }),
        null,
        2,
      ),
      'utf8',
    )
    const result = validateContractFile(dir, rel)
    const rules = new Set(result.violations.map((item) => item.rule))
    assert.ok(rules.has('verification-contract-placeholder'))
    assert.ok(rules.has('verification-contract-e2e-missing'))

    const unsafeRel = 'apps/client/e2e/verification/unsafe-game.verify.json'
    writeFileSync(
      path.join(dir, unsafeRel),
      JSON.stringify(
        sampleContract({
          featureId: 'unsafe-game',
          verification: {
            e2eSpec: 'apps/client/e2e/ui/x.spec.ts;echo hacked;.spec.ts',
            controlledFailureCase: 'Zero-coin purchase button is disabled safely.',
            snapshotAccounts: ['alice@example.com'],
            status: 'updated',
            changeNote: 'Check unsafe path rejection.',
          },
        }),
        null,
        2,
      ),
      'utf8',
    )
    const unsafeResult = validateContractFile(dir, unsafeRel)
    assert.ok(unsafeResult.violations.some((item) => item.rule === 'verification-contract-e2e'))

    mkdirSync(path.join(dir, 'apps/client/e2e/ui'), { recursive: true })
    writeFileSync(
      path.join(dir, 'apps/client/e2e/ui/happy-only.spec.ts'),
      "import { expect, test } from '#e2e/support/fixtures.ts'\ntest('happy', async () => { const u = 'alice'; expect(u).toBe('alice') })\n",
      'utf8',
    )
    const happyRel = 'apps/client/e2e/verification/happy-only.verify.json'
    writeFileSync(
      path.join(dir, happyRel),
      JSON.stringify(
        sampleContract({
          featureId: 'happy-only',
          verification: {
            e2eSpec: 'apps/client/e2e/ui/happy-only.spec.ts',
            controlledFailureCase: 'Zero-coin purchase button is disabled safely.',
            snapshotAccounts: ['alice@example.com'],
            status: 'updated',
            changeNote: 'Check missing negative assertion rejection.',
          },
        }),
        null,
        2,
      ),
      'utf8',
    )
    const happyResult = validateContractFile(dir, happyRel)
    assert.ok(
      happyResult.violations.some((item) => item.rule === 'verification-e2e-no-negative-assertion'),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('resolveDefaultBaseRef uses main even when a feature branches from unreleased dev', () => {
  const dir = makeTempGitRepo()
  try {
    const env = cleanGitEnv()
    execFileSync('git', ['checkout', '-b', 'dev'], { cwd: dir, env, stdio: 'ignore' })
    writeFileSync(path.join(dir, 'dev.txt'), 'dev\n', 'utf8')
    execFileSync('git', ['add', 'dev.txt'], { cwd: dir, env, stdio: 'ignore' })
    execFileSync('git', ['commit', '--no-gpg-sign', '-m', 'dev base'], {
      cwd: dir,
      env,
      stdio: 'ignore',
    })
    execFileSync('git', ['checkout', '-b', 'feat/x'], { cwd: dir, env, stdio: 'ignore' })
    writeFileSync(path.join(dir, 'feat.txt'), 'feat\n', 'utf8')
    execFileSync('git', ['add', 'feat.txt'], { cwd: dir, env, stdio: 'ignore' })
    execFileSync('git', ['commit', '--no-gpg-sign', '-m', 'feat'], {
      cwd: dir,
      env,
      stdio: 'ignore',
    })
    assert.equal(resolveDefaultBaseRef(dir), 'main')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
