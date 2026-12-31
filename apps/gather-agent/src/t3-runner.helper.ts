import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { isRecord } from './json.helper.ts'
import type {
  AgentMode,
  RelayStatusState,
  T3ThreadMatch,
  T3Transport,
  T3TurnAnswer,
} from './types.ts'

const CLI_TIMEOUT_MS = 120_000
const POLL_MS = 1_500
const HARD_TERMINAL_ERRORS = new Set(['failed', 'interrupted', 'cancelled'])

const execT3Raw = (
  args: readonly string[],
  message = '',
  cwd?: string,
): Promise<{ stdout: string; stderr: string; code: number }> =>
  new Promise((resolvePromise, rejectPromise) => {
    const windows = process.platform === 'win32'
    const child = execFile(
      windows ? process.env.ComSpec || 'cmd.exe' : 't3',
      windows ? ['/d', '/c', 't3', ...args] : [...args],
      {
        cwd,
        timeout: CLI_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error && !stdout.trim() && !stderr.trim()) {
          rejectPromise(new Error(error.message || 'T3 CLI failed.'))
          return
        }
        const code =
          error && typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === 'number'
            ? Number((error as { code?: number }).code)
            : error
              ? 1
              : 0
        resolvePromise({ stdout: stdout.trim(), stderr: stderr.trim(), code })
      },
    )
    child.stdin?.on('error', () => undefined)
    child.stdin?.end(message)
  })

const callT3Json = async (
  args: readonly string[],
  message = '',
  cwd?: string,
): Promise<unknown> => {
  const { stdout, stderr, code } = await execT3Raw(args, message, cwd)
  if (!stdout) {
    throw new Error(stderr || `T3 CLI exited with status ${code}.`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(stdout)
  } catch {
    throw new Error(stderr || stdout || 'Invalid T3 JSON response.')
  }
  if (code !== 0) {
    if (isRecord(parsed) && typeof parsed.error === 'string') {
      throw new Error(parsed.error)
    }
    throw new Error(stderr || `T3 CLI failed (${code}).`)
  }
  return parsed
}

const parseThreadId = (value: unknown): { threadId: string } => {
  if (!isRecord(value) || typeof value.threadId !== 'string') {
    throw new Error('Unexpected T3 conversation response.')
  }
  return { threadId: value.threadId }
}

const parseThreadList = (value: unknown): T3ThreadMatch[] => {
  const list = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.threads)
      ? value.threads
      : []
  const matches: T3ThreadMatch[] = []
  for (const item of list) {
    if (!isRecord(item) || typeof item.threadId !== 'string') continue
    matches.push({
      threadId: item.threadId,
      title: typeof item.title === 'string' ? item.title : undefined,
      providerInstanceId:
        typeof item.providerInstanceId === 'string' ? item.providerInstanceId : undefined,
      model: typeof item.model === 'string' ? item.model : undefined,
      runtimeMode: typeof item.runtimeMode === 'string' ? item.runtimeMode : undefined,
    })
  }
  return matches
}

