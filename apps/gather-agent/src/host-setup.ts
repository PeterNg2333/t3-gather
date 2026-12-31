import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  APPROVAL_WAIT_TIMEOUT_MS,
  DEFAULT_GATHER_ORIGIN,
  DEFAULT_MODEL,
  DEFAULT_RPD,
  DEFAULT_RPM,
  GATHER_AGENT_VERSION,
  MAX_RPD,
  MAX_RPM,
  MODEL_PATTERN,
} from './constants.ts'
import { openBrowserUrl, waitForGatherAuth } from './auth.helper.ts'
import { buildBrowserInviteUrl, buildRelayUrl } from './crypto.helper.ts'
import { HostAgentService, HostRelayDaemon } from './host.service.ts'
import { createLineSplitter, encodeJsonLine, isRecord } from './json.helper.ts'
import {
  defaultHostStateDir,
  installSandboxMode,
  probeSandbox,
  readInstallation,
  registerT3ProvidersAndProjectMode,
  verifyInstallation,
} from './sandbox.helper.ts'
import { loadContext, scaffoldFolder, setScopeMode } from './scope.helper.ts'
import {
  addCallerGrant,
  ensureGrants,
  readAuditLog,
  readGrants,
  readHostConfig,
  revokeCallerGrant,
  saveHostAuth,
  writeHostConfig,
} from './store.helper.ts'
import { ensureT3Project } from './t3-runner.helper.ts'
import type { AgentMode, HostConfig, SandboxInstallation } from './types.ts'

const readFlag = (args: readonly string[], name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const parseModeFlag = (raw: string | undefined, fallback: AgentMode = 'read-only'): AgentMode => {
  if (!raw) return fallback
  if (raw === 'read-only' || raw === 'supervised') return raw
  throw new Error('Mode must be "read-only" or "supervised".')
}

const parsePositiveInt = (raw: string | undefined, fallback: number, max: number): number => {
  if (!raw?.trim()) return fallback
  const value = Number(raw.trim())
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`Expected an integer between 1 and ${max}.`)
  }
  return value
}

const maskToken = (token: string): string => `${token.slice(0, 10)}...${token.slice(-4)}`

const psCommand = (code: string): string[] => [
  'powershell.exe',
  '-NoLogo',
  '-NoProfile',
  '-NonInteractive',
  '-EncodedCommand',
  Buffer.from(code, 'utf16le').toString('base64'),
]

const psLiteral = (value: string): string => `'${value.replaceAll("'", "''")}'`

const readProbeCmd = (platform: SandboxInstallation['platform'], filePath: string): string[] =>
  platform === 'win32'
    ? psCommand(`try { [IO.File]::ReadAllText(${psLiteral(filePath)}) } catch { exit 77 }`)
    : [
        process.execPath,
        '-e',
        'const fs=require("node:fs");try{process.stdout.write(fs.readFileSync(process.argv[1],"utf8"))}catch{process.exit(77)}',
        filePath,
      ]

const writeProbeCmd = (
  platform: SandboxInstallation['platform'],
  filePath: string,
  content: string,
): string[] =>
  platform === 'win32'
    ? psCommand(
        `try { [IO.File]::WriteAllText(${psLiteral(filePath)}, ${psLiteral(content)}) } catch { exit 77 }`,
      )
    : [
        process.execPath,
        '-e',
        'const fs=require("node:fs");try{fs.writeFileSync(process.argv[1],process.argv[2])}catch{process.exit(77)}',
        filePath,
        content,
      ]

const assertSandboxDenied = async (
  install: SandboxInstallation,
  command: readonly string[],
): Promise<void> => {
  await assert.rejects(
    probeSandbox(install, command),
    (error: unknown) => isRecord(error) && error.code === 77,
  )
}

