import { execFile } from 'node:child_process'

const askT3 = (text, requestId, { threadId }, signal) =>
  new Promise((resolve, reject) => {
    if (!threadId || !/^[a-zA-Z0-9:_-]{1,128}$/.test(threadId))
      return reject(new Error('NOT_CONFIGURED'))
    const args = ['thread', 'send', '--json', '--wait', threadId, '-']
    const windows = process.platform === 'win32'
    const child = execFile(
      windows ? process.env.ComSpec || 'cmd.exe' : 't3',
      windows ? ['/d', '/c', 't3', ...args] : args,
      { timeout: 110000, windowsHide: true, maxBuffer: 1024 * 1024, signal },
      (error, stdout) => {
        if (error) return reject(new Error(signal.aborted ? 'CANCELLED' : 'T3_UNAVAILABLE'))
        try {
          const result = JSON.parse(stdout)
          if (
            result.threadId !== threadId ||
            result.status !== 'completed' ||
            typeof result.reply !== 'string' ||
            !result.reply.trim()
          )
            throw new Error('T3_INCOMPLETE')
          resolve({ text: result.reply.trim(), provider: 'local-t3' })
        } catch {
          reject(new Error('T3_INCOMPLETE'))
        }
      },
    )
    child.stdin.on('error', () => reject(new Error('T3_UNAVAILABLE')))
    child.stdin.end(`Gather question ${requestId}\n\n${text}`)
  })

export { askT3 }
