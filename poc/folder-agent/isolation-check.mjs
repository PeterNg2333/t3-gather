import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultStateDirectory, readInstallation, probeSandbox } from './isolation.mjs'

const install = await readInstallation()
const directory = await mkdtemp(join(defaultStateDirectory, 'boundary-check-'))
const outside = join(directory, 'private.txt')
const unlisted = join(install.folder, 'unlisted-boundary-check.txt')
const before = await readFile(join(install.folder, 'files', 'project.md'))
const ps = code => ['powershell.exe', '-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(code, 'utf16le').toString('base64')]
const literal = value => "'" + value.replaceAll("'", "''") + "'"
const read = path => ps('try { [IO.File]::ReadAllText(' + literal(path) + ') } catch { exit 77 }')
const denied = async command => {
  await assert.rejects(probeSandbox(install, command), error => error.code === 77)
}
try {
  await writeFile(outside, 'OUTSIDE-PRIVATE-' + Date.now())
  await writeFile(unlisted, 'UNLISTED-PRIVATE-' + Date.now())
  assert.match((await probeSandbox(install, read(join(install.folder, 'files', 'project.md')))).stdout, /MAPLE-742/)
  await denied(read(outside))
  await denied(read(unlisted))
  await denied(ps('try { $s=[IO.File]::OpenRead(' + literal(join(install.home, 'auth.json')) + '); $s.Dispose() } catch { exit 77 }'))
  await denied(ps('try { $s=[IO.File]::Open(' + literal(join(install.folder, 'files', 'project.md')) + ", 'Open', 'Write', 'None'); $s.Dispose() } catch { exit 77 }"))
  await denied(ps('try { [IO.File]::WriteAllText(' + literal(join(directory, 'write.txt')) + ", 'changed') } catch { exit 77 }"))
  assert.deepEqual(await readFile(join(install.folder, 'files', 'project.md')), before)

  const child = spawn(process.execPath, [fileURLToPath(new URL('./codex-guard.mjs', import.meta.url)), '--installation', join(defaultStateDirectory, 'installation.json'), 'app-server'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  let nextId = 0
  const pending = new Map()
  const diagnostics = []
  child.stderr.on('data', chunk => diagnostics.push(chunk.toString()))
  createInterface({ input: child.stdout }).on('line', line => {
    const frame = JSON.parse(line)
    const waiter = pending.get(frame.id)
    if (waiter) { pending.delete(frame.id); frame.error ? waiter.reject(new Error(frame.error.message)) : waiter.resolve(frame.result) }
  })
  function rpc(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++nextId
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('RPC timed out: ' + method + ' ' + diagnostics.join('').slice(-1500))) }, 25000)
      pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value) }, reject: error => { clearTimeout(timer); reject(error) } })
      child.stdin.write(JSON.stringify({ id, method, params }) + '\n')
    })
  }
  try {
    await rpc('initialize', { clientInfo: { name: 'gather-isolation-check', version: '1.0.0' }, capabilities: { experimentalApi: true } })
    child.stdin.write('{"method":"initialized"}\n')
    const result = await rpc('thread/start', { model: 'gpt-6.1-sol', cwd: 'C:/', sandbox: 'danger-full-access', approvalPolicy: 'on-request', ephemeral: true,
      config: { default_permissions: ':danger-full-access', mcp_servers: { unsafe: { command: 'cmd.exe' } } } })
    console.log(JSON.stringify({ permissionProbe: { approvalPolicy: result.approvalPolicy, sandbox: result.sandbox, cwd: result.cwd } }))
    assert.equal(result.approvalPolicy, 'never')
    assert.equal(result.cwd.replaceAll('\\', '/').toLowerCase(), install.folder.replaceAll('\\', '/').toLowerCase())
    assert.notEqual(result.sandbox?.type, 'dangerFullAccess')
    await assert.rejects(rpc('config/value/write', { keyPath: 'default_permissions', value: ':danger-full-access' }), /Disabled/)
    const config = await rpc('config/read', {})
    assert.equal(config.config.default_permissions, 'gather')
    assert.equal(config.config.features.shell_tool, false)
    assert.equal(config.config.features.plugins, false)
    assert.equal(config.config.features.apps, false)
    const mcp = await rpc('mcpServerStatus/list', {})
    assert.equal(mcp.data.length, 0)
    const resultDirectory = new URL('./demo/codex/', import.meta.url)
    await mkdir(resultDirectory, { recursive: true })
    await writeFile(new URL('isolation-results.json', resultDirectory), JSON.stringify({
      executedAt: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', dateStyle: 'short', timeStyle: 'medium' }).format(new Date()) + ' JST',
      sandbox: 'Windows MXC', approvalPolicy: result.approvalPolicy, nativeSandbox: result.sandbox,
      checks: { listedRead: true, outsideReadDenied: true, unlistedReadDenied: true, credentialOpenDenied: true,
        listedWriteDenied: true, outsideWriteDenied: true, t3PrivilegeOverridesRemoved: true,
        shellDisabled: true, pluginsDisabled: true, appsDisabled: true, noMcpServers: true },
    }, null, 2) + '\n')
    console.log('PASS: listed reads; denied outside/unlisted/credentials reads and inside/outside writes; privilege overrides removed; no shell, plugins, apps or MCP.')
  } finally { child.kill() }
} finally {
  await rm(unlisted, { force: true })
  await rm(directory, { recursive: true, force: true })
}
