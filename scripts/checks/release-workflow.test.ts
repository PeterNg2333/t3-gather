import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { cleanGitEnv } from './base-ref.mjs'

const workflow = readFileSync(
  new URL('../../.github/workflows/deploy.yml', import.meta.url),
  'utf8',
).replace(/\r\n/g, '\n')
const bash =
  process.platform === 'win32'
    ? path.resolve(
        execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(),
        '../../../bin/bash.exe',
      )
    : 'bash'

const stepScript = (...markers: string[]): string => {
  const section = markers.reduce<string | undefined>(
    (text, marker) => text?.split(marker).slice(1).join(marker),
    workflow,
  )
  const marker = markers.join(' > ')
  assert.ok(section, `Missing workflow step: ${marker}`)
  const lines = section.split('\n')
  const start = lines.indexOf('        run: |') + 1
  assert.ok(start > 0, `Missing shell script: ${marker}`)
  const script = lines.slice(start)
  const end = script.findIndex((line) => line.trim() && !line.startsWith('          '))
  return script
    .slice(0, end < 0 ? undefined : end)
    .map((line) => line.slice(10))
    .join('\n')
}

const runScript = (script: string, env: NodeJS.ProcessEnv, cwd: string) =>
  spawnSync(bash, ['--noprofile', '--norc', '-e', '-o', 'pipefail', '-c', script], {
    cwd,
    env: { ...cleanGitEnv(), ...env },
    encoding: 'utf8',
  })

