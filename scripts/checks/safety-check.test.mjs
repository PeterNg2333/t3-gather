import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  checkForbiddenTrackedFiles,
  classifyChangedPath,
  parsePorcelainStatus,
  scanTextForHazards,
  validateAgentSkills,
  validateFileNaming,
  validateFileStructure,
} from './safety-check.mjs'

test('parsePorcelainStatus preserves leading status space on first line and handles renames', () => {
  const parsed = parsePorcelainStatus(
    [
      ' M .github/workflows/deploy.yml',
      '?? scripts/safety-check.mjs',
      'R  docs/old.md -> docs/new.md',
    ].join('\n'),
  )
  assert.deepEqual(parsed, [
    '.github/workflows/deploy.yml',
    'scripts/safety-check.mjs',
    'docs/new.md',
  ])
})

test('classifyChangedPath separates Tier 1, Tier 2, and Tier 3 paths', () => {
  assert.equal(
    classifyChangedPath('apps/client/src/plugins/skins/default/plugin.ts'),
    'safe-contributor',
  )
  assert.equal(
    classifyChangedPath('apps/client/src/plugins/games/qq-farm/model/crops.catalog.ts'),
    'safe-contributor',
  )
  assert.equal(classifyChangedPath('docs/game-systems.md'), 'safe-contributor')
  assert.equal(
    classifyChangedPath('apps/client/src/plugins/lobby/LobbyStage.tsx'),
    'shared-feature',
  )
  assert.equal(classifyChangedPath('apps/client/src/shared/helpers/index.ts'), 'shared-feature')
  assert.equal(classifyChangedPath('apps/firestore/firestore.rules.tmpl'), 'protected')
  assert.equal(classifyChangedPath('.github/workflows/deploy.yml'), 'protected')
  assert.equal(classifyChangedPath('apps/client/src/kernel/firebase/auth.adapter.ts'), 'protected')
  assert.equal(classifyChangedPath('apps/gather-agent/src/cli.ts'), 'protected')
  assert.equal(classifyChangedPath('apps/t3-link/server.ts'), 'protected')
  assert.equal(classifyChangedPath('scripts/checks/safety-check.mjs'), 'protected')
  assert.equal(classifyChangedPath('apps/client/e2e/budget/probe/firestore.probe.ts'), 'protected')
  assert.equal(classifyChangedPath('apps/client/playwright.budget.config.ts'), 'protected')
  assert.equal(classifyChangedPath('apps/client/e2e/ui/arena.spec.ts'), 'safe-contributor')
  assert.equal(classifyChangedPath('scripts/my-helper.mjs'), 'shared-feature')
  assert.equal(classifyChangedPath('.agents/skills/gather-pr-gate/SKILL.md'), 'protected')
  assert.equal(classifyChangedPath('.githooks/pre-push'), 'protected')
  assert.equal(classifyChangedPath('package.json'), 'protected')
  assert.equal(classifyChangedPath('AGENTS.md'), 'protected')
  assert.equal(classifyChangedPath('CLAUDE.md'), 'protected')
})

test('checkForbiddenTrackedFiles blocks local credentials and generated rules while allowing examples', () => {
  const violations = checkForbiddenTrackedFiles([
    'apps/client/.env.example',
    'apps/t3-link/.env.example',
    'apps/firestore/allowlist.example.json',
    'apps/client/.env.local',
    'apps/firestore/allowlist.local.json',
    'apps/firestore/.generated/firestore.rules',
    '.state/cloud/personal.json',
    '.docs/scratch-plan.md',
    '.scripts/one-off.mjs',
    'secrets/dev.pem',
  ])

  assert.equal(violations.length, 7)
  assert.deepEqual(
    violations.map((v) => v.file),
    [
      'apps/client/.env.local',
      'apps/firestore/allowlist.local.json',
      'apps/firestore/.generated/firestore.rules',
      '.state/cloud/personal.json',
      '.docs/scratch-plan.md',
      '.scripts/one-off.mjs',
      'secrets/dev.pem',
    ],
  )
})

test('scanTextForHazards catches XSS, eval, secrets, suppressions, and disabled tests', () => {
  const unsafeClient = scanTextForHazards(
    'apps/client/src/plugins/games/demo/View.tsx',
    [
      'const html = { __html: userInput }',
      'return <div dangerouslySetInnerHTML={html} />',
      'const fn = new Function("return 1")',
      '// @ts-ignore',
    ].join('\n'),
  )
  assert.deepEqual(
    unsafeClient.map((v) => v.rule),
    ['unsafe-dom-injection', 'unsafe-dynamic-code-eval', 'rule-suppression'],
  )

  const disabledTest = scanTextForHazards(
    'apps/client/tests/plugins/demo.test.ts',
    'test.skip("broken case", () => {})\ndescribe.only("narrow", () => {})',
  )
  assert.deepEqual(
    disabledTest.map((v) => v.rule),
    ['disabled-or-focused-test', 'disabled-or-focused-test'],
  )

  const syntheticGoogleKey = ['AIza', 'SyA', '0'.repeat(32)].join('')
  const secretLeak = scanTextForHazards(
    'apps/client/src/plugins/games/demo/config.ts',
    `export const key = "${syntheticGoogleKey}"`,
  )
  assert.deepEqual(
    secretLeak.map((v) => v.rule),
    ['hardcoded-google-api-key'],
  )
})

