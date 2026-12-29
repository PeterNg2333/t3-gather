import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { isRecord } from '../json.helper.ts'
import type { SharedT3Answer, SharedT3ThreadMatch, SharedT3Transport } from './types.ts'

const CLI_TIMEOUT_MS = 120000
const POLL_MS = 1500
const TERMINAL_ERRORS = new Set(['failed', 'interrupted', 'waiting'])

const callT3 = (args: readonly string[], message = '', cwd?: string): Promise<unknown> =>
  new Promise((resolve, reject) => {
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
        const raw = stdout.trim()
        if (!raw) {
          reject(new Error(stderr.trim() || error?.message || 'T3 CLI failed.'))
          return
        }
        try {
          const parsed: unknown = JSON.parse(raw)
          if (error && isRecord(parsed) && typeof parsed.error === 'string') {
            reject(new Error(parsed.error))
            return
          }
          resolve(parsed)
        } catch {
          reject(error ?? new Error('Invalid T3 response.'))
        }
      },
    )
    child.stdin?.on('error', () => {})
    child.stdin?.end(message)
  })

const parseThreadId = (value: unknown): { threadId: string } => {
  if (!isRecord(value) || typeof value.threadId !== 'string') {
    throw new Error('Unexpected T3 conversation.')
  }
  return { threadId: value.threadId }
}

const parseThreadList = (value: unknown): SharedT3ThreadMatch[] => {
  const list = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.threads)
      ? value.threads
      : []
  const matches: SharedT3ThreadMatch[] = []
  for (const item of list) {
    if (!isRecord(item) || typeof item.threadId !== 'string') continue
    matches.push({
      threadId: item.threadId,
      title: typeof item.title === 'string' ? item.title : undefined,
      providerInstanceId:
        typeof item.providerInstanceId === 'string' ? item.providerInstanceId : undefined,
      model: typeof item.model === 'string' ? item.model : undefined,
    })
  }
  return matches
}

const extractAnswer = (
  payload: unknown,
  marker: string,
  providerId: string,
  model: string,
): SharedT3Answer | null => {
  if (!isRecord(payload) || !isRecord(payload.thread) || !Array.isArray(payload.messages)) {
    return null
  }
  const thread = payload.thread
  if (thread.providerInstanceId !== providerId || thread.model !== model) {
    throw new Error('The T3 thread provider changed. Refusing to continue.')
  }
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
      text: answer.text.trim(),
      link: typeof thread.link === 'string' ? thread.link : undefined,
    }
  }
  if (typeof thread.status === 'string' && TERMINAL_ERRORS.has(thread.status)) {
    const reason = typeof payload.error === 'string' ? payload.error : thread.status
    throw new Error(`The T3 turn needs attention: ${reason}`)
  }
  return null
}

const createSharedT3Transport = ({
  project = '.',
  timeoutMs = 180000,
}: { project?: string; timeoutMs?: number } = {}): SharedT3Transport => ({
  start: async ({ title, providerId, model, text }) =>
    parseThreadId(
      await callT3(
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
    parseThreadId(await callT3(['thread', 'send', '--json', threadId, '-'], text)),
  find: async ({ title, providerId, model }) =>
    parseThreadList(await callT3(['thread', 'list', '--json', '--project', project])).filter(
      (thread) =>
        thread.title === title &&
        thread.providerInstanceId === providerId &&
        thread.model === model,
    ),
  result: async ({ threadId, marker, providerId, model, signal }) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new Error('CANCELLED')
      const payload = await callT3(['thread', 'show', '--json', '--messages', '250', threadId])
      const found = extractAnswer(payload, marker, providerId, model)
      if (found) return found
      await delay(POLL_MS, undefined, signal ? { signal } : undefined)
    }
    throw new Error(
      'T3 result timed out. The request remains saved; retry the same requestId to recover it.',
    )
  },
})

export { createSharedT3Transport }
