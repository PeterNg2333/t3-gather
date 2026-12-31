import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parseAllowFlags } from '../src/host-setup.ts'
import {
  buildConfigToml,
  buildLauncherContent,
  buildProviderEntry,
  isPathInsideFolder,
  isProjectLockedSupervised,
  parseInstallation,
  registerAcpPeerProvider,
  registerT3ProvidersAndProjectMode,
  resolveCodexAuthSource,
} from '../src/sandbox.helper.ts'
import {
  discoverSafeFiles,
  loadContext,
  parseScope,
  scaffoldFolder,
  setScopeMode,
} from '../src/scope.helper.ts'
import type { SandboxInstallation } from '../src/types.ts'

test('parseScope supports read-only, supervised, and legacy readOnly/allowShell format', () => {
  const legacy = parseScope({
    version: 1,
    readOnly: true,
    allowShell: false,
    skills: ['skills/faq.md'],
    files: ['files/info.md'],
    maxInputChars: 1800,
    maxHistoryChars: 4000,
    maxOutputTokens: 256,
    maxTurns: 20,
  })
  assert.equal(legacy.mode, 'read-only')

  const supervised = parseScope({
    version: 1,
    mode: 'supervised',
    skills: [],
    files: [],
    maxInputChars: 1800,
    maxHistoryChars: 6000,
    maxOutputTokens: 512,
    maxTurns: 30,
  })
  assert.equal(supervised.mode, 'supervised')

  assert.throws(
    () =>
      parseScope({
        version: 1,
        mode: 'supervised',
        readOnly: true,
        skills: [],
        files: [],
        maxInputChars: 1800,
        maxHistoryChars: 6000,
        maxOutputTokens: 512,
        maxTurns: 30,
      }),
    /conflicts/,
  )
  assert.throws(
    () =>
      parseScope({
        version: 1,
        readOnly: false,
        allowShell: true,
        skills: [],
        files: [],
        maxInputChars: 1800,
        maxHistoryChars: 6000,
        maxOutputTokens: 512,
        maxTurns: 30,
      }),
    /must declare mode/,
  )
})

