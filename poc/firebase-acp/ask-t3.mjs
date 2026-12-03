import { execFile } from 'node:child_process'

// Use an existing local T3 conversation. Message text is sent through stdin.
export function askT3(question, requestId) {
  const threadId = process.env.GATHER_T3_THREAD_ID
  if (!threadId || !/^[a-zA-Z0-9:_-]+$/.test(threadId)) {
    throw new Error('Set GATHER_T3_THREAD_ID to an existing local T3 conversation.')
  }
  const args = ['thread', 'send', '--json', '--wait', threadId, '-']
  const windows = process.platform === 'win32'
  return new Promise((resolve, reject) => {
    const child = execFile(
      windows ? process.env.ComSpec || 'cmd.exe' : 't3',
      windows ? ['/d', '/c', 't3', ...args] : args,
      { timeout: 110000, windowsHide: true },
      (error, stdout) => {
        try {
          const result = JSON.parse(stdout)
          if (result.threadId !== threadId || result.status !== 'completed' || typeof result.reply !== 'string' || !result.reply.trim()) {
            throw new Error('The local T3 turn did not return an answer.')
          }
          resolve({ text: result.reply.trim(), threadId, provider: 'local-t3', pid: child.pid })
        } catch (parseError) {
          reject(error || parseError)
        }
      },
    )
    child.stdin.on('error', reject)
    child.stdin.end('Gather Firebase check ' + requestId + '\n\n' + question)
  })
}
