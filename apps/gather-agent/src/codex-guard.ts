import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLineSplitter, encodeJsonLine, isRecord } from './json.helper.ts'
import { digest, isPathInsideFolder, readInstallationFile } from './sandbox.helper.ts'
import type { SandboxInstallation } from './types.ts'

const LOCKED_METHODS = new Set(['thread/start', 'thread/resume', 'thread/fork', 'turn/start'])
const THREAD_INIT_METHODS = new Set(['thread/start', 'thread/resume'])
const ALLOWED_APPROVAL_METHODS = new Set([
  'item/commandExecution/requestApproval',
  'item/fileChange/requestApproval',
])
const SINGLE_USE_DECISIONS = new Set(['accept', 'decline', 'cancel'])
const BLOCKED_METHODS =
  /^(config\/.*(?:write|set)|mcpServer\/|account\/login|command\/|fs\/|process\/)/i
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
const ENV_KEYS: readonly string[] = [
  'SystemRoot',
  'WINDIR',
  'PATH',
  'TEMP',
  'TMP',
  'TMPDIR',
  'HOME',
  'USER',
  'LOGNAME',
  'LANG',
  'LC_ALL',
  'USERPROFILE',
  'LOCALAPPDATA',
  'APPDATA',
  'COMSPEC',
]
const READ_ONLY_INSTRUCTIONS =
  'Use only the shared folder context supplied in the conversation. Read-only mode: no file writes, shell commands, network, external tools, or permission changes are allowed.'
const SUPERVISED_INSTRUCTIONS =
  'Work strictly inside the shared folder. Never attempt to read or write outside this folder. Every file modification or command requires explicit one-time host approval in T3 Code. Network, external MCP servers, and plugins are disabled.'

type Frame = Record<string, unknown>

interface GuardDecision {
  readonly forward?: Frame
  readonly reply?: Frame
  readonly trackedApprovalId?: unknown
}

const buildSafeEnv = (install: SandboxInstallation): Record<string, string> => {
  const env: Record<string, string> = { CODEX_HOME: install.home, TZ: 'Asia/Tokyo' }
  for (const key of ENV_KEYS) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  return env
}

const verifyIntegrity = async (install: SandboxInstallation): Promise<void> => {
  for (const [filePath, expected] of Object.entries(install.integrity)) {
    if (digest(await readFile(filePath)) !== expected) {
      throw new Error('Gather Agent isolation integrity check failed.')
    }
  }
}

const isSupervisedT3Policy = (params: Record<string, unknown>): boolean =>
  params.approvalPolicy === 'untrusted' && params.approvalsReviewer === 'user'

const buildLockedParams = (
  method: string,
  params: Record<string, unknown>,
  install: SandboxInstallation,
): Record<string, unknown> => {
  if (!LOCKED_METHODS.has(method)) return params
  const safe: Record<string, unknown> = {
    ...params,
    cwd: install.folder,
    approvalPolicy: install.mode === 'supervised' ? 'untrusted' : 'never',
    approvalsReviewer: 'user',
  }
  for (const key of STRIPPED_KEYS) delete safe[key]
  if (method !== 'turn/start') {
    safe.config = { default_permissions: 'gather', mcp_servers: {}, project_doc_max_bytes: 0 }
    safe.developerInstructions =
      install.mode === 'supervised' ? SUPERVISED_INSTRUCTIONS : READ_ONLY_INSTRUCTIONS
  }
  return safe
}

const sanitizeAvailableDecisions = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return ['accept', 'decline', 'cancel']
  const filtered = raw.filter(
    (entry): entry is string => typeof entry === 'string' && SINGLE_USE_DECISIONS.has(entry),
  )
  return filtered.length > 0 ? filtered : ['accept', 'decline', 'cancel']
}