test('scanTextForHazards allows the single documented kernel AnyGamePlugin suppression', () => {
  const violations = scanTextForHazards(
    'apps/client/src/kernel/types.ts',
    '// eslint-disable-next-line @typescript-eslint/no-explicit-any\ntype AnyGamePlugin = GamePlugin<any>',
  )
  assert.equal(violations.length, 0)
})

test('validateFileStructure enforces checkignore.json directory and extension rules', () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 't3-gather-safety-'))
  try {
    mkdirSync(path.join(tempRoot, 'src/plugins/skins/demo/assets'), { recursive: true })
    mkdirSync(path.join(tempRoot, 'src/plugins/undeclared'), { recursive: true })
    writeFileSync(path.join(tempRoot, 'src/main.tsx'), 'export {}')
    writeFileSync(path.join(tempRoot, 'src/plugins/skins/demo/plugin.ts'), 'export {}')
    writeFileSync(path.join(tempRoot, 'src/plugins/skins/demo/assets/tile.svg'), '<svg/>')
    writeFileSync(path.join(tempRoot, 'src/plugins/skins/demo/assets/bad.js'), 'alert(1)')
    writeFileSync(path.join(tempRoot, 'src/plugins/stray.ts'), 'export {}')

    const policy = {
      fileStructure: {
        $root: 'src',
        '/': {
          'main.tsx': {},
          plugins: {
            '/': {
              skins: {
                '/': {
                  demo: {
                    $accepts: ['*.ts'],
                    '/': {
                      assets: {
                        $accepts: ['*.svg'],
                        '/': {},
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }

    const violations = validateFileStructure(tempRoot, policy)
    assert.deepEqual(violations.map((v) => `${v.rule}:${v.file}`).sort(), [
      'file-structure-disallowed-file:src/plugins/skins/demo/assets/bad.js',
      'file-structure-disallowed-file:src/plugins/stray.ts',
      'file-structure-undeclared-dir:src/plugins/undeclared',
    ])
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('validateAgentSkills catches missing SKILL.md, bad frontmatter, and broken relative links', () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), 't3-gather-skills-'))
  try {
    mkdirSync(path.join(tempRoot, '.agents/skills/good/references'), { recursive: true })
    mkdirSync(path.join(tempRoot, '.agents/skills/empty'), { recursive: true })
    mkdirSync(path.join(tempRoot, '.agents/skills/broken'), { recursive: true })

    writeFileSync(path.join(tempRoot, '.agents/skills/good/references/guide.md'), '# Guide')
    writeFileSync(
      path.join(tempRoot, '.agents/skills/good/SKILL.md'),
      '---\nname: good\ndescription: Valid skill\n---\nRead [guide](references/guide.md).\n',
    )
    writeFileSync(
      path.join(tempRoot, '.agents/skills/broken/SKILL.md'),
      '---\nname: broken\ndescription: Broken link\n---\nSee [missing](references/missing.md).\n',
    )

    const violations = validateAgentSkills(tempRoot)
    assert.deepEqual(violations.map((v) => `${v.rule}:${v.file}`).sort(), [
      'agent-skill-broken-link:.agents/skills/broken/SKILL.md',
      'agent-skill-missing-manifest:.agents/skills/empty/SKILL.md',
    ])
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('validateFileNaming enforces PascalCase components/scenes, kebab-case modules, and TS-first', () => {
  const violations = validateFileNaming([
    'apps/client/src/main.tsx',
    'apps/client/src/ui/index.tsx',
    'apps/client/src/ui/ToastStack.tsx',
    'apps/client/src/engine/scenes/LobbyScene.ts',
    'apps/client/src/plugins/chat/chat.helper.ts',
    'apps/client/src/plugins/chat/badPanel.tsx',
    'apps/client/src/plugins/chat/BadHelper.ts',
    'apps/client/src/plugins/chat/legacy.mjs',
  ])

  assert.deepEqual(
    violations.map((v) => `${v.rule}:${v.file}`),
    [
      'file-naming-pascal-tsx:apps/client/src/plugins/chat/badPanel.tsx',
      'file-naming-kebab-case:apps/client/src/plugins/chat/BadHelper.ts',
      'ts-first-client-src:apps/client/src/plugins/chat/legacy.mjs',
    ],
  )
})
