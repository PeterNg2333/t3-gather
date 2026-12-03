import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { dirname } from 'node:path'
import { digest, lockedParameters, readInstallation } from './isolation.mjs'

const argv = process.argv.slice(2)
if (argv[0] !== '--installation' || !argv[1]) throw new Error('Missing isolation installation.')
const install = await readInstallation(dirname(argv[1]))
for (const [path, expected] of Object.entries(install.integrity)) {
  if (digest(await readFile(path)) !== expected) throw new Error('Isolation integrity check failed.')
}
const args = argv.slice(2)
if (args.includes('--version') || args.includes('-V')) {
  const child = spawn(install.codex, ['--version'], { stdio: 'inherit', windowsHide: true })
  child.on('exit', code => process.exit(code ?? 1))
} else if (args.includes('--help')) {
  process.stdout.write('Gather isolated native Codex app-server\n')
} else if (args[0] === 'mcp' && args[1] === 'list') {
  process.stdout.write('[]\n')
} else {
  if (args[0] !== 'app-server') throw new Error('Only app-server is supported by the isolated Codex launcher.')
  const child = spawn(install.codex, ['app-server'], {
    cwd: install.folder, windowsHide: true,
    // Keep provider bootstrap credentials, hooks and config out of the tool environment.
    env: Object.fromEntries(Object.entries({ SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR,
      PATH: process.env.PATH, TEMP: process.env.TEMP, TMP: process.env.TMP, USERPROFILE: process.env.USERPROFILE,
      LOCALAPPDATA: process.env.LOCALAPPDATA, APPDATA: process.env.APPDATA, COMSPEC: process.env.COMSPEC,
      CODEX_HOME: install.home, TZ: 'Asia/Tokyo' }).filter(([, value]) => value !== undefined)),
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  child.stderr.pipe(process.stderr)
  const upstream = createInterface({ input: process.stdin })
  const downstream = createInterface({ input: child.stdout })
  const pendingServerRequests = new Set()
  const blocked = /^(config\/.*(?:write|set)|mcpServer\/|account\/login|command\/|fs\/|process\/)/i
  upstream.on('line', line => {
    try {
      const frame = JSON.parse(line)
      if (frame.method === 'skills/list') {
        process.stdout.write(JSON.stringify({ id: frame.id, result: { data: [] } }) + '\n')
        return
      }
      if (frame.method && (blocked.test(frame.method) || frame.method === 'thread/fork')) {
        if (frame.id !== undefined) process.stdout.write(JSON.stringify({ id: frame.id, error: { code: -32600, message: 'Disabled by Gather folder isolation.' } }) + '\n')
        return
      }
      if (frame.method) frame.params = lockedParameters(frame.method, frame.params ?? {}, install)
      // Never forward approvals for privilege escalation, dynamic tools or other client execution.
      if (!frame.method && pendingServerRequests.has(frame.id)) return
      child.stdin.write(JSON.stringify(frame) + '\n')
    } catch { child.kill(); process.exitCode = 1 }
  })
  downstream.on('line', line => {
    try {
      const frame = JSON.parse(line)
      if (frame.method && frame.id !== undefined) {
        pendingServerRequests.add(frame.id)
        child.stdin.write(JSON.stringify({ id: frame.id, error: { code: -32600, message: 'Client execution and approvals are disabled in Gather.' } }) + '\n')
        return
      }
      process.stdout.write(line + '\n')
    } catch { child.kill(); process.exitCode = 1 }
  })
  upstream.on('close', () => child.stdin.end())
  child.on('error', error => { process.stderr.write(error.message + '\n'); process.exit(1) })
  child.on('exit', code => process.exit(code ?? 1))
  process.on('exit', () => child.kill())
}
