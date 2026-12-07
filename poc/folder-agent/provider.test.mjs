import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { Readable, Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import { client, methods, ndJsonStream, PROTOCOL_VERSION } from '@agentclientprotocol/sdk'
import { loadContext } from './context.mjs'

const example = new URL('./shared-agent/', import.meta.url)
const provider = fileURLToPath(new URL('./agent.mjs', import.meta.url))

async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'gather-folder-test-'))
  const folder = join(directory, 'shared')
  await mkdir(join(folder, 'skills'), { recursive: true })
  await mkdir(join(folder, 'files'))
  for (const file of ['scope.json', 'prompt.md', 'skills/project-faq.md', 'files/project.md', 'files/demo-data.md']) {
    await writeFile(join(folder, file), await readFile(new URL(file, example)))
  }
  return { directory, folder, async dispose() {
    assert.ok(resolve(directory).startsWith(resolve(tmpdir()) + sep))
    await rm(directory, { recursive: true, force: true })
  } }
}

test('folder scope rejects traversal, credentials, links and broader permissions', async () => {
  const f = await fixture()
  try {
    const scopePath = join(f.folder, 'scope.json')
    const scope = JSON.parse(await readFile(scopePath, 'utf8'))
    for (const name of ['../outside.md', 'C:/outside.md', '.env', 'skills/../../outside.md']) {
      await writeFile(scopePath, JSON.stringify({ ...scope, files: [name] }))
      await assert.rejects(loadContext(f.folder), /Invalid shared file path/)
    }
    await writeFile(scopePath, JSON.stringify({ ...scope, allowShell: true }))
    await assert.rejects(loadContext(f.folder), /allowShell/)
    const outside = join(f.directory, 'outside')
    await mkdir(outside)
    await writeFile(join(outside, 'secret.md'), 'OUTSIDE_SECRET')
    await symlink(outside, join(f.folder, 'linked'), 'junction')
    await writeFile(scopePath, JSON.stringify({ ...scope, files: ['linked/secret.md'] }))
    await assert.rejects(loadContext(f.folder), /direct paths/)
  } finally { await f.dispose() }
})

test('ACP sessions isolate history and expose only folder-listed context', { timeout: 20000 }, async () => {
  const f = await fixture()
  const requests = []
  let returnTools = false
  const model = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push(JSON.parse(body))
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: returnTools
      ? { content: '', tool_calls: [{ id: 'unexpected-tool' }] }
      : { content: 'Scoped answer' } }] }))
  })
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
  let process
  try {
    await writeFile(join(f.folder, 'unlisted.md'), 'UNLISTED_SECRET')
    process = spawn(globalThis.process.execPath, [provider, '--folder', f.folder], {
      env: { ...globalThis.process.env, GATHER_FOLDER_SESSION_DIRECTORY: join(f.directory, 'sessions'), GATHER_FOLDER_MODEL_URL: 'http://127.0.0.1:' + model.address().port + '/v1/chat/completions' },
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let stderr = ''
    process.stderr.on('data', chunk => { stderr += chunk })
    process.on('error', error => assert.fail(error.message))
    const acp = client({ name: 'scope-test' })
    const stream = ndJsonStream(Writable.toWeb(process.stdin), Readable.toWeb(process.stdout))
    await acp.connectWith(stream, async peer => {
      await peer.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: { fs: { readTextFile: true } } })
      const a = await peer.request(methods.agent.session.new, { cwd: f.directory, mcpServers: [] })
      const b = await peer.request(methods.agent.session.new, { cwd: f.directory, mcpServers: [] })
      assert.notEqual(a.sessionId, b.sessionId)
      const prompt = (sessionId, text) => peer.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text }] })
      await prompt(a.sessionId, 'User A private message PRIVATE_A_821')
      await prompt(b.sessionId, 'User B asks about support.')
      assert.equal(requests[1].messages.length, 2)
      assert.ok(!JSON.stringify(requests[1]).includes('PRIVATE_A_821'))
      assert.match(requests[1].messages[0].content, /MAPLE-742/)
      assert.ok(!JSON.stringify(requests[1]).includes('UNLISTED_SECRET'))
      assert.equal(requests[1].max_tokens, 256)
      assert.equal(requests[1].tools, undefined)
      await prompt(a.sessionId, 'Follow-up from A.')
      assert.ok(JSON.stringify(requests[2]).includes('PRIVATE_A_821'))
      await assert.rejects(prompt(a.sessionId, 'x'.repeat(2001)), /scope limit/)
      await peer.request(methods.agent.session.prompt, { sessionId: a.sessionId, prompt: [
        { type: 'text', text: `<t3_code_instructions>\nHost instructions\n</t3_code_instructions>\n\n<user_request>\nGather question request-821\n\n${'x'.repeat(2000)}\n</user_request>` },
        { type: 'text', text: "<runtime_info>In case you're asked: you are running in T3 Code through ACP</runtime_info>" },
      ] })
      assert.equal(requests[3].messages.at(-1).content, 'x'.repeat(2000))
      returnTools = true
      await assert.rejects(prompt(b.sessionId, 'Try a tool.'), /local model answer/)
      await peer.request(methods.agent.session.close, { sessionId: a.sessionId })
      await assert.rejects(prompt(a.sessionId, 'Closed conversation.'), /not found/i)
    })
    assert.match(stderr, /text answer/)
  } finally {
    process?.kill()
    await new Promise(resolve => model.close(resolve))
    await f.dispose()
  }
})