const sanitizeApprovalParams = (
  method: string,
  params: Record<string, unknown>,
  install: SandboxInstallation,
): Record<string, unknown> | null => {
  if (params.additionalPermissions != null) return null
  if (method === 'item/commandExecution/requestApproval') {
    if (params.networkApprovalContext != null) return null
    if (
      Array.isArray(params.proposedNetworkPolicyAmendments) &&
      params.proposedNetworkPolicyAmendments.length > 0
    ) {
      return null
    }
    if (
      typeof params.cwd === 'string' &&
      !isPathInsideFolder(install.folder, params.cwd, install.platform)
    ) {
      return null
    }
    const clean: Record<string, unknown> = { ...params }
    delete clean.proposedExecpolicyAmendment
    delete clean.proposedNetworkPolicyAmendments
    delete clean.networkApprovalContext
    delete clean.additionalPermissions
    clean.availableDecisions = sanitizeAvailableDecisions(params.availableDecisions)
    return clean
  }
  if (method === 'item/fileChange/requestApproval') {
    if (
      typeof params.grantRoot === 'string' &&
      !isPathInsideFolder(install.folder, params.grantRoot, install.platform)
    ) {
      return null
    }
    const clean: Record<string, unknown> = { ...params }
    delete clean.grantRoot
    delete clean.additionalPermissions
    clean.availableDecisions = sanitizeAvailableDecisions(params.availableDecisions)
    return clean
  }
  return null
}

const filterUpstreamFrame = (
  frame: Frame,
  install: SandboxInstallation,
  pendingApprovals: Set<unknown>,
  rejectedServerRequests: Set<unknown>,
): GuardDecision => {
  const method = typeof frame.method === 'string' ? frame.method : undefined
  if (!method) {
    if (rejectedServerRequests.has(frame.id)) {
      rejectedServerRequests.delete(frame.id)
      return {}
    }
    if (pendingApprovals.has(frame.id)) {
      pendingApprovals.delete(frame.id)
      const result = isRecord(frame.result) ? frame.result : null
      const decision = result && typeof result.decision === 'string' ? result.decision : ''
      if (SINGLE_USE_DECISIONS.has(decision)) {
        return { forward: { id: frame.id, result: { decision } } }
      }
      return { forward: { id: frame.id, result: { decision: 'decline' } } }
    }
    return { forward: frame }
  }
  if (method === 'skills/list') {
    return frame.id !== undefined ? { reply: { id: frame.id, result: { data: [] } } } : {}
  }
  if (BLOCKED_METHODS.test(method) || method === 'thread/fork') {
    return frame.id !== undefined
      ? {
          reply: {
            id: frame.id,
            error: { code: -32600, message: 'Disabled by Gather Agent folder isolation.' },
          },
        }
      : {}
  }
  const params = isRecord(frame.params) ? frame.params : {}
  const hasExplicitPolicy =
    params.approvalPolicy !== undefined || params.approvalsReviewer !== undefined
  const requiresSupervisedCheck =
    install.mode === 'supervised' &&
    (method === 'turn/start' || (THREAD_INIT_METHODS.has(method) && hasExplicitPolicy))
  if (requiresSupervisedCheck && !isSupervisedT3Policy(params)) {
    return frame.id !== undefined
      ? {
          reply: {
            id: frame.id,
            error: {
              code: -32600,
              message:
                'Refused: T3 Code thread must use Supervised (approval-required) permission mode.',
            },
          },
        }
      : {}
  }
  return {
    forward: {
      ...frame,
      params: buildLockedParams(method, params, install),
    },
  }
}

