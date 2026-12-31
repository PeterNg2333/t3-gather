import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  access,
  chmod,
  copyFile,
  mkdir,
  readFile,
  realpath,
  rename,
  writeFile,
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { PROVIDER_ID_RO, PROVIDER_ID_SUPERVISED } from './constants.ts'
import { isRecord, isStringMap } from './json.helper.ts'
import { loadContext } from './scope.helper.ts'
import type { AgentMode, IsolationPlatform, SandboxInstallation, VerifierOptions } from './types.ts'

const runFile = promisify(execFile)

const isSupportedPlatform = (value: unknown): value is IsolationPlatform =>
  value === 'win32' || value === 'darwin'

const defaultHostStateDir = (
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string => {
  if (env.GATHER_AGENT_STATE_DIR) return resolve(env.GATHER_AGENT_STATE_DIR)
  if (platform === 'darwin') {
    return resolve(join(homedir(), 'Library', 'Application Support', 'T3 Gather', 'gather-agent'))
  }
  return resolve(join(env.LOCALAPPDATA ?? homedir(), 'T3 Gather', 'gather-agent'))
}

const providerIdForMode = (mode: AgentMode): string =>
  mode === 'supervised' ? PROVIDER_ID_SUPERVISED : PROVIDER_ID_RO

const manifestFileName = (mode: AgentMode): string =>
  mode === 'supervised' ? 'installation-supervised.json' : 'installation-ro.json'

const digest = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')

const normalizeForCompare = (
  value: string,
  platform: NodeJS.Platform = process.platform,
): string => {
  const resolved = resolve(value)
  return platform === 'win32' ? resolved.toLowerCase() : resolved
}

const isPathInsideFolder = (
  root: string,
  candidate: string,
  platform: NodeJS.Platform = process.platform,
): boolean => {
  if (!candidate.trim()) return false
  const normRoot = normalizeForCompare(root, platform)
  const normTarget = normalizeForCompare(
    isAbsolute(candidate) ? candidate : resolve(root, candidate),
    platform,
  )
  const rel = relative(normRoot, normTarget)
  if (!rel) return true
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !rel.startsWith('../') && !isAbsolute(rel)
}

const buildConfigToml = ({
  folder,
  skills,
  files,
  mode,
  platform = 'win32',
}: {
  folder: string
  skills: readonly string[]
  files: readonly string[]
  mode: AgentMode
  platform?: IsolationPlatform
}): string => {
  const toPosix = (filePath: string): string => filePath.replaceAll('\\', '/')
  const fsEntries =
    mode === 'supervised'
      ? [
          `${JSON.stringify(toPosix(folder))} = "write"`,
          `${JSON.stringify(toPosix(join(folder, 'prompt.md')))} = "read"`,
          `${JSON.stringify(toPosix(join(folder, 'scope.json')))} = "read"`,
        ]
      : ['prompt.md', 'scope.json', ...skills, ...files].map(
          (name) => `${JSON.stringify(toPosix(join(folder, name)))} = "read"`,
        )
  return [
    'default_permissions = "gather"',
    `approval_policy = ${JSON.stringify(mode === 'supervised' ? 'on-request' : 'never')}`,
    'web_search = "disabled"',
    'project_doc_max_bytes = 0',
    ...(platform === 'win32' ? ['[windows]', 'sandbox = "mxc"'] : []),
    '[features]',
    'apps = false',
    'plugins = false',
    `shell_tool = ${mode === 'supervised' ? 'true' : 'false'}`,
    'unified_exec = false',
    'memories = false',
    'multi_agent = false',
    'multi_agent_v2 = false',
    'skip_host_skill_discovery = true',
    '[permissions.gather.filesystem]',
    '":root" = "deny"',
    '":minimal" = "read"',
    '":tmpdir" = "deny"',
    '":slash_tmp" = "deny"',
    ...fsEntries,
    '[permissions.gather.network]',
    'enabled = false',
    '',
  ].join('\n')
}

const buildLauncherContent = (
  platform: IsolationPlatform,
  nodePath: string,
  guardPath: string,
  manifestPath: string,
): string => {
  if (platform === 'win32') {
    return `@"${nodePath}" "${guardPath}" --installation "${manifestPath}" %*\r\n`
  }
  const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
  return `#!/bin/sh\nexec ${quote(nodePath)} ${quote(guardPath)} --installation ${quote(manifestPath)} "$@"\n`
}

const resolveCodexBinary = async (platform: IsolationPlatform): Promise<string> => {
  if (process.env.GATHER_CODEX_BINARY?.trim()) {
    return process.env.GATHER_CODEX_BINARY.trim()
  }
  if (platform === 'win32') {
    return join(process.env.LOCALAPPDATA ?? '', 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe')
  }
  try {
    const found = await runFile('/usr/bin/which', ['codex'], { timeout: 5000 })
    const candidate = found.stdout.trim().split(/\r?\n/)[0]
    if (candidate) return candidate
  } catch {
    const fallbacks = [
      '/opt/homebrew/bin/codex',
      '/usr/local/bin/codex',
      join(homedir(), '.local', 'bin', 'codex'),
    ]
    for (const candidate of fallbacks) {
      try {
        await access(candidate)
        return candidate
      } catch {
        continue
      }
    }
  }
  throw new Error('Codex CLI not found. Install Codex CLI or set GATHER_CODEX_BINARY.')
}

const parseInstallation = (
  raw: unknown,
  expectedPlatform: NodeJS.Platform = process.platform,
): SandboxInstallation => {
  if (
    !isRecord(raw) ||
    raw.version !== 2 ||
    !isSupportedPlatform(raw.platform) ||
    raw.platform !== expectedPlatform ||
    (raw.mode !== 'read-only' && raw.mode !== 'supervised') ||
    typeof raw.providerId !== 'string' ||
    typeof raw.folder !== 'string' ||
    typeof raw.home !== 'string' ||
    typeof raw.codex !== 'string' ||
    typeof raw.launcher !== 'string' ||
    typeof raw.t3SettingsPath !== 'string' ||
    typeof raw.contextHash !== 'string' ||
    !isStringMap(raw.integrity)
  ) {
    throw new Error(
      'Invalid Gather Agent sandbox installation. Run `gather-agent host init` again.',
    )
  }
  const projectId =
    typeof raw.projectId === 'string' && raw.projectId.trim() ? raw.projectId.trim() : undefined
  return {
    version: 2,
    platform: raw.platform,
    mode: raw.mode,
    providerId: raw.providerId,
    folder: raw.folder,
    home: raw.home,
    codex: raw.codex,
    launcher: raw.launcher,
    t3SettingsPath: raw.t3SettingsPath,
    ...(projectId ? { projectId } : {}),
    contextHash: raw.contextHash,
    integrity: raw.integrity,
  }
}

const readInstallation = async (
  stateDirectory: string,
  mode: AgentMode,
): Promise<SandboxInstallation> => {
  if (!isSupportedPlatform(process.platform)) {
    throw new Error('Host OS isolation requires native Windows MXC or macOS Seatbelt.')
  }
  const raw: unknown = JSON.parse(
    await readFile(join(stateDirectory, manifestFileName(mode)), 'utf8'),
  )
  return parseInstallation(raw, process.platform)
}

const readInstallationFile = async (manifestPath: string): Promise<SandboxInstallation> => {
  if (!isSupportedPlatform(process.platform)) {
    throw new Error('Host OS isolation requires native Windows MXC or macOS Seatbelt.')
  }
  const raw: unknown = JSON.parse(await readFile(manifestPath, 'utf8'))
  return parseInstallation(raw, process.platform)
}

const isValidT3Provider = (
  settings: unknown,
  providerId: string,
  install: SandboxInstallation,
): boolean => {
  if (!isRecord(settings) || !isRecord(settings.providerInstances)) return false
  const provider = settings.providerInstances[providerId]
  if (!isRecord(provider) || !provider.enabled || provider.driver !== 'codex') return false
  const config = provider.config
  if (!isRecord(config)) return false
  return (
    config.binaryPath === install.launcher &&
    config.homePath === install.home &&
    !config.launchArgs &&
    !config.shadowHomePath &&
    config.setupMode === 'existing'
  )
}

const isProjectLockedSupervised = (settings: unknown, projectId: string | undefined): boolean => {
  if (!projectId) return false
  if (!isRecord(settings) || !isRecord(settings.projectSettingsOverrides)) return false
  const override = settings.projectSettingsOverrides[projectId]
  return isRecord(override) && override.defaultRuntimeMode === 'approval-required'
}

const verifyInstallation = async ({
  folder,
  mode,
  providerId,
  stateDirectory,
}: VerifierOptions): Promise<void> => {
  const install = await readInstallation(stateDirectory, mode)
  const canonicalFolder = await realpath(folder)
  if (
    install.folder !== canonicalFolder ||
    install.providerId !== providerId ||
    install.mode !== mode
  ) {
    throw new Error(
      'Folder, mode, or provider does not match the isolated installation. Run `host init` again.',
    )
  }
  const context = await loadContext(folder)
  if (mode === 'supervised' && context.scope.mode !== 'supervised') {
    throw new Error('Folder scope.json does not permit supervised mode.')
  }
  if (install.contextHash !== digest(JSON.stringify([context.scope, context.systemPrompt]))) {
    throw new Error('The shared folder changed. Run `host init` again before continuing.')
  }
  for (const [filePath, expected] of Object.entries(install.integrity)) {
    if (digest(await readFile(filePath)) !== expected) {
      throw new Error('Isolation configuration or guard files changed. Run `host init` again.')
    }
  }
  const settings: unknown = JSON.parse(await readFile(install.t3SettingsPath, 'utf8'))
  if (!isValidT3Provider(settings, providerId, install)) {
    throw new Error(`Isolated T3 provider "${providerId}" is not registered in T3 settings.`)
  }
  if (mode === 'supervised' && !isProjectLockedSupervised(settings, install.projectId)) {
    throw new Error(
      'Shared folder project is not locked to Supervised (approval-required) mode in T3 settings.',
    )
  }
}

const probeSandboxArgs = (platform: IsolationPlatform, command: readonly string[]): string[] => [
  ...(platform === 'win32' ? ['-c', 'windows.sandbox="mxc"'] : []),
  'sandbox',
  '--include-managed-config',
  '--permission-profile',
  'gather',
  '--',
  ...command,
]

const probeSandbox = (
  install: SandboxInstallation,
  command: readonly string[],
): Promise<{ stdout: string; stderr: string }> =>
  runFile(install.codex, probeSandboxArgs(install.platform, command), {
    cwd: install.folder,
    env: { ...process.env, CODEX_HOME: install.home },
    windowsHide: true,
    timeout: 30_000,
    maxBuffer: 65_536,
  })

const readPreviousLauncher = async (manifestPath: string): Promise<string | undefined> => {
  try {
    const parsed: unknown = JSON.parse(await readFile(manifestPath, 'utf8'))
    return isRecord(parsed) && typeof parsed.launcher === 'string' ? parsed.launcher : undefined
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

const buildProviderEntry = (
  install: SandboxInstallation,
  model: string,
): Record<string, unknown> => ({
  driver: 'codex',
  displayName:
    install.mode === 'supervised' ? 'Gather Agent (supervised)' : 'Gather Agent (read-only)',
  enabled: true,
  config: {
    setupMode: 'existing',
    binaryPath: install.launcher,
    homePath: install.home,
    launchArgs: '',
    customModels: [model],
  },
})

const registerT3ProvidersAndProjectMode = async ({
  t3SettingsPath,
  stateDirectory,
  entries,
  projectId,
}: {
  t3SettingsPath: string
  stateDirectory: string
  entries: readonly {
    install: SandboxInstallation
    previousLauncher: string | undefined
    provider: Record<string, unknown>
  }[]
  projectId?: string
}): Promise<void> => {
  const previous = await readFile(t3SettingsPath, 'utf8')
  const settings: unknown = JSON.parse(previous)
  if (!isRecord(settings)) throw new Error('Invalid T3 settings.json.')
  const instances = isRecord(settings.providerInstances) ? { ...settings.providerInstances } : {}
  for (const { install, previousLauncher, provider } of entries) {
    const existing = instances[install.providerId]
    if (isRecord(existing) && isRecord(existing.config)) {
      const currentPath = existing.config.binaryPath
      const allowed = [install.launcher, previousLauncher].filter(Boolean)
      const isManagedLauncher =
        typeof currentPath === 'string' &&
        currentPath.startsWith(stateDirectory) &&
        /gather-agent-(?:ro|supervised)-[a-f0-9]+\.(?:cmd|sh)$/i.test(currentPath)
      if (currentPath && !allowed.includes(String(currentPath)) && !isManagedLauncher) {
        throw new Error(`Provider ID "${install.providerId}" is already used by another config.`)
      }
    }
    instances[install.providerId] = provider
  }
  const overrides = isRecord(settings.projectSettingsOverrides)
    ? { ...settings.projectSettingsOverrides }
    : {}
  if (projectId) {
    const currentProject = isRecord(overrides[projectId]) ? overrides[projectId] : {}
    overrides[projectId] = {
      ...currentProject,
      defaultRuntimeMode: 'approval-required',
    }
  }
  await writeFile(join(stateDirectory, 't3-settings-before-setup.json'), previous, {
    flag: 'wx',
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error
  })
  const next = {
    ...settings,
    providerInstances: instances,
    ...(projectId ? { projectSettingsOverrides: overrides } : {}),
  }
  const temporary = `${t3SettingsPath}.gather-agent-tmp`
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`)
  await rename(temporary, t3SettingsPath)
}

const resolveCodexAuthSource = async (t3SettingsPath: string): Promise<string> => {
  const candidates: string[] = []
  if (process.env.CODEX_HOME?.trim()) {
    candidates.push(join(process.env.CODEX_HOME.trim(), 'auth.json'))
  }
  candidates.push(join(homedir(), '.codex', 'auth.json'))
  const rawSettings = await readFile(t3SettingsPath, 'utf8').catch(() => null)
  if (rawSettings) {
    let parsed: unknown
    try {
      parsed = JSON.parse(rawSettings)
    } catch {
      parsed = null
    }
    if (isRecord(parsed) && isRecord(parsed.providerInstances)) {
      for (const instance of Object.values(parsed.providerInstances)) {
        if (
          isRecord(instance) &&
          instance.driver === 'codex' &&
          isRecord(instance.config) &&
          typeof instance.config.homePath === 'string' &&
          instance.config.homePath.trim()
        ) {
          candidates.push(join(instance.config.homePath.trim(), 'auth.json'))
        }
      }
    }
  }
  for (const candidate of candidates) {
    try {
      await access(candidate)
      return candidate
    } catch {
      continue
    }
  }
  throw new Error(
    'Codex auth.json not found. Run `codex login` (with file credential store on macOS: `codex -c cli_auth_credentials_store=file login`) or sign in to Codex in T3 Code first.',
  )
}

const registerAcpPeerProvider = async ({
  peer,
  cliPath,
  nodePath = process.execPath,
  t3SettingsPath = join(homedir(), '.t3', 'userdata', 'settings.json'),
}: {
  peer: string
  cliPath: string
  nodePath?: string
  t3SettingsPath?: string
}): Promise<{ providerId: string; registered: boolean }> => {
  const slug = peer
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const providerId = `gather-peer-${slug || 'default'}`
  let previous: string
  try {
    previous = await readFile(t3SettingsPath, 'utf8')
  } catch {
    return { providerId, registered: false }
  }
  const settings: unknown = JSON.parse(previous)
  if (!isRecord(settings)) throw new Error('Invalid T3 settings.json.')
  const instances = isRecord(settings.providerInstances) ? { ...settings.providerInstances } : {}
  instances[providerId] = {
    driver: 'acpRegistry',
    displayName: `Gather Agent (${peer})`,
    enabled: true,
    config: {
      source: 'local',
      commandPath: nodePath,
      commandArgs: [cliPath, 'acp', '--peer', peer],
    },
  }
  const next = { ...settings, providerInstances: instances }
  const temporary = `${t3SettingsPath}.gather-agent-acp-tmp`
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`)
  await rename(temporary, t3SettingsPath)
  return { providerId, registered: true }
}

const installSandboxMode = async ({
  folder,
  mode,
  model,
  stateDirectory,
  projectId,
  t3SettingsPath = join(homedir(), '.t3', 'userdata', 'settings.json'),
}: {
  folder: string
  mode: AgentMode
  model: string
  stateDirectory: string
  projectId?: string
  t3SettingsPath?: string
}): Promise<{
  install: SandboxInstallation
  previousLauncher: string | undefined
  provider: Record<string, unknown>
}> => {
  if (!isSupportedPlatform(process.platform)) {
    throw new Error(
      'Host OS isolation requires native Windows MXC or macOS Seatbelt. No weaker fallback is enabled.',
    )
  }
  const platform: IsolationPlatform = process.platform
  const canonicalFolder = await realpath(folder)
  const context = await loadContext(canonicalFolder)
  const home = join(
    stateDirectory,
    mode === 'supervised' ? 'codex-home-supervised' : 'codex-home-ro',
  )
  await mkdir(home, { recursive: true })
  const codex = await resolveCodexBinary(platform)
  const guardPath = fileURLToPath(new URL('./codex-guard.ts', import.meta.url))
  const sandboxHelperPath = fileURLToPath(new URL('./sandbox.helper.ts', import.meta.url))
  const jsonHelperPath = fileURLToPath(new URL('./json.helper.ts', import.meta.url))
  const constantsPath = fileURLToPath(new URL('./constants.ts', import.meta.url))
  const scopeHelperPath = fileURLToPath(new URL('./scope.helper.ts', import.meta.url))
  const manifestPath = join(stateDirectory, manifestFileName(mode))
  const configPath = join(home, 'config.toml')
  if (
    platform === 'win32' &&
    [process.execPath, guardPath, manifestPath].some((item) => /["%\r\n]/.test(item))
  ) {
    throw new Error('Unsupported characters in launcher paths.')
  }
  const configuration = buildConfigToml({
    folder: canonicalFolder,
    skills: context.scope.skills,
    files: context.scope.files,
    mode,
    platform,
  })
  const guardSources = await Promise.all(
    [guardPath, sandboxHelperPath, jsonHelperPath, constantsPath, scopeHelperPath].map((p) =>
      readFile(p, 'utf8'),
    ),
  )
  const revision = digest(configuration + guardSources.join('')).slice(0, 12)
  const extension = platform === 'win32' ? 'cmd' : 'sh'
  const slug = mode === 'supervised' ? 'supervised' : 'ro'
  const launcher = join(stateDirectory, `gather-agent-${slug}-${revision}.${extension}`)
  const previousLauncher = await readPreviousLauncher(manifestPath)
  await writeFile(configPath, configuration)
  const authSource = await resolveCodexAuthSource(t3SettingsPath)
  const authDest = join(home, 'auth.json')
  await copyFile(authSource, authDest)
  if (platform === 'darwin') {
    await chmod(authDest, 0o600)
  }
  await writeFile(
    launcher,
    buildLauncherContent(platform, process.execPath, guardPath, manifestPath),
  )
  if (platform === 'darwin') {
    await chmod(launcher, 0o700)
  }
  const trackedPaths = [
    configPath,
    launcher,
    guardPath,
    sandboxHelperPath,
    jsonHelperPath,
    constantsPath,
    scopeHelperPath,
  ]
  const integrityEntries = await Promise.all(
    trackedPaths.map(async (filePath): Promise<[string, string]> => [
      filePath,
      digest(await readFile(filePath)),
    ]),
  )
  const install: SandboxInstallation = {
    version: 2,
    platform,
    mode,
    providerId: providerIdForMode(mode),
    folder: canonicalFolder,
    home,
    codex,
    launcher,
    t3SettingsPath,
    ...(projectId ? { projectId } : {}),
    contextHash: digest(JSON.stringify([context.scope, context.systemPrompt])),
    integrity: Object.fromEntries(integrityEntries),
  }
  await writeFile(manifestPath, `${JSON.stringify(install, null, 2)}\n`)
  const smokeCommand =
    platform === 'win32'
      ? ['cmd.exe', '/d', '/c', 'echo GATHER_SANDBOX_OK']
      : ['/bin/echo', 'GATHER_SANDBOX_OK']
  await probeSandbox(install, smokeCommand)
  const provider = buildProviderEntry(install, model)
  return { install, previousLauncher, provider }
}

export {
  buildConfigToml,
  buildLauncherContent,
  buildProviderEntry,
  defaultHostStateDir,
  digest,
  installSandboxMode,
  isPathInsideFolder,
  isProjectLockedSupervised,
  isSupportedPlatform,
  isValidT3Provider,
  manifestFileName,
  parseInstallation,
  probeSandbox,
  probeSandboxArgs,
  providerIdForMode,
  readInstallation,
  readInstallationFile,
  registerAcpPeerProvider,
  registerT3ProvidersAndProjectMode,
  resolveCodexAuthSource,
  resolveCodexBinary,
  runFile,
  verifyInstallation,
}
