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
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRecord } from '../json.helper.ts'
import { loadContext } from './context.helper.ts'
import {
  defaultStateDirectory,
  digest,
  isSupportedPlatform,
  probeSandbox,
  runFile,
} from './isolation.helper.ts'
import { DEFAULT_MODEL, DEFAULT_PROVIDER_ID } from './shared-agent.service.ts'
import type { IsolationInstallation, IsolationPlatform, SharedAgentManifest } from './types.ts'

const buildConfigToml = (
  folder: string,
  skills: readonly string[],
  files: readonly string[],
  platform: IsolationPlatform = 'win32',
): string =>
  [
    'default_permissions = "gather"',
    'approval_policy = "never"',
    'web_search = "disabled"',
    'project_doc_max_bytes = 0',
    ...(platform === 'win32' ? ['[windows]', 'sandbox = "mxc"'] : []),
    '[features]',
    'apps = false',
    'plugins = false',
    'shell_tool = false',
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
    ...['prompt.md', 'scope.json', ...skills, ...files].map(
      (name) => `${JSON.stringify(join(folder, name).replaceAll('\\', '/'))} = "read"`,
    ),
    '[permissions.gather.network]',
    'enabled = false',
    '',
  ].join('\n')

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

const buildLauncherContent = (
  platform: IsolationPlatform,
  nodePath: string,
  guard: string,
  manifestPath: string,
): string => {
  if (platform === 'win32') {
    return `@"${nodePath}" "${guard}" --installation "${manifestPath}" %*\r\n`
  }
  const quote = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
  return `#!/bin/sh\nexec ${quote(nodePath)} ${quote(guard)} --installation ${quote(manifestPath)} "$@"\n`
}