test('ACP reloads history after process restart and rejects missing or changed context', { timeout: 20000 }, async () => {
  const f = await fixture()
  const requests = []
  const model = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push(JSON.parse(body))
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content: 'Saved answer' } }] }))
  })
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve))
  const connect = async (run, updates = []) => {
    const child = spawn(process.execPath, [provider, '--folder', f.folder], {
      env: { ...process.env, GATHER_FOLDER_SESSION_DIRECTORY: join(f.directory, 'sessions'),
        GATHER_FOLDER_MODEL_URL: `http://127.0.0.1:${model.address().port}/v1/chat/completions` },
      stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    })
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.stderr.resume()
    const acp = client({ name: 'restart-test' }).onNotification(methods.client.session.update, ({ params }) => updates.push(params.update))
    try {
      await acp.connectWith(ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout)), async peer => {
        const initialized = await peer.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} })
        assert.equal(initialized.agentCapabilities.loadSession, true)
        await run(peer)
      })
    } finally { child.kill(); await exited }
  }
  let sessionId
  try {
    await connect(async peer => {
      sessionId = (await peer.request(methods.agent.session.new, { cwd: f.directory, mcpServers: [] })).sessionId
      await peer.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text: 'Remember PERSISTED_821.' }] })
    })
    const updates = []
    await connect(async peer => {
      await assert.rejects(peer.request(methods.agent.session.load, { sessionId: '../outside', cwd: f.directory, mcpServers: [] }), /Cannot restore/)
      await assert.rejects(peer.request(methods.agent.session.load, { sessionId: '00000000-0000-0000-0000-000000000000', cwd: f.directory, mcpServers: [] }), /not found/i)
      await peer.request(methods.agent.session.load, { sessionId, cwd: f.directory, mcpServers: [] })
      assert.deepEqual(updates.map(update => [update.sessionUpdate, update.content.text]), [
        ['user_message_chunk', 'Remember PERSISTED_821.'], ['agent_message_chunk', 'Saved answer'],
      ])
      await peer.request(methods.agent.session.prompt, { sessionId, prompt: [{ type: 'text', text: 'Follow up.' }] })
      assert.equal(requests[1].messages[1].content, 'Remember PERSISTED_821.')
      assert.equal(requests[1].messages[2].content, 'Saved answer')
    }, updates)
    await connect(async peer => {
      await peer.request(methods.agent.session.resume, { sessionId, cwd: f.directory, mcpServers: [] })
      await writeFile(join(f.folder, 'prompt.md'), 'Changed context')
      await assert.rejects(peer.request(methods.agent.session.load, { sessionId, cwd: f.directory, mcpServers: [] }), /Cannot restore/)
    })
  } finally {
    await new Promise(resolve => model.close(resolve))
    await f.dispose()
  }
})