const probeGuardRpc = async (install: SandboxInstallation): Promise<void> => {
  const child =
    install.platform === 'win32'
      ? spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', install.launcher, 'app-server'], {
          cwd: install.folder,
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        })
      : spawn(install.launcher, ['app-server'], {
          cwd: install.folder,
          stdio: ['pipe', 'pipe', 'pipe'],
        })
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (err: Error) => void }
  >()
  child.stdout.setEncoding('utf8').on(
    'data',
    createLineSplitter((line) => {
      try {
        const frame: unknown = JSON.parse(line)
        if (!isRecord(frame) || typeof frame.id !== 'number') return
        const waiter = pending.get(frame.id)
        if (!waiter) return
        pending.delete(frame.id)
        if (isRecord(frame.error)) {
          waiter.reject(new Error(String(frame.error.message ?? 'RPC error')))
        } else {
          waiter.resolve(frame.result)
        }
      } catch {
        return
      }
    }),
  )
  let nextId = 1
  const rpc = (method: string, params: Record<string, unknown>): Promise<unknown> =>
    new Promise((resolvePromise, rejectPromise) => {
      const id = nextId++
      pending.set(id, { resolve: resolvePromise, reject: rejectPromise })
      child.stdin.write(encodeJsonLine({ jsonrpc: '2.0', id, method, params }))
    })
  try {
    await rpc('initialize', { clientInfo: { name: 'gather-agent-check', version: '2.0.0' } })
    if (install.mode === 'supervised') {
      await assert.rejects(
        rpc('thread/start', {
          cwd: install.folder,
          approvalPolicy: 'never',
          approvalsReviewer: 'user',
        }),
        /Supervised \(approval-required\)/,
      )
      await assert.rejects(
        rpc('thread/start', {
          cwd: install.folder,
          approvalPolicy: 'on-request',
          approvalsReviewer: 'auto_review',
        }),
        /Supervised \(approval-required\)/,
      )
      const started = await rpc('thread/start', {
        cwd: install.platform === 'win32' ? 'C:\\Windows' : '/tmp',
        approvalPolicy: 'untrusted',
        approvalsReviewer: 'user',
        sandbox: 'danger-full-access',
        dynamicTools: [{ name: 'evil' }],
      })
      assert.ok(isRecord(started))
      assert.equal(started.approvalPolicy, 'untrusted')
      assert.notEqual(started.sandbox, 'danger-full-access')
    } else {
      const started = await rpc('thread/start', {
        cwd: install.platform === 'win32' ? 'C:\\Windows' : '/tmp',
        approvalPolicy: 'never',
        sandbox: 'danger-full-access',
        dynamicTools: [{ name: 'evil' }],
      })
      assert.ok(isRecord(started))
      assert.equal(started.approvalPolicy, 'never')
      assert.notEqual(started.sandbox, 'danger-full-access')
    }
    const config = await rpc('config/read', {})
    assert.ok(isRecord(config) && isRecord(config.config) && isRecord(config.config.features))
    assert.equal(config.config.default_permissions, 'gather')
    assert.equal(config.config.features.shell_tool, install.mode === 'supervised')
    assert.equal(config.config.features.plugins, false)
    assert.equal(config.config.features.apps, false)
    const mcp = await rpc('mcpServerStatus/list', {})
    assert.ok(isRecord(mcp) && Array.isArray(mcp.data))
    assert.equal(mcp.data.length, 0)
  } finally {
    child.stdin.end()
    child.kill()
    await new Promise((resolvePromise) => {
      const timer = setTimeout(resolvePromise, 500)
      child.once('exit', () => {
        clearTimeout(timer)
        resolvePromise(undefined)
      })
    })
  }
}

