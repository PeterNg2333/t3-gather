import { execFile } from 'node:child_process'
import type { T3ErrorCode, T3RunOptions } from './types.ts'

const runT3 = ({ args, input, timeoutMs, signal }: T3RunOptions): Promise<unknown> =>
  new Promise((resolve, reject) => {
    const windows = process.platform === 'win32'
    const child = execFile(
      windows ? process.env.ComSpec || 'cmd.exe' : 't3',
      windows ? ['/d', '/c', 't3', ...args] : [...args],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024, signal },
      (error, stdout) => {
        if (error) {
          const code: T3ErrorCode = signal.aborted
            ? 'CANCELLED'
            : error.code === 2
              ? 'T3_NEEDS_INPUT'
              : 'T3_UNAVAILABLE'
          return reject(new Error(code))
        }
        try {
          resolve(JSON.parse(stdout) as unknown)
        } catch {
          reject(new Error('T3_INCOMPLETE'))
        }
      },
    )
    child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') reject(new Error('T3_UNAVAILABLE'))
    })
    child.stdin?.end(input)
  })

export { runT3 }