const extractProjectIdFromOutput = (text: string): string | undefined => {
  const patterns = [
    /(?:Added|Restored) project\s+([A-Za-z0-9:_-]+)\b/,
    /project\s+([A-Za-z0-9:_-]+)\s+already exists/i,
    /projectId['":\s]+([A-Za-z0-9:_-]+)/i,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match?.[1]) return match[1]
  }
  return undefined
}

const ensureT3Project = async (folder: string, title?: string): Promise<string | undefined> => {
  const args = ['project', 'add', ...(title ? ['--title', title] : []), folder]
  const addResult = await execT3Raw(args)
  const combined = `${addResult.stdout}\n${addResult.stderr}`
  const parsed = extractProjectIdFromOutput(combined)
  if (parsed) return parsed
  try {
    const listed = await callT3Json(['thread', 'list', '--json', '--project', folder])
    const items = Array.isArray(listed)
      ? listed
      : isRecord(listed) && Array.isArray(listed.threads)
        ? listed.threads
        : []
    const first = items.find((entry) => isRecord(entry) && typeof entry.projectId === 'string')
    if (isRecord(first) && typeof first.projectId === 'string') return first.projectId
    if (isRecord(listed) && typeof listed.projectId === 'string') return listed.projectId
  } catch {
    return undefined
  }
  return undefined
}

interface PollOutcome {
  readonly answer?: T3TurnAnswer
  readonly waitingApproval?: boolean
  readonly link?: string
}

const evaluateThreadSnapshot = ({
  payload,
  marker,
  providerId,
  model,
  mode,
}: {
  payload: unknown
  marker: string
  providerId: string
  model: string
  mode: AgentMode
}): PollOutcome => {
  if (!isRecord(payload) || !isRecord(payload.thread) || !Array.isArray(payload.messages)) {
    return {}
  }
  const thread = payload.thread
  if (thread.providerInstanceId !== providerId || thread.model !== model) {
    throw new Error('The T3 thread provider or model changed. Refusing to continue.')
  }
  if (mode === 'supervised' && thread.runtimeMode !== 'approval-required') {
    throw new Error(
      `Refused: thread runtimeMode is "${String(thread.runtimeMode)}" instead of "approval-required".`,
    )
  }
  const link = typeof thread.link === 'string' ? thread.link : undefined
  const messages = payload.messages.filter(isRecord)
  const users = messages.filter(
    (item) =>
      item.role === 'user' && typeof item.text === 'string' && item.text.startsWith(`${marker}\n`),
  )
  if (users.length > 1) {
    throw new Error('Duplicate T3 request markers require operator attention.')
  }
  const matchedUser = users[0]
  const answer = matchedUser
    ? [...messages]
        .reverse()
        .find(
          (item) =>
            item.role === 'assistant' &&
            item.runId === matchedUser.runId &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0,
        )
    : undefined
  if (
    answer &&
    typeof answer.text === 'string' &&
    thread.status === 'completed' &&
    !thread.activeRunId
  ) {
    return {
      answer: {
        text: answer.text.trim(),
        ...(link ? { link } : {}),
      },
    }
  }
  const isWaiting = thread.status === 'waiting' || thread.waitingForInput === true
  if (isWaiting) {
    if (mode === 'read-only') {
      throw new Error('The read-only T3 turn entered a waiting state unexpectedly.')
    }
    return { waitingApproval: true, ...(link ? { link } : {}) }
  }
  if (typeof thread.status === 'string' && HARD_TERMINAL_ERRORS.has(thread.status)) {
    const reason = typeof payload.error === 'string' ? payload.error : thread.status
    throw new Error(`The T3 turn failed: ${reason}`)
  }
  return { ...(link ? { link } : {}) }
}

const createT3Transport = ({ project }: { project: string }): T3Transport => ({
  start: async ({ title, providerId, model, text }) =>
    parseThreadId(
      await callT3Json(
        [
          'thread',
          'start',
          '--json',
          '--title',
          title,
          '--provider',
          providerId,
          '--model',
          model,
          project,
          '-',
        ],
        text,
      ),
    ),
  send: async ({ threadId, text }) =>
    parseThreadId(await callT3Json(['thread', 'send', '--json', threadId, '-'], text)),
  find: async ({ title, providerId, model }) =>
    parseThreadList(await callT3Json(['thread', 'list', '--json', '--project', project])).filter(
      (thread) =>
        thread.title === title &&
        thread.providerInstanceId === providerId &&
        thread.model === model,
    ),
  result: async ({ threadId, marker, providerId, model, mode, signal, timeoutMs, onStatus }) => {
    const deadline = Date.now() + timeoutMs
    let lastState: RelayStatusState | null = null
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new Error('CANCELLED')
      const payload = await callT3Json(['thread', 'show', '--json', '--messages', '250', threadId])
      const outcome = evaluateThreadSnapshot({ payload, marker, providerId, model, mode })
      if (outcome.answer) return outcome.answer
      if (outcome.waitingApproval && lastState !== 'waiting_approval') {
        lastState = 'waiting_approval'
        onStatus?.(
          'waiting_approval',
          'Waiting for host approval in T3 Code before executing an action.',
        )
      } else if (!outcome.waitingApproval && lastState === 'waiting_approval') {
        lastState = 'running'
        onStatus?.('running', 'Host responded. Resuming execution in isolated sandbox.')
      }
      await delay(POLL_MS, undefined, signal ? { signal } : undefined)
    }
    throw new Error(
      lastState === 'waiting_approval'
        ? 'Timed out waiting for host approval in T3 Code.'
        : 'T3 result timed out. Retry the same requestId to recover it.',
    )
  },
})

export { createT3Transport, ensureT3Project, evaluateThreadSnapshot, extractProjectIdFromOutput }
