import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { readFile, realpath } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { loadContext } from './context.mjs'

export const defaultStateDirectory = resolve(process.env.GATHER_STATE_DIRECTORY ?? join(process.env.LOCALAPPDATA ?? homedir(), 'T3 Gather', 'folder-agent'))
export const digest = text => createHash('sha256').update(text).digest('hex')
export const runFile = promisify(execFile)

export async function readInstallation(stateDirectory = defaultStateDirectory) {
  const installation = JSON.parse(await readFile(join(stateDirectory, 'installation.json'), 'utf8'))
  if (installation.version !== 1 || installation.platform !== 'win32' || process.platform !== 'win32') throw new Error('This isolation installation requires native Windows MXC.')
  return installation
}

export async function verifyInstallation({ folder, providerId, stateDirectory }) {
  const install = await readInstallation(stateDirectory)
  if (install.folder !== await realpath(folder) || install.providerId !== providerId) throw new Error('Folder or provider does not match the isolated installation. Run setup again.')
  const context = await loadContext(folder)
  if (install.contextHash !== digest(JSON.stringify([context.scope, context.systemPrompt]))) throw new Error('The shared folder changed. Run setup again before starting a new conversation.')
  for (const [path, expected] of Object.entries(install.integrity)) {
    if (digest(await readFile(path)) !== expected) throw new Error('Isolation configuration changed. Run setup and verification again.')
  }
  const settings = JSON.parse(await readFile(install.t3SettingsPath, 'utf8'))
  const provider = settings.providerInstances?.[providerId]
  if (!provider?.enabled || provider.driver !== 'codex' || provider.config?.binaryPath !== install.launcher ||
      provider.config?.homePath !== install.home || provider.config?.launchArgs || provider.config?.shadowHomePath ||
      provider.config?.setupMode !== 'existing') throw new Error('The isolated native Codex provider is not configured in T3.')
}

export function lockedParameters(method, params, install) {
  if (!['thread/start', 'thread/resume', 'thread/fork', 'turn/start'].includes(method)) return params
  const safe = { ...params, cwd: install.folder, approvalPolicy: 'never', approvalsReviewer: 'user' }
  // T3 normally sends a per-turn full-access policy. Removing it preserves the
  // named deny-by-default profile, rather than translating it to legacy read-only.
  for (const key of ['sandbox', 'sandboxPolicy', 'permissions', 'permissionProfile', 'additionalDirectories', 'workspaceRoots', 'path', 'history', 'dynamicTools', 'tools', 'mcpServers', 'config', 'baseInstructions', 'developerInstructions', 'additionalContext']) delete safe[key]
  if (method !== 'turn/start') {
    safe.config = { default_permissions: 'gather', 'mcp_servers': {}, 'project_doc_max_bytes': 0 }
    safe.developerInstructions = 'Use only the shared folder context supplied in the conversation. No shell, network, external tools or permission changes are allowed.'
  }
  return safe
}

export async function probeSandbox(install, command) {
  return runFile(install.codex, ['-c', 'windows.sandbox="mxc"', 'sandbox', '--include-managed-config', '--permission-profile', 'gather', '--', ...command],
    { cwd: install.folder, env: { ...process.env, CODEX_HOME: install.home }, windowsHide: true, timeout: 30000, maxBuffer: 65536 })
}
