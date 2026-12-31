import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { readFile, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { isRecord } from '../json.helper.ts'
import { loadContext } from './context.helper.ts'
import type {
  IsolationInstallation,
  IsolationPlatform,
  SharedAgentManifest,
  SharedAgentVerifierOptions,
} from './types.ts'

const runFile = promisify(execFile)

const LOCKED_METHODS = new Set(['thread/start', 'thread/resume', 'thread/fork', 'turn/start'])
const STRIPPED_KEYS: readonly string[] = [
  'sandbox',
  'sandboxPolicy',
  'permissions',
  'permissionProfile',
  'additionalDirectories',
  'workspaceRoots',
  'path',
  'history',
  'dynamicTools',
  'tools',
  'mcpServers',
  'config',
  'baseInstructions',
  'developerInstructions',
  'additionalContext',
]
const DEVELOPER_INSTRUCTIONS =
  'Use only the shared folder context supplied in the conversation. No shell, network, external tools or permission changes are allowed.'

const isSupportedPlatform = (value: unknown): value is IsolationPlatform =>
  value === 'win32' || value === 'darwin'

const defaultStateDirectory = (
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string => {
  if (env.GATHER_STATE_DIRECTORY) return resolve(env.GATHER_STATE_DIRECTORY)
  if (platform === 'darwin') {
    return resolve(join(homedir(), 'Library', 'Application Support', 'T3 Gather', 'folder-agent'))
  }
  return resolve(join(env.LOCALAPPDATA ?? homedir(), 'T3 Gather', 'folder-agent'))
}

const digest = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex')

const isStringMap = (value: unknown): value is Record<string, string> =>
  isRecord(value) && Object.values(value).every((entry) => typeof entry === 'string')

const parseInstallation = (
  raw: unknown,
  expectedPlatform: NodeJS.Platform = process.platform,
): IsolationInstallation => {
  if (
    !isRecord(raw) ||
    raw.version !== 1 ||
    !isSupportedPlatform(raw.platform) ||
    raw.platform !== expectedPlatform ||
    typeof raw.providerId !== 'string' ||
    typeof raw.folder !== 'string' ||
    typeof raw.home !== 'string' ||
    typeof raw.codex !== 'string' ||
    typeof raw.launcher !== 'string' ||
    typeof raw.t3SettingsPath !== 'string' ||
    typeof raw.contextHash !== 'string' ||
    !isStringMap(raw.integrity)
  ) {
    throw new Error('This isolation installation requires native Windows MXC or macOS Seatbelt.')
  }
  return {
    version: 1,
    platform: raw.platform,
    providerId: raw.providerId,
    folder: raw.folder,
    home: raw.home,
    codex: raw.codex,
    launcher: raw.launcher,
    t3SettingsPath: raw.t3SettingsPath,
    contextHash: raw.contextHash,
    integrity: raw.integrity,
  }
}

const readInstallation = async (
  stateDirectory = defaultStateDirectory(),
): Promise<IsolationInstallation> => {
  if (!isSupportedPlatform(process.platform)) {
    throw new Error('This isolation installation requires native Windows MXC or macOS Seatbelt.')
  }
  const raw: unknown = JSON.parse(await readFile(join(stateDirectory, 'installation.json'), 'utf8'))
  return parseInstallation(raw, process.platform)
}

const isValidT3Provider = (
  settings: unknown,
  providerId: string,
  install: IsolationInstallation,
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

const verifyManifest = async (
  install: SharedAgentManifest,
  { folder, providerId }: SharedAgentVerifierOptions,
  isConfigured: (settings: unknown) => boolean,
): Promise<void> => {
  if (install.folder !== (await realpath(folder)) || install.providerId !== providerId) {
    throw new Error('Folder or provider does not match the isolated installation. Run setup again.')
  }
  const context = await loadContext(folder)
  if (install.contextHash !== digest(JSON.stringify([context.scope, context.systemPrompt]))) {
    throw new Error(
      'The shared folder changed. Run setup again before starting a new conversation.',
    )
  }
  for (const [filePath, expected] of Object.entries(install.integrity)) {
    if (digest(await readFile(filePath)) !== expected) {
      throw new Error('Isolation configuration changed. Run setup and verification again.')
    }
  }
  const settings: unknown = JSON.parse(await readFile(install.t3SettingsPath, 'utf8'))
  if (!isConfigured(settings)) {
    throw new Error('The isolated provider is not configured in T3. Run setup again.')
  }
}

const verifyInstallation = async (options: SharedAgentVerifierOptions): Promise<void> => {
  const install = await readInstallation(options.stateDirectory)
  await verifyManifest(install, options, (settings) =>
    isValidT3Provider(settings, options.providerId, install),
  )
}

const lockedParameters = (
  method: string,
  params: Record<string, unknown>,
  install: IsolationInstallation,
): Record<string, unknown> => {
  if (!LOCKED_METHODS.has(method)) return params
  const safe: Record<string, unknown> = {
    ...params,
    cwd: install.folder,
    approvalPolicy: 'never',
    approvalsReviewer: 'user',
  }
  for (const key of STRIPPED_KEYS) delete safe[key]
  if (method !== 'turn/start') {
    safe.config = { default_permissions: 'gather', mcp_servers: {}, project_doc_max_bytes: 0 }
    safe.developerInstructions = DEVELOPER_INSTRUCTIONS
  }
  return safe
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
  install: IsolationInstallation,
  command: readonly string[],
): Promise<{ stdout: string; stderr: string }> =>
  runFile(install.codex, probeSandboxArgs(install.platform, command), {
    cwd: install.folder,
    env: { ...process.env, CODEX_HOME: install.home },
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 65536,
  })

export {
  defaultStateDirectory,
  digest,
  isStringMap,
  isSupportedPlatform,
  lockedParameters,
  parseInstallation,
  probeSandbox,
  probeSandboxArgs,
  readInstallation,
  runFile,
  verifyInstallation,
  verifyManifest,
}