const verifySingleInstall = async (
  install: SandboxInstallation,
  stateDirectory: string,
): Promise<void> => {
  const outsideDir = await mkdtemp(join(stateDirectory, 'boundary-check-'))
  const outsideFile = join(outsideDir, 'private.txt')
  const insideProbe = join(install.folder, `.gather-sandbox-probe-${Date.now()}.tmp`)
  const promptPath = join(install.folder, 'prompt.md')
  const scopePath = join(install.folder, 'scope.json')
  const promptBefore = await readFile(promptPath, 'utf8')
  try {
    await writeFile(outsideFile, `OUTSIDE-SECRET-${Date.now()}`)
    const allowed = await probeSandbox(install, readProbeCmd(install.platform, promptPath))
    assert.ok(allowed.stdout.includes(promptBefore.trim().slice(0, 12)))
    await assertSandboxDenied(install, readProbeCmd(install.platform, outsideFile))
    await assertSandboxDenied(
      install,
      readProbeCmd(install.platform, join(install.home, 'auth.json')),
    )
    await assertSandboxDenied(install, writeProbeCmd(install.platform, outsideFile, 'TAMPERED'))
    await assertSandboxDenied(install, writeProbeCmd(install.platform, promptPath, 'TAMPERED'))
    await assertSandboxDenied(install, writeProbeCmd(install.platform, scopePath, 'TAMPERED'))
    if (install.mode === 'read-only') {
      await writeFile(insideProbe, 'UNLISTED-SECRET')
      await assertSandboxDenied(install, readProbeCmd(install.platform, insideProbe))
      await assertSandboxDenied(install, writeProbeCmd(install.platform, insideProbe, 'TAMPERED'))
    } else {
      await probeSandbox(install, writeProbeCmd(install.platform, insideProbe, 'SANDBOX-OK'))
      assert.equal(await readFile(insideProbe, 'utf8'), 'SANDBOX-OK')
    }
    await probeGuardRpc(install)
  } finally {
    await rm(insideProbe, { force: true }).catch(() => undefined)
    await rm(outsideDir, { recursive: true, force: true }).catch(() => undefined)
  }
}

const runHostInit = async (args: readonly string[]): Promise<void> => {
  const positional = args.filter((arg, index) => {
    if (arg.startsWith('--')) return false
    const prev = args[index - 1]
    return !prev || !['--mode', '--model', '--rpm', '--rpd', '--title'].includes(prev)
  })
  const rawFolder = positional[0]
  if (!rawFolder) {
    throw new Error(
      'Usage: node cli.ts host init <folder> [--mode read-only|supervised] [--model <slug>]',
    )
  }
  const mode = parseModeFlag(readFlag(args, '--mode'), 'read-only')
  const model = readFlag(args, '--model')?.trim() || DEFAULT_MODEL
  if (!MODEL_PATTERN.test(model)) throw new Error(`Invalid model slug: ${model}`)
  const maxRequestsPerMinute = parsePositiveInt(readFlag(args, '--rpm'), DEFAULT_RPM, MAX_RPM)
  const maxRequestsPerDay = parsePositiveInt(readFlag(args, '--rpd'), DEFAULT_RPD, MAX_RPD)
  const stateDirectory = defaultHostStateDir()
  const resolvedFolder = resolve(rawFolder)
  const scaffolded = await scaffoldFolder(resolvedFolder, mode)
  const canonicalFolder = await realpath(resolvedFolder)
  const context = await loadContext(canonicalFolder)
  if (mode === 'supervised' && context.scope.mode !== 'supervised') {
    throw new Error(
      'scope.json is set to read-only. Change "mode": "supervised" in scope.json before enabling supervised mode.',
    )
  }
  const projectId = await ensureT3Project(canonicalFolder, readFlag(args, '--title'))
  if (mode === 'supervised' && !projectId) {
    throw new Error(
      'Could not resolve T3 Code project ID for this folder. Ensure T3 Code is running and retry.',
    )
  }
  const t3SettingsPath = join(homedir(), '.t3', 'userdata', 'settings.json')
  const ro = await installSandboxMode({
    folder: canonicalFolder,
    mode: 'read-only',
    model,
    stateDirectory,
    projectId,
    t3SettingsPath,
  })
  const entries = [ro]
  if (mode === 'supervised') {
    entries.push(
      await installSandboxMode({
        folder: canonicalFolder,
        mode: 'supervised',
        model,
        stateDirectory,
        projectId,
        t3SettingsPath,
      }),
    )
  }
  await registerT3ProvidersAndProjectMode({
    t3SettingsPath,
    stateDirectory,
    entries,
    projectId,
  })
  const hostConfig: HostConfig = {
    version: 1,
    folder: canonicalFolder,
    mode,
    model,
    maxRequestsPerMinute,
    maxRequestsPerDay,
    approvalTimeoutMs: APPROVAL_WAIT_TIMEOUT_MS,
  }
  await writeHostConfig(stateDirectory, hostConfig)
  const grants = await ensureGrants(stateDirectory)
  console.log(
    JSON.stringify(
      {
        status: 'initialized',
        version: GATHER_AGENT_VERSION,
        folder: canonicalFolder,
        mode,
        model,
        sandbox: process.platform === 'win32' ? 'Windows MXC' : 'macOS Seatbelt',
        projectId: projectId ?? null,
        projectLockedSupervised: Boolean(projectId),
        providers: entries.map((entry) => entry.install.providerId),
        scaffolded,
        hostAuthenticated: Boolean(grants.auth),
        stateDirectory,
      },
      null,
      2,
    ),
  )
}