test('loadContext rejects traversal, secret files, and symlinks outside shared folder', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gather-agent-scope-'))
  const shared = join(root, 'shared')
  const secret = join(root, 'secret.txt')
  try {
    await writeFile(secret, 'TOP_SECRET')
    await scaffoldFolder(shared, 'read-only')
    await mkdir(join(shared, 'files'), { recursive: true })
    await writeFile(join(shared, 'files', 'guide.md'), 'Hello guide')

    await writeFile(
      join(shared, 'scope.json'),
      JSON.stringify({
        version: 1,
        mode: 'read-only',
        skills: [],
        files: ['files/guide.md'],
        maxInputChars: 1800,
        maxHistoryChars: 6000,
        maxOutputTokens: 512,
        maxTurns: 30,
      }),
    )
    const ok = await loadContext(shared)
    assert.equal(ok.scope.mode, 'read-only')
    assert.match(ok.systemPrompt, /Hello guide/)

    for (const badPath of ['../secret.txt', '.env.local', 'files/.ssh/id_rsa', 'certs/prod.pem']) {
      await writeFile(
        join(shared, 'scope.json'),
        JSON.stringify({
          version: 1,
          mode: 'read-only',
          skills: [],
          files: [badPath],
          maxInputChars: 1800,
          maxHistoryChars: 6000,
          maxOutputTokens: 512,
          maxTurns: 30,
        }),
      )
      await assert.rejects(loadContext(shared), /Invalid shared file path/)
    }

    let symlinkCreated = false
    try {
      await symlink(secret, join(shared, 'files', 'link.md'))
      symlinkCreated = true
    } catch {
      symlinkCreated = false
    }
    if (symlinkCreated) {
      await writeFile(
        join(shared, 'scope.json'),
        JSON.stringify({
          version: 1,
          mode: 'read-only',
          skills: [],
          files: ['files/link.md'],
          maxInputChars: 1800,
          maxHistoryChars: 6000,
          maxOutputTokens: 512,
          maxTurns: 30,
        }),
      )
      await assert.rejects(loadContext(shared), /direct paths/)
    }
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('buildConfigToml locks OS filesystem and network for read-only and supervised modes', () => {
  const roWin = buildConfigToml({
    folder: 'C:\\shared\\team',
    skills: ['skills/faq.md'],
    files: ['files/a.md'],
    mode: 'read-only',
    platform: 'win32',
  })
  assert.match(roWin, /approval_policy = "never"/)
  assert.match(roWin, /sandbox = "mxc"/)
  assert.match(roWin, /shell_tool = false/)
  assert.match(roWin, /":root" = "deny"/)
  assert.match(roWin, /":tmpdir" = "deny"/)
  assert.match(roWin, /enabled = false/)
  assert.match(roWin, /"C:\/shared\/team\/files\/a\.md" = "read"/)

  const supMac = buildConfigToml({
    folder: '/Users/simpo/shared',
    skills: [],
    files: [],
    mode: 'supervised',
    platform: 'darwin',
  })
  assert.doesNotMatch(supMac, /\[windows\]/)
  assert.match(supMac, /approval_policy = "on-request"/)
  assert.match(supMac, /shell_tool = true/)
  assert.match(supMac, /":root" = "deny"/)
  assert.match(supMac, /"\/Users\/simpo\/shared" = "write"/)
  assert.match(supMac, /"\/Users\/simpo\/shared\/prompt\.md" = "read"/)
  assert.match(supMac, /"\/Users\/simpo\/shared\/scope\.json" = "read"/)
  assert.match(supMac, /enabled = false/)

  assert.match(
    buildLauncherContent('darwin', '/usr/local/bin/node', '/opt/guard.ts', '/tmp/inst.json'),
    /^#!\/bin\/sh\nexec '\/usr\/local\/bin\/node'/,
  )
})

test('isPathInsideFolder blocks prefix-sibling tricks and outside paths', () => {
  assert.equal(isPathInsideFolder('/Users/simpo/shared', '/Users/simpo/shared', 'darwin'), true)
  assert.equal(
    isPathInsideFolder('/Users/simpo/shared', '/Users/simpo/shared/sub/file.ts', 'darwin'),
    true,
  )
  assert.equal(
    isPathInsideFolder('/Users/simpo/shared', '/Users/simpo/shared-evil/file.ts', 'darwin'),
    false,
  )
  assert.equal(
    isPathInsideFolder('/Users/simpo/shared', '/Users/simpo/shared/../.ssh/id_rsa', 'darwin'),
    false,
  )
  assert.equal(
    isPathInsideFolder('C:\\Users\\peter\\shared', 'c:\\users\\peter\\shared\\a.txt', 'win32'),
    true,
  )
  assert.equal(
    isPathInsideFolder('C:\\Users\\peter\\shared', 'C:\\Users\\peter\\shared2\\a.txt', 'win32'),
    false,
  )
})

test('registerT3ProvidersAndProjectMode registers providers and locks project to approval-required', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gather-agent-reg-'))
  const settingsPath = join(dir, 'settings.json')
  try {
    await writeFile(
      settingsPath,
      JSON.stringify({
        defaultRuntimeMode: 'full-access',
        providerInstances: { existing: { driver: 'codex', enabled: true } },
        projectSettingsOverrides: {
          'proj-other': { defaultRuntimeMode: 'full-access' },
        },
      }),
    )
    const install: SandboxInstallation = {
      version: 2,
      platform: 'win32',
      mode: 'supervised',
      providerId: 'gather-agent-supervised',
      folder: 'C:\\shared',
      home: join(dir, 'home'),
      codex: 'codex.exe',
      launcher: join(dir, 'gather-agent-supervised-abcdef123456.cmd'),
      t3SettingsPath: settingsPath,
      projectId: 'proj-shared-1',
      contextHash: 'a'.repeat(64),
      integrity: {},
    }
    await registerT3ProvidersAndProjectMode({
      t3SettingsPath: settingsPath,
      stateDirectory: dir,
      entries: [
        {
          install,
          previousLauncher: undefined,
          provider: buildProviderEntry(install, 'gpt-6-luna'),
        },
      ],
      projectId: 'proj-shared-1',
    })
    const updated: unknown = JSON.parse(await readFile(settingsPath, 'utf8'))
    assert.equal(isProjectLockedSupervised(updated, 'proj-shared-1'), true)
    assert.equal(isProjectLockedSupervised(updated, 'proj-other'), false)
    assert.equal(parseInstallation(install, 'win32').mode, 'supervised')
    assert.throws(() => parseInstallation(install, 'darwin'), /Invalid Gather Agent/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('discoverSafeFiles skips secrets and hidden directories while setScopeMode updates mode', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gather-agent-discover-'))
  try {
    await mkdir(join(dir, 'skills'), { recursive: true })
    await mkdir(join(dir, 'docs'), { recursive: true })
    await mkdir(join(dir, '.git'), { recursive: true })
    await writeFile(join(dir, 'skills', 'faq.md'), '# FAQ\nAnswer')
    await writeFile(join(dir, 'docs', 'notes.md'), '# Notes\nTeam notes')
    await writeFile(join(dir, '.env.local'), 'SECRET=1')
    await writeFile(join(dir, '.git', 'config'), 'git')
    await writeFile(join(dir, 'prod.pem'), 'key')

    const discovered = await discoverSafeFiles(dir)
    assert.deepEqual(discovered.skills, ['skills/faq.md'])
    assert.deepEqual(discovered.files, ['docs/notes.md'])

    await scaffoldFolder(dir, 'read-only')
    const ro = await loadContext(dir)
    assert.equal(ro.scope.mode, 'read-only')
    assert.deepEqual(ro.scope.files, ['docs/notes.md'])

    await setScopeMode(dir, 'supervised')
    const sup = await loadContext(dir)
    assert.equal(sup.scope.mode, 'supervised')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('registerAcpPeerProvider and resolveCodexAuthSource integrate with T3 settings cleanly', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gather-agent-acp-reg-'))
  const settingsPath = join(dir, 'settings.json')
  const codexHome = join(dir, 't3-codex-home')
  try {
    await mkdir(codexHome, { recursive: true })
    await writeFile(join(codexHome, 'auth.json'), '{"token":"demo"}')
    await writeFile(
      settingsPath,
      JSON.stringify({
        providerInstances: {
          codex: { driver: 'codex', enabled: true, config: { homePath: codexHome } },
        },
      }),
    )

    const reg = await registerAcpPeerProvider({
      peer: 'Simpo Mac',
      cliPath: '/Users/peter/.agents/skills/gather-agent/cli.ts',
      nodePath: '/usr/local/bin/node',
      t3SettingsPath: settingsPath,
    })
    assert.equal(reg.registered, true)
    assert.equal(reg.providerId, 'gather-peer-simpo-mac')

    const saved = JSON.parse(await readFile(settingsPath, 'utf8')) as {
      providerInstances: Record<
        string,
        { driver: string; config: { source: string; commandArgs: string[] } }
      >
    }
    assert.equal(saved.providerInstances['gather-peer-simpo-mac']?.driver, 'acpRegistry')
    assert.equal(saved.providerInstances['gather-peer-simpo-mac']?.config.source, 'local')
    assert.deepEqual(saved.providerInstances['gather-peer-simpo-mac']?.config.commandArgs, [
      '/Users/peter/.agents/skills/gather-agent/cli.ts',
      'acp',
      '--peer',
      'Simpo Mac',
    ])

    const previousCodexHome = process.env.CODEX_HOME
    process.env.CODEX_HOME = join(dir, 'missing-codex')
    try {
      const foundAuth = await resolveCodexAuthSource(settingsPath)
      assert.ok(foundAuth.endsWith('auth.json'))
    } finally {
      if (previousCodexHome === undefined) delete process.env.CODEX_HOME
      else process.env.CODEX_HOME = previousCodexHome
    }

    assert.deepEqual(parseAllowFlags(['--allow', 'uid1:Simpo', '--allow', 'uid2']), [
      { uid: 'uid1', label: 'Simpo' },
      { uid: 'uid2' },
    ])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
