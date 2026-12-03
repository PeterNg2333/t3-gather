import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const projectPath = fileURLToPath(new URL('../../', import.meta.url))
export function callT3(args, message = '') {
  return new Promise((resolve, reject) => {
    const windows = process.platform === 'win32'
    const child = execFile(windows ? process.env.ComSpec || 'cmd.exe' : 't3', windows ? ['/d', '/c', 't3', ...args] : args,
      { timeout: 30000, windowsHide: true, cwd: projectPath, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => {
        try { const value = JSON.parse(stdout); if (error) reject(new Error(value.error ?? 'T3 command failed.')); else resolve(value) }
        catch { reject(error || new Error('Invalid T3 response.')) }
      })
    child.stdin.on('error', () => {})
    child.stdin.end(message)
  })
}

export function createT3Client({ timeoutMs = 180000 } = {}) {
  return {
    start: ({ title, providerId, model, text }) => callT3(['thread', 'start', '--json', '--title', title, '--provider', providerId, '--model', model, '.', '-'], text),
    send: ({ threadId, text }) => callT3(['thread', 'send', '--json', threadId, '-'], text),
    async find({ title, providerId, model }) {
      return (await callT3(['thread', 'list', '--json', '--project', '.']))
        .filter(thread => thread.title === title && thread.providerInstanceId === providerId && thread.model === model)
    },
    async result({ threadId, marker, providerId, model }) {
      const deadline = Date.now() + timeoutMs
      while (Date.now() < deadline) {
        const { thread, messages, error } = await callT3(['thread', 'show', '--json', '--messages', '250', threadId])
        if (thread.providerInstanceId !== providerId || thread.model !== model) throw new Error('The T3 thread provider changed. Refusing to continue.')
        const users = messages.filter(item => item.role === 'user' && item.text.startsWith(marker + '\n'))
        if (users.length > 1) throw new Error('Duplicate T3 request markers require operator attention.')
        const answer = users.length && messages.findLast(item => item.role === 'assistant' && item.runId === users[0].runId && item.text.trim())
        if (answer && thread.status === 'completed' && !thread.activeRunId) return { text: answer.text.trim(), link: thread.link }
        if (['failed', 'interrupted', 'waiting'].includes(thread.status)) throw new Error('The T3 turn needs attention: ' + (error ?? thread.status))
        await delay(1500)
      }
      throw new Error('T3 result timed out. The request remains saved; retry the same requestId to recover it.')
    },
  }
}
