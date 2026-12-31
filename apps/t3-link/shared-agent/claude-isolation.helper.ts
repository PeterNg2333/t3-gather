import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { readFile, realpath, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { isRecord } from '../json.helper.ts'
import { defaultStateDirectory, isStringMap, runFile, verifyManifest } from './isolation.helper.ts'
import type { ClaudeInstallation, SharedAgentVerifierOptions } from './types.ts'

const SANDBOX_EXEC = '/usr/bin/sandbox-exec'
const MANIFEST_NAME = 'claude-installation.json'
const TEXT_FIELDS = [
  'providerId',
  'folder',
  'home',
  'launcher',
  't3SettingsPath',
  'contextHash',
  'claude',
  'profile',
  'apiKeyPath',
] as const
const LOOPBACK_ORIGIN = /^http:\/\/127\.0\.0\.1:(\d{1,5})$/
const PUBLIC_API = '*:443'
const LOCALE_KEYS: readonly string[] = ['LANG', 'LC_ALL', 'TZ']
const LOCKED_ENV: Readonly<Record<string, string>> = {
  PATH: '/usr/bin:/bin',
  CLAUDE_CODE_AUTO_CONNECT_IDE: 'false',
  CLAUDE_CODE_DISABLE_ATTACHMENTS: '1',
  CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
  CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: '1',
  CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
  CLAUDE_CODE_DISABLE_CRON: '1',
  CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1',
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  CLAUDE_CODE_DISABLE_WORKFLOWS: '1',
  CLAUDE_CODE_MAX_OUTPUT_TOKENS: '8192',
  DISABLE_AUTOUPDATER: '1',
  ENABLE_CLAUDEAI_MCP_SERVERS: 'false',
}

const parseClaudeInstallation = (raw: unknown): ClaudeInstallation => {
  const invalid = new Error('Invalid Claude isolation installation. Run setup again.')
  if (
    !isRecord(raw) ||
    raw.version !== 1 ||
    raw.agent !== 'claude' ||
    !isStringMap(raw.integrity) ||
    TEXT_FIELDS.some((name) => typeof raw[name] !== 'string' || !raw[name])
  ) {
    throw invalid
  }
  const text = Object.fromEntries(TEXT_FIELDS.map((name) => [name, String(raw[name])])) as Record<
    (typeof TEXT_FIELDS)[number],
    string
  >
  if (raw.apiOrigin === undefined) {
    return { version: 1, agent: 'claude', ...text, integrity: raw.integrity }
  }
  if (typeof raw.apiOrigin !== 'string' || !LOOPBACK_ORIGIN.test(raw.apiOrigin)) throw invalid
  return {
    version: 1,
    agent: 'claude',
    ...text,
    integrity: raw.integrity,
    apiOrigin: raw.apiOrigin,
  }
}

const readClaudeInstallation = async (
  stateDirectory = defaultStateDirectory(),
): Promise<ClaudeInstallation> => {
  if (process.platform !== 'darwin') {
    throw new Error('The Claude Shared Agent host requires macOS Seatbelt.')
  }
  return parseClaudeInstallation(
    JSON.parse(await readFile(join(stateDirectory, MANIFEST_NAME), 'utf8')),
  )
}

const isValidClaudeProvider = (
  settings: unknown,
  install: Pick<ClaudeInstallation, 'providerId' | 'launcher' | 'home'>,
): boolean => {
  if (!isRecord(settings) || !isRecord(settings.providerInstances)) return false
  const provider = settings.providerInstances[install.providerId]
  if (!isRecord(provider) || !provider.enabled || provider.driver !== 'claudeAgent') return false
  const config = provider.config
  return (
    isRecord(config) &&
    config.binaryPath === install.launcher &&
    config.homePath === install.home &&
    !config.launchArgs
  )
}

const verifyClaudeInstallation = async (options: SharedAgentVerifierOptions): Promise<void> => {
  const install = await readClaudeInstallation(options.stateDirectory)
  await verifyManifest(install, options, (settings) => isValidClaudeProvider(settings, install))
}

const readApiKey = async (filePath: string): Promise<string> => {
  if (process.platform !== 'win32' && (await stat(filePath)).mode & 0o077) {
    throw new Error(`Other users can read the Claude API key file. Run: chmod 600 "${filePath}"`)
  }
  const key = (await readFile(filePath, 'utf8')).trim()
  if (!/^sk-ant-api\S+$/.test(key)) {
    throw new Error(
      'Use a Claude Console API key (sk-ant-api...). Subscription tokens must not answer questions from other people.',
    )
  }
  return key
}

const programRoot = (binary: string): string => {
  const marker = binary.indexOf('.app/Contents/MacOS/')
  return marker < 0 ? binary : binary.slice(0, marker + '.app'.length)
}

const sandboxArgs = (install: ClaudeInstallation, home: string, claude: string): string[] => {
  const port = install.apiOrigin ? LOOPBACK_ORIGIN.exec(install.apiOrigin)?.[1] : undefined
  const values = {
    CLAUDE: claude,
    PROGRAM: programRoot(claude),
    HOME: home,
    API: port ? `localhost:${port}` : PUBLIC_API,
  }
  return [
    '-f',
    install.profile,
    ...Object.entries(values).flatMap(([name, value]) => ['-D', `${name}=${value}`]),
  ]
}

const buildClaudeEnv = (
  home: string,
  apiKey: string,
  apiOrigin?: string,
  source: NodeJS.ProcessEnv = process.env,
): Record<string, string> => {
  const env: Record<string, string> = {
    ...LOCKED_ENV,
    HOME: home,
    CLAUDE_CONFIG_DIR: home,
    TMPDIR: join(home, 'tmp'),
    CLAUDE_CODE_TMPDIR: join(home, 'tmp'),
    ANTHROPIC_API_KEY: apiKey,
  }
  if (apiOrigin) env.ANTHROPIC_BASE_URL = apiOrigin
  for (const key of LOCALE_KEYS) {
    const value = source[key]
    if (value !== undefined) env[key] = value
  }
  return env
}

const spawnIsolatedClaude = async (
  install: ClaudeInstallation,
  args: readonly string[],
): Promise<ChildProcessWithoutNullStreams> => {
  const home = await realpath(install.home)
  const claude = await realpath(install.claude)
  const apiKey = await readApiKey(install.apiKeyPath)
  return spawn(SANDBOX_EXEC, [...sandboxArgs(install, home, claude), claude, ...args], {
    cwd: join(home, 'workspace'),
    env: buildClaudeEnv(home, apiKey, install.apiOrigin),
    stdio: ['pipe', 'pipe', 'pipe'],
  })
}

const probeSeatbelt = async (
  install: ClaudeInstallation,
  program: string,
  args: readonly string[],
): Promise<{ stdout: string; stderr: string }> => {
  const home = await realpath(install.home)
  return runFile(SANDBOX_EXEC, [...sandboxArgs(install, home, program), program, ...args], {
    cwd: join(home, 'workspace'),
    env: { PATH: '/usr/bin:/bin' },
    timeout: 30_000,
    maxBuffer: 65_536,
  })
}

export {
  buildClaudeEnv,
  isValidClaudeProvider,
  MANIFEST_NAME,
  parseClaudeInstallation,
  probeSeatbelt,
  programRoot,
  readApiKey,
  readClaudeInstallation,
  spawnIsolatedClaude,
  verifyClaudeInstallation,
}