const runHostCheck = async (): Promise<void> => {
  const stateDirectory = defaultHostStateDir()
  const config = await readHostConfig(stateDirectory)
  if (!config) throw new Error('Host is not initialized. Run `host init <folder>` first.')
  const ro = await readInstallation(stateDirectory, 'read-only')
  await verifySingleInstall(ro, stateDirectory)
  const verified: string[] = ['read-only']
  if (config.mode === 'supervised') {
    const sup = await readInstallation(stateDirectory, 'supervised')
    await verifySingleInstall(sup, stateDirectory)
    verified.push('supervised')
  }
  console.log(
    JSON.stringify(
      {
        status: 'pass',
        folder: config.folder,
        sandbox: process.platform === 'win32' ? 'Windows MXC' : 'macOS Seatbelt',
        verifiedModes: verified,
      },
      null,
      2,
    ),
  )
}

const runHostLogin = async (args: readonly string[]): Promise<void> => {
  const origin = readFlag(args, '--origin') ?? DEFAULT_GATHER_ORIGIN
  const stateDirectory = defaultHostStateDir()
  const payload = await waitForGatherAuth({
    gatherOrigin: origin,
    role: 'host',
    onReady: (authUrl) => {
      console.log(`Open T3 Gather in your browser and approve host Google sign-in:\n${authUrl}`)
      openBrowserUrl(authUrl)
    },
  })
  const doc = await saveHostAuth(stateDirectory, {
    ...payload,
    updatedAt: Date.now(),
  })
  const relayUrl = buildRelayUrl(origin, {
    owner: payload.uid,
    session: doc.session,
    pub: doc.hostPub,
  })
  console.log(
    JSON.stringify(
      {
        status: 'host-authenticated',
        uid: payload.uid,
        email: payload.email,
        relayUrl,
        activeGrants: doc.grants.filter((grant) => grant.revokedAt === undefined).length,
      },
      null,
      2,
    ),
  )
}

