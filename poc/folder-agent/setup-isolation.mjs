import { readFile, writeFile, mkdir, copyFile, realpath, rename } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, join } from 'node:path'
import { homedir } from 'node:os'
import { loadContext } from './context.mjs'
import { defaultStateDirectory, digest, probeSandbox } from './isolation.mjs'

if (process.platform !== 'win32') throw new Error('This setup targets native Windows MXC. No weaker sandbox fallback is enabled.')
const stateDirectory = resolve(process.env.GATHER_STATE_DIRECTORY ?? defaultStateDirectory)
const folder = await realpath(process.argv.slice(2).find(arg => !arg.startsWith('--')) ?? fileURLToPath(new URL('./shared-agent/', import.meta.url)))
const context = await loadContext(folder)
const home = join(stateDirectory, 'codex-home')
await mkdir(home, { recursive: true })
const codex = process.env.GATHER_CODEX_BINARY ?? join(process.env.LOCALAPPDATA, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe')
const guard = fileURLToPath(new URL('./codex-guard.mjs', import.meta.url))
const policy = fileURLToPath(new URL('./isolation.mjs', import.meta.url))
const manifestPath = join(stateDirectory, 'installation.json')
const configPath = join(home, 'config.toml')
const t3SettingsPath = join(homedir(), '.t3', 'userdata', 'settings.json')
const paths = [process.execPath, guard, manifestPath]
if (paths.some(path => /["%\r\n]/.test(path))) throw new Error('Unsupported characters in launcher paths.')
const configuration = [
  'default_permissions = "gather"', 'approval_policy = "never"', 'web_search = "disabled"',
  'project_doc_max_bytes = 0',
  '[windows]', 'sandbox = "mxc"',
  '[features]', 'apps = false', 'plugins = false', 'shell_tool = false', 'unified_exec = false',
  'memories = false', 'multi_agent = false', 'multi_agent_v2 = false', 'skip_host_skill_discovery = true',
  '[permissions.gather.filesystem]', '":root" = "deny"', '":minimal" = "read"', '":tmpdir" = "deny"', '":slash_tmp" = "deny"',
  ...['prompt.md', 'scope.json', ...context.scope.skills, ...context.scope.files].map(name => JSON.stringify(join(folder, name).replaceAll('\\', '/')) + ' = "read"'),
  '[permissions.gather.network]', 'enabled = false', '',
].join('\n')
// A changed policy gets a new executable path, causing T3 to retire its old
// app-server for this provider without restarting any other provider.
const revision = digest(configuration + await readFile(guard, 'utf8') + await readFile(policy, 'utf8')).slice(0, 12)
const launcher = join(stateDirectory, 'codex-gather-' + revision + '.cmd')
const previousInstall = await readFile(manifestPath, 'utf8').then(JSON.parse).catch(error => { if (error.code !== 'ENOENT') throw error; return undefined })
await writeFile(configPath, configuration)
// Runtime credentials stay outside the readable folder. No user config or skills are copied.
const authSource = join(process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'auth.json')
await copyFile(authSource, join(home, 'auth.json'))
await writeFile(launcher, '@"' + process.execPath + '" "' + guard + '" --installation "' + manifestPath + '" %*\r\n')
const install = { version: 1, platform: 'win32', providerId: 'gather-codex-isolated', folder, home, codex, launcher, t3SettingsPath,
  contextHash: digest(JSON.stringify([context.scope, context.systemPrompt])),
  integrity: Object.fromEntries(await Promise.all([configPath, launcher, guard, policy].map(async path => [path, digest(await readFile(path))]))) }
await writeFile(manifestPath, JSON.stringify(install, null, 2) + '\n')
await probeSandbox(install, ['cmd.exe', '/d', '/c', 'echo GATHER_MXC_OK'])
const provider = { driver: 'codex', displayName: 'Gather Codex (isolated)', enabled: true,
  config: { setupMode: 'existing', binaryPath: launcher, homePath: home, launchArgs: '', customModels: ['gpt-6.1-sol'] } }
await writeFile(join(stateDirectory, 'provider.json'), JSON.stringify(provider, null, 2) + '\n')
if (process.argv.includes('--register')) {
  const previous = await readFile(t3SettingsPath, 'utf8')
  const settings = JSON.parse(previous)
  const existing = settings.providerInstances?.[install.providerId]
  if (existing && ![launcher, previousInstall?.launcher].includes(existing.config?.binaryPath)) throw new Error('The Gather provider ID is already used by another configuration.')
  await writeFile(join(stateDirectory, 't3-settings-before-setup.json'), previous, { flag: 'wx' }).catch(error => { if (error.code !== 'EEXIST') throw error })
  settings.providerInstances ??= {}
  settings.providerInstances[install.providerId] = provider
  const temporary = t3SettingsPath + '.gather-tmp'
  await writeFile(temporary, JSON.stringify(settings, null, 2) + '\n')
  await rename(temporary, t3SettingsPath)
}
console.log(JSON.stringify({ providerId: install.providerId, folder, home, binaryPath: launcher, stateDirectory, sandbox: 'MXC', setup: 'ready' }, null, 2))