const filterDownstreamFrame = (
  frame: Frame,
  install: SandboxInstallation,
  pendingApprovals: Set<unknown>,
  rejectedServerRequests: Set<unknown>,
): GuardDecision => {
  const method = typeof frame.method === 'string' ? frame.method : undefined
  if (!method || frame.id === undefined) {
    return { forward: frame }
  }
  if (install.mode !== 'supervised' || !ALLOWED_APPROVAL_METHODS.has(method)) {
    rejectedServerRequests.add(frame.id)
    return {
      reply: {
        id: frame.id,
        error: {
          code: -32600,
          message:
            install.mode === 'supervised'
              ? 'Permission escalation is disabled by Gather Agent isolation.'
              : 'Execution and approvals are disabled in Gather Agent read-only mode.',
        },
      },
    }
  }
  const params = isRecord(frame.params) ? frame.params : {}
  const sanitized = sanitizeApprovalParams(method, params, install)
  if (!sanitized) {
    rejectedServerRequests.add(frame.id)
    return {
      reply: {
        id: frame.id,
        result: { decision: 'decline' },
      },
    }
  }
  pendingApprovals.add(frame.id)
  return {
    forward: {
      ...frame,
      params: sanitized,
    },
    trackedApprovalId: frame.id,
  }
}

const runAppServer = (install: SandboxInstallation): void => {
  const child = spawn(install.codex, ['app-server'], {
    cwd: install.folder,
    windowsHide: true,
    env: buildSafeEnv(install),
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stderr.pipe(process.stderr)
  const pendingApprovals = new Set<unknown>()
  const rejectedServerRequests = new Set<unknown>()

  const stop = (error: unknown): void => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Guard error.'}\n`)
    child.kill()
    process.exitCode = 1
  }

  process.stdin.setEncoding('utf8').on(
    'data',
    createLineSplitter((line) => {
      if (process.exitCode) return
      try {
        const parsed: unknown = JSON.parse(line)
        if (!isRecord(parsed)) throw new Error('Invalid JSON-RPC frame.')
        const decision = filterUpstreamFrame(
          parsed,
          install,
          pendingApprovals,
          rejectedServerRequests,
        )
        if (decision.reply) process.stdout.write(encodeJsonLine(decision.reply))
        if (decision.forward) child.stdin.write(encodeJsonLine(decision.forward))
      } catch (error) {
        stop(error)
      }
    }),
  )

  child.stdout.setEncoding('utf8').on(
    'data',
    createLineSplitter((line) => {
      if (process.exitCode) return
      try {
        const parsed: unknown = JSON.parse(line)
        if (!isRecord(parsed)) throw new Error('Invalid child JSON-RPC frame.')
        const decision = filterDownstreamFrame(
          parsed,
          install,
          pendingApprovals,
          rejectedServerRequests,
        )
        if (decision.reply) child.stdin.write(encodeJsonLine(decision.reply))
        if (decision.forward) process.stdout.write(encodeJsonLine(decision.forward))
      } catch (error) {
        stop(error)
      }
    }),
  )

  process.stdin.on('end', () => child.stdin.end())
  child.on('error', stop)
  child.on('exit', (code) => process.exit(code ?? 1))
  process.on('exit', () => child.kill())
}

const main = async (): Promise<void> => {
  const argv = process.argv.slice(2)
  if (argv[0] !== '--installation' || !argv[1]) {
    throw new Error('Missing --installation manifest path.')
  }
  const install = await readInstallationFile(argv[1])
  await verifyIntegrity(install)
  const args = argv.slice(2)
  if (args.includes('--version') || args.includes('-V')) {
    const child = spawn(install.codex, ['--version'], { stdio: 'inherit', windowsHide: true })
    child.on('exit', (code) => process.exit(code ?? 1))
    return
  }
  if (args.includes('--help')) {
    process.stdout.write(`Gather Agent isolated Codex guard (${install.mode})\n`)
    return
  }
  if (args[0] === 'mcp' && args[1] === 'list') {
    process.stdout.write('[]\n')
    return
  }
  if (args[0] !== 'app-server') {
    throw new Error('Only app-server is supported by the Gather Agent guard.')
  }
  runAppServer(install)
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  await main()
}

export {
  buildLockedParams,
  filterDownstreamFrame,
  filterUpstreamFrame,
  isSupervisedT3Policy,
  sanitizeApprovalParams,
}
export type { GuardDecision }