const readPreviousLauncher = async (manifestPath: string): Promise<string | undefined> => {
  try {
    const parsed: unknown = JSON.parse(await readFile(manifestPath, 'utf8'))
    return isRecord(parsed) && typeof parsed.launcher === 'string' ? parsed.launcher : undefined
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

const defaultT3SettingsPath = (env: NodeJS.ProcessEnv = process.env): string =>
  join(env.T3CODE_HOME?.trim() || join(homedir(), '.t3'), 'userdata', 'settings.json')

const registerProvider = async (
  install: SharedAgentManifest,
  stateDirectory: string,
  previousLauncher: string | undefined,
  provider: Record<string, unknown>,
): Promise<void> => {
  const previous = await readFile(install.t3SettingsPath, 'utf8')
  const settings: unknown = JSON.parse(previous)
  if (!isRecord(settings)) throw new Error('Invalid T3 settings.json.')
  const instances = isRecord(settings.providerInstances) ? { ...settings.providerInstances } : {}
  const existing = instances[install.providerId]
  if (isRecord(existing) && isRecord(existing.config)) {
    const currentPath = existing.config.binaryPath
    const allowed = [install.launcher, previousLauncher].filter(Boolean)
    const isOldGatherLauncher =
      typeof currentPath === 'string' &&
      currentPath.startsWith(stateDirectory) &&
      /(?:codex|claude)-gather.*\.(?:cmd|sh)$/i.test(currentPath)
    if (currentPath && !allowed.includes(String(currentPath)) && !isOldGatherLauncher) {
      throw new Error('The Gather provider ID is already used by another configuration.')
    }
  }
  await writeFile(join(stateDirectory, 't3-settings-before-setup.json'), previous, {
    flag: 'wx',
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error
  })
  instances[install.providerId] = provider
  const next = { ...settings, providerInstances: instances }
  const temporary = `${install.t3SettingsPath}.gather-tmp`
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`)
  await rename(temporary, install.t3SettingsPath)
}

const main = async (): Promise<void> => {
  if (!isSupportedPlatform(process.platform)) {
    throw new Error(
      'This setup targets native Windows MXC or macOS Seatbelt. No weaker sandbox fallback is enabled.',
    )
  }
  const platform: IsolationPlatform = process.platform
  const stateDirectory = resolve(defaultStateDirectory())
  const folderArg = process.argv.slice(2).find((arg) => !arg.startsWith('--'))
  const defaultFolder = fileURLToPath(new URL('./sample/', import.meta.url))
  const folder = await realpath(folderArg ?? defaultFolder)
  const context = await loadContext(folder)
  const home = join(stateDirectory, 'codex-home')
  await mkdir(home, { recursive: true })
  const codex = await resolveCodexBinary(platform)
  const guard = fileURLToPath(new URL('./codex-guard.ts', import.meta.url))
  const policy = fileURLToPath(new URL('./isolation.helper.ts', import.meta.url))
  const manifestPath = join(stateDirectory, 'installation.json')
  const configPath = join(home, 'config.toml')
  const t3SettingsPath = defaultT3SettingsPath()
  if (
    platform === 'win32' &&
    [process.execPath, guard, manifestPath].some((item) => /["%\r\n]/.test(item))
  ) {
    throw new Error('Unsupported characters in launcher paths.')
  }
  const configuration = buildConfigToml(folder, context.scope.skills, context.scope.files, platform)
  const revision = digest(
    configuration + (await readFile(guard, 'utf8')) + (await readFile(policy, 'utf8')),
  ).slice(0, 12)
  const extension = platform === 'win32' ? 'cmd' : 'sh'
  const launcher = join(stateDirectory, `codex-gather-${revision}.${extension}`)
  const previousLauncher = await readPreviousLauncher(manifestPath)
  await writeFile(configPath, configuration)
  const authSource = join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'auth.json')
  await copyFile(authSource, join(home, 'auth.json'))
  await writeFile(launcher, buildLauncherContent(platform, process.execPath, guard, manifestPath))
  if (platform === 'darwin') {
    await chmod(launcher, 0o700)
  }
  const integrityEntries = await Promise.all(
    [configPath, launcher, guard, policy].map(async (filePath): Promise<[string, string]> => [
      filePath,
      digest(await readFile(filePath)),
    ]),
  )
  const install: IsolationInstallation = {
    version: 1,
    platform,
    providerId: DEFAULT_PROVIDER_ID,
    folder,
    home,
    codex,
    launcher,
    t3SettingsPath,
    contextHash: digest(JSON.stringify([context.scope, context.systemPrompt])),
    integrity: Object.fromEntries(integrityEntries),
  }
  await writeFile(manifestPath, `${JSON.stringify(install, null, 2)}\n`)
  const smokeCommand =
    platform === 'win32'
      ? ['cmd.exe', '/d', '/c', 'echo GATHER_MXC_OK']
      : ['/bin/echo', 'GATHER_SEATBELT_OK']
  await probeSandbox(install, smokeCommand)
  const model = process.env.GATHER_SHARED_AGENT_MODEL?.trim() || DEFAULT_MODEL
  const provider = {
    driver: 'codex',
    displayName: 'Gather Codex (isolated)',
    enabled: true,
    config: {
      setupMode: 'existing',
      binaryPath: launcher,
      homePath: home,
      launchArgs: '',
      customModels: [model],
    },
  }
  await writeFile(join(stateDirectory, 'provider.json'), `${JSON.stringify(provider, null, 2)}\n`)
  if (process.argv.includes('--register')) {
    await registerProvider(install, stateDirectory, previousLauncher, provider)
  }
  console.log(
    JSON.stringify(
      {
        providerId: install.providerId,
        folder,
        home,
        binaryPath: launcher,
        stateDirectory,
        sandbox: platform === 'win32' ? 'MXC' : 'Seatbelt',
        registered: process.argv.includes('--register'),
        setup: 'ready',
      },
      null,
      2,
    ),
  )
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await main()
}

export {
  buildConfigToml,
  buildLauncherContent,
  defaultT3SettingsPath,
  readPreviousLauncher,
  registerProvider,
}