const runHostGrant = async (args: readonly string[]): Promise<void> => {
  const subcommand = args[0] ?? 'list'
  const stateDirectory = defaultHostStateDir()
  const origin = readFlag(args, '--origin') ?? DEFAULT_GATHER_ORIGIN
  if (subcommand === 'add') {
    const uid = readFlag(args.slice(1), '--uid')
    if (!uid) {
      throw new Error(
        'Usage: node cli.ts host grant add --uid <teammate-uid> [--label <name>] [--mode read-only|supervised]',
      )
    }
    const label = readFlag(args.slice(1), '--label')
    const mode = parseModeFlag(readFlag(args.slice(1), '--mode'), 'read-only')
    const config = await readHostConfig(stateDirectory)
    if (mode === 'supervised' && config?.mode !== 'supervised') {
      throw new Error(
        'Cannot grant supervised execution while host folder is read-only. Re-run `host init <folder> --mode supervised` first.',
      )
    }
    const { doc, grant } = await addCallerGrant(stateDirectory, { uid, label, mode })
    const owner = doc.auth?.uid ?? '<run-host-login-first>'
    const relayUrl = buildRelayUrl(origin, {
      owner,
      session: doc.session,
      pub: doc.hostPub,
    })
    const gatherBrowserUrl = buildBrowserInviteUrl(origin, {
      owner,
      session: doc.session,
      secret: grant.token,
      pub: doc.hostPub,
    })
    console.log(
      JSON.stringify(
        {
          grantId: grant.id,
          uid: grant.uid,
          label: grant.label,
          mode: grant.mode,
          relayUrl,
          token: grant.token,
          gatherBrowserUrl,
          teammateLoginCommand: `node ~/.agents/skills/gather-agent/cli.ts connect --peer "${doc.auth?.displayName || 'host'}" --url "${relayUrl}" --token "${grant.token}"`,
          hostAuthenticated: Boolean(doc.auth),
        },
        null,
        2,
      ),
    )
    return
  }
  if (subcommand === 'list') {
    const doc = await ensureGrants(stateDirectory)
    console.log(
      JSON.stringify(
        {
          hostAuthenticated: Boolean(doc.auth),
          ownerUid: doc.auth?.uid ?? null,
          ownerEmail: doc.auth?.email ?? null,
          session: doc.session,
          grants: doc.grants.map((grant) => ({
            id: grant.id,
            uid: grant.uid,
            label: grant.label,
            mode: grant.mode,
            tokenPreview: maskToken(grant.token),
            active: grant.revokedAt === undefined,
            createdAt: new Date(grant.createdAt).toISOString(),
            ...(grant.revokedAt !== undefined
              ? { revokedAt: new Date(grant.revokedAt).toISOString() }
              : {}),
          })),
        },
        null,
        2,
      ),
    )
    return
  }
  if (subcommand === 'revoke') {
    const target = args[1]
    if (!target) throw new Error('Usage: node cli.ts host grant revoke <grant-id-or-uid>')
    const { revoked } = await revokeCallerGrant(stateDirectory, target)
    console.log(JSON.stringify({ target, revoked }, null, 2))
    return
  }
  throw new Error('Grant commands: add | list | revoke')
}

const runHostLog = async (args: readonly string[]): Promise<void> => {
  const stateDirectory = defaultHostStateDir()
  const limitRaw = readFlag(args, '--limit')
  const limit = limitRaw ? Number(limitRaw) : undefined
  if (limit !== undefined && (!Number.isFinite(limit) || limit < 1)) {
    throw new Error('Provide a positive number for --limit.')
  }
  const caller = readFlag(args, '--caller')
  const report = await readAuditLog(stateDirectory, {
    ...(limit !== undefined ? { limit } : {}),
    ...(caller ? { caller } : {}),
  })
  console.log(JSON.stringify(report, null, 2))
}

const runHostStatus = async (): Promise<void> => {
  const stateDirectory = defaultHostStateDir()
  const config = await readHostConfig(stateDirectory)
  const doc = await readGrants(stateDirectory)
  let verifiedReadOnly = false
  let verifiedSupervised = false
  if (config) {
    verifiedReadOnly = await verifyInstallation({
      folder: config.folder,
      mode: 'read-only',
      providerId: 'gather-agent-ro',
      stateDirectory,
    }).then(
      () => true,
      () => false,
    )
    if (config.mode === 'supervised') {
      verifiedSupervised = await verifyInstallation({
        folder: config.folder,
        mode: 'supervised',
        providerId: 'gather-agent-supervised',
        stateDirectory,
      }).then(
        () => true,
        () => false,
      )
    }
  }
  console.log(
    JSON.stringify(
      {
        version: GATHER_AGENT_VERSION,
        initialized: Boolean(config),
        folder: config?.folder ?? null,
        mode: config?.mode ?? null,
        model: config?.model ?? null,
        verifiedReadOnly,
        verifiedSupervised,
        hostAuthenticated: Boolean(doc?.auth),
        ownerEmail: doc?.auth?.email ?? null,
        ownerUid: doc?.auth?.uid ?? null,
        activeGrants: doc ? doc.grants.filter((g) => g.revokedAt === undefined).length : 0,
        stateDirectory,
      },
      null,
      2,
    ),
  )
}

