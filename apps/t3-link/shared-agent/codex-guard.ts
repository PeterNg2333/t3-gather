import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { createInterface } from 'node:readline'
import { isRecord } from '../json.helper.ts'
import { digest, lockedParameters, readInstallation } from './isolation.helper.ts'
import type { IsolationInstallation } from './types.ts'

const BLOCKED_METHODS =
  /^(config\/.*(?:write|set)|mcpServer\/|account\/login|command\/|fs\/|process\/)/i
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

const buildSafeEnv = (install: IsolationInstallation): Record<string, string> => {
  const env: Record<string, string> = { CODEX_HOME: install.home, TZ: 'Asia/Tokyo' }
  for (const key of ENV_KEYS) {
    const value = process.env[key]
    if (value !== undefined) env[key] = value
  }
  return env
}

const writeJson = (stream: NodeJS.WritableStream, payload: unknown): void => {
  stream.write(`${JSON.stringify(payload)}\n`)
}

const verifyIntegrity = async (install: IsolationInstallation): Promise<void> => {
  for (const [filePath, expected] of Object.entries(install.integrity)) {
    if (digest(await readFile(filePath)) !== expected) {
      throw new Error('Isolation integrity check failed.')
    }
  }
}

const runAppServer = (install: IsolationInstallation): void => {
  const child = spawn(install.codex, ['app-server'], {
    cwd: install.folder,
    windowsHide: true,
    env: buildSafeEnv(install),
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stderr.pipe(process.stderr)
  const upstream = createInterface({ input: process.stdin })
  const downstream = createInterface({ input: child.stdout })
  const pendingServerRequests = new Set<unknown>()

  upstream.on('line', (line) => {
    try {
      const frame: unknown = JSON.parse(line)
      if (!isRecord(frame)) throw new Error('Invalid frame.')
      const method = typeof frame.method === 'string' ? frame.method : undefined
      if (method === 'skills/list') {
        writeJson(process.stdout, { id: frame.id, result: { data: [] } })
        return
      }
      if (method && (BLOCKED_METHODS.test(method) || method === 'thread/fork')) {
        if (frame.id !== undefined) {
          writeJson(process.stdout, {
            id: frame.id,
            error: { code: -32600, message: 'Disabled by Gather folder isolation.' },
          })
        }
        return
      }
      if (method) {
        const params = isRecord(frame.params) ? frame.params : {}
        frame.params = lockedParameters(method, params, install)
      }
      if (!method && pendingServerRequests.has(frame.id)) return
      writeJson(child.stdin, frame)
    } catch {
      child.kill()
      process.exitCode = 1
    }
  })

  downstream.on('line', (line) => {
    try {
      const frame: unknown = JSON.parse(line)
      if (!isRecord(frame)) throw new Error('Invalid frame.')
      if (typeof frame.method === 'string' && frame.id !== undefined) {
        pendingServerRequests.add(frame.id)
        writeJson(child.stdin, {
          id: frame.id,
          error: {
            code: -32600,
            message: 'Client execution and approvals are disabled in Gather.',
          },
        })
        return
      }
      process.stdout.write(`${line}\n`)
    } catch {
      child.kill()
      process.exitCode = 1
    }
  })

  upstream.on('close', () => child.stdin.end())
  child.on('error', (error) => {
    process.stderr.write(`${error.message}\n`)
    process.exit(1)
  })
  child.on('exit', (code) => process.exit(code ?? 1))
  process.on('exit', () => child.kill())
}

const main = async (): Promise<void> => {
  const argv = process.argv.slice(2)
  if (argv[0] !== '--installation' || !argv[1]) throw new Error('Missing isolation installation.')
  const install = await readInstallation(dirname(argv[1]))
  await verifyIntegrity(install)
  const args = argv.slice(2)
  if (args.includes('--version') || args.includes('-V')) {
    const child = spawn(install.codex, ['--version'], { stdio: 'inherit', windowsHide: true })
    child.on('exit', (code) => process.exit(code ?? 1))
    return
  }
  if (args.includes('--help')) {
    process.stdout.write('Gather isolated native Codex app-server\n')
    return
  }
  if (args[0] === 'mcp' && args[1] === 'list') {
    process.stdout.write('[]\n')
    return
  }
  if (args[0] !== 'app-server') {
    throw new Error('Only app-server is supported by the isolated Codex launcher.')
  }
  runAppServer(install)
}

await main()
