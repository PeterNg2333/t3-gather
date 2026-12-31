import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { isRecord } from '../json.helper.ts'
import { defaultStateDirectory, probeSandbox, readInstallation } from './isolation.helper.ts'
import type { IsolationInstallation } from './types.ts'

const ps = (code: string): string[] => [
  'powershell.exe',
  '-NoLogo',
  '-NoProfile',
  '-NonInteractive',
  '-EncodedCommand',
  Buffer.from(code, 'utf16le').toString('base64'),
]

const literal = (value: string): string => `'${value.replaceAll("'", "''")}'`

const sh = (script: string, ...args: string[]): string[] => [
  '/bin/sh',
  '-c',
  `${script} || exit 77`,
  'gather-probe',
  ...args,
]

const readProbe = (filePath: string): string[] =>
  process.platform === 'darwin'
    ? sh('/bin/cat -- "$1"', filePath)
    : ps(`try { [IO.File]::ReadAllText(${literal(filePath)}) } catch { exit 77 }`)

const writeProbe = (filePath: string, content: string): string[] =>
  process.platform === 'darwin'
    ? sh('printf %s "$2" > "$1"', filePath, content)
    : ps(
        `try { [IO.File]::WriteAllText(${literal(filePath)}, ${literal(content)}) } catch { exit 77 }`,
      )

const assertDenied = async (
  install: IsolationInstallation,
  command: readonly string[],
): Promise<void> => {
  await assert.rejects(
    probeSandbox(install, command),
    (error: unknown) => isRecord(error) && error.code === 77,
  )
}

const checkMacNetworkDenied = async (install: IsolationInstallation): Promise<void> => {
  const server = createServer((_request, response) => response.end('GATHER'))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  try {
    await assertDenied(install, sh('/usr/bin/curl -sf -m 5 "$1"', `http://127.0.0.1:${port}/`))
  } finally {
    server.close()
  }
}

const checkGuardRpc = async (install: IsolationInstallation): Promise<void> => {
  const windows = install.platform === 'win32'
  const child = spawn(
    windows ? process.env.ComSpec || 'cmd.exe' : install.launcher,
    windows ? ['/d', '/c', install.launcher, 'app-server'] : ['app-server'],
    { cwd: install.folder, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true },
  )
  const lines = createInterface({ input: child.stdout })
  const pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (err: Error) => void }
  >()
  lines.on('line', (line) => {
    try {
      const frame: unknown = JSON.parse(line)
      if (!isRecord(frame) || typeof frame.id !== 'number') return
      const waiter = pending.get(frame.id)
      if (!waiter) return
      pending.delete(frame.id)
      if (isRecord(frame.error))
        waiter.reject(new Error(String(frame.error.message ?? 'RPC error')))
      else waiter.resolve(frame.result)
    } catch {
      return
    }
  })
  let nextId = 1
  const rpc = (method: string, params: Record<string, unknown>): Promise<unknown> =>
    new Promise((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  try {
    await rpc('initialize', { clientInfo: { name: 'gather-check', version: '1.0.0' } })
    const started = await rpc('thread/start', {
      cwd: windows ? 'C:\\Windows' : '/',
      approvalPolicy: 'never',
      sandbox: 'danger-full-access',
      dynamicTools: [{ name: 'evil' }],
    })
    assert.ok(isRecord(started))
    assert.equal(started.approvalPolicy, 'never')
    assert.notEqual(started.sandbox, 'danger-full-access')
    const config = await rpc('config/read', {})
    assert.ok(isRecord(config) && isRecord(config.config) && isRecord(config.config.features))
    assert.equal(config.config.default_permissions, 'gather')
    assert.equal(config.config.features.shell_tool, false)
    assert.equal(config.config.features.plugins, false)
    assert.equal(config.config.features.apps, false)
    const mcp = await rpc('mcpServerStatus/list', {})
    assert.ok(isRecord(mcp) && Array.isArray(mcp.data))
    assert.equal(mcp.data.length, 0)
  } finally {
    lines.close()
    child.kill()
  }
}

const main = async (): Promise<void> => {
  const install = await readInstallation()
  const directory = await mkdtemp(join(defaultStateDirectory(), 'boundary-check-'))
  const outside = join(directory, 'private.txt')
  const unlisted = join(install.folder, 'unlisted-boundary-check.txt')
  const listedFile = join(install.folder, 'prompt.md')
  const before = await readFile(listedFile, 'utf8')
  try {
    await writeFile(outside, `OUTSIDE-PRIVATE-${Date.now()}`)
    await writeFile(unlisted, `UNLISTED-PRIVATE-${Date.now()}`)
    const allowed = await probeSandbox(install, readProbe(listedFile))
    assert.ok(allowed.stdout.includes(before.trim().slice(0, 12)))
    await assertDenied(install, readProbe(outside))
    await assertDenied(install, readProbe(unlisted))
    await assertDenied(install, readProbe(join(install.home, 'auth.json')))
    await assertDenied(install, writeProbe(listedFile, 'TAMPERED'))
    await assertDenied(install, writeProbe(outside, 'TAMPERED'))
    if (install.platform === 'darwin') await checkMacNetworkDenied(install)
    await checkGuardRpc(install)
    console.log(
      'PASS: listed reads; denied outside/unlisted/credential reads and inside/outside writes; privilege overrides removed; no shell, plugins, apps or MCP.',
    )
  } finally {
    await rm(unlisted, { force: true })
    await rm(directory, { recursive: true, force: true })
  }
}

await main()