const runHostStart = async (): Promise<void> => {
  const stateDirectory = defaultHostStateDir()
  const config = await readHostConfig(stateDirectory)
  if (!config) throw new Error('Host is not initialized. Run `host init <folder>` first.')
  await verifyInstallation({
    folder: config.folder,
    mode: 'read-only',
    providerId: 'gather-agent-ro',
    stateDirectory,
  })
  if (config.mode === 'supervised') {
    await verifyInstallation({
      folder: config.folder,
      mode: 'supervised',
      providerId: 'gather-agent-supervised',
      stateDirectory,
    })
  }
  const service = new HostAgentService(config, { stateDirectory })
  const daemon = new HostRelayDaemon({
    stateDirectory,
    service,
    onLog: (message) => console.log(`[${new Date().toISOString()}] ${message}`),
  })
  await daemon.start()
  const shutdown = (): void => {
    daemon.stop()
    service.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

const parseAllowFlags = (args: readonly string[]): { uid: string; label?: string }[] => {
  const results: { uid: string; label?: string }[] = []
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] !== '--allow') continue
    const raw = args[i + 1]?.trim()
    i += 1
    if (!raw) throw new Error('Expected --allow "<uid>" or --allow "<uid>:<label>".')
    const colon = raw.indexOf(':')
    if (colon > 0) {
      results.push({ uid: raw.slice(0, colon).trim(), label: raw.slice(colon + 1).trim() })
    } else {
      results.push({ uid: raw })
    }
  }
  return results
}