const withPlan = (
  file: string,
  overrides: NodeJS.ProcessEnv,
  inspect: (flags: Record<string, string>) => void,
): void => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gather-release-plan-'))
  const git = (...args: string[]): string =>
    execFileSync('git', args, {
      cwd: dir,
      env: cleanGitEnv(),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  try {
    git('init', '-b', 'main')
    git('config', 'user.name', 'Test')
    git('config', 'user.email', 'test@example.com')
    mkdirSync(path.join(dir, 'scripts/checks'), { recursive: true })
    writeFileSync(
      path.join(dir, 'scripts/checks/verification-gate.mjs'),
      "console.log(process.env.TEST_FEATURE || '')\n",
    )
    git('add', '.')
    git('-c', 'core.hooksPath=', 'commit', '--no-gpg-sign', '-m', 'base')
    const before = git('rev-parse', 'HEAD')
    git('update-ref', 'refs/remotes/origin/main', before)
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    writeFileSync(path.join(dir, file), 'change\n')
    git('add', '.')
    git('-c', 'core.hooksPath=', 'commit', '--no-gpg-sign', '-m', 'change')
    const output = path.join(dir, 'outputs').replaceAll('\\', '/')
    const result = runScript(
      stepScript('      - id: flags'),
      {
        EVENT_NAME: 'pull_request',
        REF_NAME: 'refs/pull/1/merge',
        BASE_REF: 'main',
        BEFORE_SHA: before,
        HEAD_SHA: git('rev-parse', 'HEAD'),
        IS_SAME_REPO_PR: 'true',
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: `${output}-summary`,
        ...overrides,
      },
      dir,
    )
    assert.equal(result.status, 0, result.stderr)
    inspect(
      Object.fromEntries(
        readFileSync(output, 'utf8')
          .trim()
          .split('\n')
          .map((line) => line.split('=')),
      ),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('app PR automatically requires full verification before merge and cannot deploy production', () => {
  withPlan('apps/client/src/plugin.ts', {}, (flags) => {
    assert.equal(flags.run_checks, 'true')
    assert.equal(flags.run_emulator, 'true')
    assert.equal(flags.run_e2e, 'true')
    assert.equal(flags.run_deploy, 'false')
  })
})

test('an affected plugin requires seeded E2E and screenshots in addition to the app suite', () => {
  withPlan('apps/client/src/plugins/games/qq-farm/plugin.ts', { TEST_FEATURE: 'qq-farm' }, (flags) => {
    assert.equal(flags.affected_features, 'qq-farm')
    assert.equal(flags.run_feature_e2e, 'true')
    assert.equal(flags.run_e2e, 'true')
    assert.equal(flags.run_emulator, 'true')
  })
  assert.match(workflow, /pnpm verify:feature "\$slug"/)
  assert.match(workflow, /name: feature-verification-screenshots/)
})

test('optional main PR preview cannot run for forks', () => {
  for (const sameRepo of ['true', 'false']) {
    withPlan(
      'apps/client/src/plugin.ts',
      { LABEL_PREVIEW: 'true', IS_SAME_REPO_PR: sameRepo },
      (flags) => {
        assert.equal(flags.run_preview, sameRepo)
        assert.equal(flags.run_deploy, 'false')
      },
    )
  }
})

test('docs and local helper PRs preserve scoped checks', () => {
  withPlan('docs/guide.md', {}, (flags) => {
    assert.equal(flags.run_checks, 'false')
    assert.equal(flags.run_e2e, 'false')
  })
  withPlan('apps/t3-link/server.ts', {}, (flags) => {
    assert.equal(flags.run_checks, 'true')
    assert.equal(flags.run_emulator, 'false')
    assert.equal(flags.run_e2e, 'false')
  })
  withPlan('apps/gather-agent/src/cli.ts', {}, (flags) => {
    assert.equal(flags.run_checks, 'true')
    assert.equal(flags.run_emulator, 'false')
    assert.equal(flags.run_e2e, 'false')
  })
  withPlan('docs/guide.md', { LABEL_FULL: 'true' }, (flags) => {
    assert.equal(flags.run_checks, 'true')
    assert.equal(flags.run_emulator, 'true')
    assert.equal(flags.run_e2e, 'true')
  })
})

test('only an app release on main requests production deployment', () => {
  const mainPush = { EVENT_NAME: 'push', REF_NAME: 'refs/heads/main' }
  withPlan('apps/client/src/plugin.ts', mainPush, (flags) => assert.equal(flags.run_deploy, 'true'))
  withPlan('docs/guide.md', mainPush, (flags) => assert.equal(flags.run_deploy, 'false'))
  withPlan('apps/t3-link/server.ts', mainPush, (flags) => assert.equal(flags.run_deploy, 'false'))
  withPlan('apps/gather-agent/src/cli.ts', mainPush, (flags) =>
    assert.equal(flags.run_deploy, 'false'),
  )
  withPlan(
    'apps/client/src/plugin.ts',
    {
      EVENT_NAME: 'workflow_dispatch',
      REF_NAME: 'refs/heads/dev',
      DISPATCH_DEPLOY: 'true',
    },
    (flags) => assert.equal(flags.run_deploy, 'false'),
  )
})

test('staging config absence is explicit and production target reuse is rejected', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'gather-staging-check-'))
  try {
    const env = {
      GITHUB_OUTPUT: path.join(dir, 'outputs').replaceAll('\\', '/'),
      GITHUB_STEP_SUMMARY: path.join(dir, 'summary').replaceAll('\\', '/'),
      FIREBASE_PROJECT_ID: '',
      VITE_FIREBASE_API_KEY: '',
    }
    const script = stepScript('      - name: Check staging Firebase configuration')
    const missing = runScript(script, env, dir)
    assert.equal(missing.status, 0, missing.stderr)
    assert.match(missing.stdout, /::warning::/)
    assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /NOT CONFIGURED/)
    for (const target of [
      { FIREBASE_PROJECT_ID: 'prod-project', FIREBASE_DATABASE_URL: 'https://dev.example/' },
      { FIREBASE_PROJECT_ID: 'dev-project', FIREBASE_DATABASE_URL: 'https://prod.example/' },
      { FIREBASE_PROJECT_ID: 'dev-project', FIREBASE_DATABASE_URL: 'https://prod.example' },
    ]) {
      const result = runScript(
        script,
        {
          ...env,
          VITE_FIREBASE_API_KEY: 'fixture',
          PRODUCTION_FIREBASE_PROJECT_ID: 'prod-project',
          PRODUCTION_DATABASE_URL: 'https://prod.example/',
          ...target,
        },
        dir,
      )
      assert.notEqual(result.status, 0)
      assert.match(result.stdout, /::error::Staging must use a separate/)
    }
    const separate = runScript(
      script,
      {
        ...env,
        FIREBASE_PROJECT_ID: 'dev-project',
        VITE_FIREBASE_API_KEY: 'fixture',
        FIREBASE_DATABASE_URL: 'https://dev.example/',
        PRODUCTION_FIREBASE_PROJECT_ID: 'prod-project',
        PRODUCTION_DATABASE_URL: 'https://prod.example/',
      },
      dir,
    )
    assert.equal(separate.status, 0, separate.stderr)
    assert.match(readFileSync(env.GITHUB_OUTPUT, 'utf8'), /configured=true/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('baseline waits for successful production smoke and checks its released revision', () => {
  const baseline = workflow.split('  deploy_dev:\n')[1]?.split('\n  deploy:\n')[0]
  assert.ok(baseline)
  assert.match(baseline, /needs: \[plan, deploy\]/)
  assert.match(baseline, /needs\.deploy\.result == 'success'/)
  assert.match(baseline, /GITHUB_RELEASE_SHA: \$\{\{ github\.sha \}\}/)
  assert.match(baseline, /smoke:cloud/)
  const triggers = workflow.split('\npermissions:')[0]
  assert.doesNotMatch(triggers, /- dev/)
  assert.match(triggers, /branches: \[main\]/)
})

test('evidence planning and every producer use the same pinned runner family', () => {
  const runner = (job: string): string => {
    const block = workflow.split(`\n  ${job}:\n`)[1]?.split(/\n {2}[a-z_]+:\n/)[0]
    const label = block?.match(/^ {4}runs-on: (.+)$/m)?.[1]
    assert.ok(label, `Missing runner for ${job}`)
    return label
  }
  assert.equal(runner('plan'), 'ubuntu-24.04')
  for (const job of ['checks', 'emulator', 'e2e', 'feature_e2e']) {
    assert.equal(
      runner(job),
      runner('plan'),
      `${job} must record the toolchain used by the planner`,
    )
  }
})

for (const job of ['feature_e2e', 'e2e'])
  test(`${job} installs OS packages without the Microsoft apt source`, () => {
    const prepare = stepScript(`\n  ${job}:\n`, '      - name: Prepare Ubuntu apt sources')
    const runWith = (sources: Record<string, string>, policy: string) => {
      const dir = mkdtempSync(path.join(os.tmpdir(), 'gather-apt-sources-'))
      try {
        for (const [name, content] of Object.entries(sources))
          writeFileSync(path.join(dir, name), content)
        const stubs = [
          'sudo() {',
          '  if [ "$1" = find ]; then shift 2; find . "$@"; return; fi',
          '  [ "$*" = "apt-get update" ] && ! grep -rqF packages.microsoft.com .',
          '}',
          'apt-cache() { echo "$APT_POLICY"; }',
        ].join('\n')
        const result = runScript(`${stubs}\n${prepare}`, { APT_POLICY: policy }, dir)
        return { status: result.status, left: readdirSync(dir).sort() }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }
    const ubuntu = { 'ubuntu.sources': 'URIs: mirror+file:/etc/apt/apt-mirrors.txt\n' }
    const microsoft = 'https://packages.microsoft.com/ubuntu/24.04/prod noble main\n'
    const universe = 'release o=Ubuntu,a=noble,n=noble,l=Ubuntu,c=universe,b=amd64'

    for (const name of ['microsoft-prod.list', 'microsoft-prod.sources'])
      assert.deepEqual(runWith({ ...ubuntu, [name]: microsoft }, universe), {
        status: 0,
        left: ['ubuntu.sources'],
      })
    assert.deepEqual(runWith(ubuntu, universe), { status: 0, left: ['ubuntu.sources'] })
    assert.equal(runWith(ubuntu, 'release o=Docker,c=stable').status, 1)
  })
