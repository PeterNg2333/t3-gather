import { access, chmod, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  MANIFEST_NAME,
  parseClaudeInstallation,
  probeSeatbelt,
  readApiKey,
} from './claude-isolation.helper.ts'
import { buildSeatbeltProfile, MODEL_PATTERN } from './claude-policy.helper.ts'
import { loadContext } from './context.helper.ts'
import { defaultStateDirectory, digest, runFile } from './isolation.helper.ts'
import {
  buildLauncherContent,
  defaultT3SettingsPath,
  readPreviousLauncher,
  registerProvider,
} from './setup.ts'
import { CLAUDE_PROVIDER_ID, DEFAULT_CLAUDE_MODEL } from './shared-agent.service.ts'
import type { ClaudeInstallation } from './types.ts'

const GUARD_SOURCES: readonly string[] = [
  './claude-guard.ts',
  './claude-policy.helper.ts',
  './claude-isolation.helper.ts',
  './isolation.helper.ts',
]

interface ClaudeSetupOptions {
  readonly stateDirectory: string
  readonly folder: string
  readonly claude: string
  readonly apiKeyPath: string
  readonly t3SettingsPath: string
  readonly apiOrigin?: string
}

const resolveClaudeBinary = async (env: NodeJS.ProcessEnv = process.env): Promise<string> => {
  const candidates = [
    env.GATHER_CLAUDE_BINARY?.trim(),
    join(homedir(), '.local', 'bin', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      await access(candidate)
      const header = await runFile('/usr/bin/file', ['-b', await realpath(candidate)])
      if (header.stdout.startsWith('Mach-O')) return candidate
    } catch {
      continue
    }
  }
  throw new Error('Native Claude Code not found. Install it or set GATHER_CLAUDE_BINARY.')
}

const installClaude = async (options: ClaudeSetupOptions): Promise<ClaudeInstallation> => {
  const folder = await realpath(options.folder)
  const context = await loadContext(folder)
  await readApiKey(options.apiKeyPath)
  const home = join(options.stateDirectory, 'claude-home')
  for (const directory of [home, join(home, 'workspace'), join(home, 'tmp')]) {
    await mkdir(directory, { recursive: true, mode: 0o700 })
  }
  const sources = GUARD_SOURCES.map((name) => fileURLToPath(new URL(name, import.meta.url)))
  const guard = sources[0] ?? ''
  const profile = join(options.stateDirectory, 'claude-seatbelt.sb')
  const manifestPath = join(options.stateDirectory, MANIFEST_NAME)
  await writeFile(profile, buildSeatbeltProfile(), { mode: 0o600 })
  const hash = async (filePath: string): Promise<[string, string]> => [
    filePath,
    digest(await readFile(filePath)),
  ]
  const pinned = await Promise.all([profile, ...sources].map(hash))
  const revision = digest(JSON.stringify(pinned)).slice(0, 12)
  const launcher = join(options.stateDirectory, `claude-gather-${revision}.sh`)
  await writeFile(launcher, buildLauncherContent('darwin', process.execPath, guard, manifestPath))
  await chmod(launcher, 0o700)
  const install = parseClaudeInstallation({
    version: 1,
    agent: 'claude',
    providerId: CLAUDE_PROVIDER_ID,
    folder,
    home,
    launcher,
    t3SettingsPath: options.t3SettingsPath,
    contextHash: digest(JSON.stringify([context.scope, context.systemPrompt])),
    claude: options.claude,
    profile,
    apiKeyPath: options.apiKeyPath,
    apiOrigin: options.apiOrigin,
    integrity: Object.fromEntries([...pinned, await hash(launcher)]),
  })
  await writeFile(manifestPath, `${JSON.stringify(install, null, 2)}\n`, { mode: 0o600 })
  await probeSeatbelt(install, '/bin/echo', ['GATHER_SEATBELT_OK'])
  return install
}

const buildClaudeProvider = (
  install: ClaudeInstallation,
  model: string,
): Record<string, unknown> => ({
  driver: 'claudeAgent',
  displayName: 'Gather Claude (isolated)',
  enabled: true,
  config: {
    binaryPath: install.launcher,
    homePath: install.home,
    launchArgs: '',
    customModels: [model],
  },
})

const main = async (): Promise<void> => {
  if (process.platform !== 'darwin') {
    throw new Error('The Claude Shared Agent host supports macOS only. Use the Codex host here.')
  }
  const model = process.env.GATHER_SHARED_AGENT_MODEL?.trim() || DEFAULT_CLAUDE_MODEL
  if (!MODEL_PATTERN.test(model)) {
    throw new Error('GATHER_SHARED_AGENT_MODEL must be a Claude model for the Claude host.')
  }
  const stateDirectory = resolve(defaultStateDirectory())
  await mkdir(stateDirectory, { recursive: true })
  const folder =
    process.argv.slice(2).find((arg) => !arg.startsWith('--')) ||
    process.env.GATHER_SHARED_AGENT_FOLDER?.trim() ||
    fileURLToPath(new URL('./sample/', import.meta.url))
  const previousLauncher = await readPreviousLauncher(join(stateDirectory, MANIFEST_NAME))
  const install = await installClaude({
    stateDirectory,
    folder,
    claude: await resolveClaudeBinary(),
    apiKeyPath: resolve(
      process.env.GATHER_CLAUDE_API_KEY_FILE?.trim() || join(stateDirectory, 'claude-api-key'),
    ),
    t3SettingsPath: defaultT3SettingsPath(),
  })
  const registered = process.argv.includes('--register')
  if (registered) {
    await registerProvider(
      install,
      stateDirectory,
      previousLauncher,
      buildClaudeProvider(install, model),
    )
  }
  const { providerId, home, launcher } = install
  console.log(
    JSON.stringify(
      {
        providerId,
        folder: install.folder,
        home,
        launcher,
        model,
        sandbox: 'Seatbelt',
        registered,
      },
      null,
      2,
    ),
  )
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await main()
}

export { buildClaudeProvider, installClaude, resolveClaudeBinary }