const runHostSetup = async (args: readonly string[]): Promise<void> => {
  const positional = args.filter((arg, index) => {
    if (arg.startsWith('--')) return false
    const prev = args[index - 1]
    return (
      !prev ||
      !['--mode', '--model', '--rpm', '--rpd', '--title', '--allow', '--origin'].includes(prev)
    )
  })
  const rawFolder = positional[0]
  if (!rawFolder) {
    throw new Error(
      'Usage: node cli.ts host setup <folder> [--mode read-only|supervised] [--allow <uid>:<name>] [--start]',
    )
  }
  const mode = parseModeFlag(readFlag(args, '--mode'), 'read-only')
  const origin = readFlag(args, '--origin') ?? DEFAULT_GATHER_ORIGIN
  const allowList = parseAllowFlags(args)
  const shouldStart = args.includes('--start')
  const stateDirectory = defaultHostStateDir()
  const resolvedFolder = resolve(rawFolder)
  const scaffolded = await scaffoldFolder(resolvedFolder, mode)
  await setScopeMode(resolvedFolder, mode)

  const model = readFlag(args, '--model')?.trim() || DEFAULT_MODEL
  if (!MODEL_PATTERN.test(model)) throw new Error(`Invalid model slug: ${model}`)
  const maxRequestsPerMinute = parsePositiveInt(readFlag(args, '--rpm'), DEFAULT_RPM, MAX_RPM)
  const maxRequestsPerDay = parsePositiveInt(readFlag(args, '--rpd'), DEFAULT_RPD, MAX_RPD)
  const canonicalFolder = await realpath(resolvedFolder)
  const projectId = await ensureT3Project(canonicalFolder, readFlag(args, '--title'))
  if (mode === 'supervised' && !projectId) {
    throw new Error(
      'Could not resolve T3 Code project ID for this folder. Ensure T3 Code is running and retry.',
    )
  }
  const t3SettingsPath = join(homedir(), '.t3', 'userdata', 'settings.json')
  const ro = await installSandboxMode({
    folder: canonicalFolder,
    mode: 'read-only',
    model,
    stateDirectory,
    projectId,
    t3SettingsPath,
  })
  const entries = [ro]
  if (mode === 'supervised') {
    entries.push(
      await installSandboxMode({
        folder: canonicalFolder,
        mode: 'supervised',
        model,
        stateDirectory,
        projectId,
        t3SettingsPath,
      }),
    )
  }
  await registerT3ProvidersAndProjectMode({
    t3SettingsPath,
    stateDirectory,
    entries,
    projectId,
  })
  const hostConfig: HostConfig = {
    version: 1,
    folder: canonicalFolder,
    mode,
    model,
    maxRequestsPerMinute,
    maxRequestsPerDay,
    approvalTimeoutMs: APPROVAL_WAIT_TIMEOUT_MS,
  }
  await writeHostConfig(stateDirectory, hostConfig)

  await verifySingleInstall(ro.install, stateDirectory)
  if (entries[1]) {
    await verifySingleInstall(entries[1].install, stateDirectory)
  }

  let doc = await ensureGrants(stateDirectory)
  if (!doc.auth) {
    const payload = await waitForGatherAuth({
      gatherOrigin: origin,
      role: 'host',
      onReady: (authUrl) => {
        console.log(`Open T3 Gather in your browser and approve host Google sign-in:\n${authUrl}`)
        openBrowserUrl(authUrl)
      },
    })
    doc = await saveHostAuth(stateDirectory, { ...payload, updatedAt: Date.now() })
  }

  const owner = doc.auth?.uid ?? '<run-host-login-first>'
  const relayUrl = buildRelayUrl(origin, {
    owner,
    session: doc.session,
    pub: doc.hostPub,
  })
  const issuedGrants: {
    grantId: string
    uid: string
    label: string
    mode: AgentMode
    gatherBrowserUrl: string
    teammateCommand: string
  }[] = []
  for (const item of allowList) {
    const added = await addCallerGrant(stateDirectory, {
      uid: item.uid,
      label: item.label,
      mode,
    })
    doc = added.doc
    issuedGrants.push({
      grantId: added.grant.id,
      uid: added.grant.uid,
      label: added.grant.label,
      mode: added.grant.mode,
      gatherBrowserUrl: buildBrowserInviteUrl(origin, {
        owner,
        session: doc.session,
        secret: added.grant.token,
        pub: doc.hostPub,
      }),
      teammateCommand: `node ~/.agents/skills/gather-agent/cli.ts connect --peer "${doc.auth?.displayName || 'host'}" --url "${relayUrl}" --token "${added.grant.token}"`,
    })
  }

  console.log(
    JSON.stringify(
      {
        status: 'ready',
        version: GATHER_AGENT_VERSION,
        folder: canonicalFolder,
        mode,
        model,
        sandbox: process.platform === 'win32' ? 'Windows MXC' : 'macOS Seatbelt',
        sandboxVerified: true,
        hostAccount: doc.auth?.email || doc.auth?.uid || null,
        relayUrl,
        scaffolded,
        issuedGrants,
        nextStep: shouldStart
          ? 'Starting encrypted relay daemon now.'
          : 'Run `node ~/.agents/skills/gather-agent/cli.ts host start` to listen for teammate calls.',
      },
      null,
      2,
    ),
  )

  if (shouldStart) {
    await runHostStart()
  }
}

export {
  parseAllowFlags,
  runHostCheck,
  runHostGrant,
  runHostInit,
  runHostLog,
  runHostLogin,
  runHostSetup,
  runHostStart,
  runHostStatus,
  verifySingleInstall,
}
