import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createLinkServer } from '../http.host.ts'
import { loadContext } from '../shared-agent/context.helper.ts'
import { lockedParameters } from '../shared-agent/isolation.helper.ts'
import { SharedAgentService } from '../shared-agent/shared-agent.service.ts'
import type { IsolationInstallation, SharedT3Transport } from '../shared-agent/types.ts'

const ORIGIN = 'http://localhost:5173'

const makeSampleFolder = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), 'gather-shared-agent-'))
  await mkdir(join(dir, 'skills'), { recursive: true })
  await mkdir(join(dir, 'files'), { recursive: true })
  await writeFile(join(dir, 'prompt.md'), 'You are a test assistant.\n')
  await writeFile(join(dir, 'skills', 'faq.md'), 'Use files/info.md.\n')
  await writeFile(join(dir, 'files', 'info.md'), 'Code is MAPLE-742.\n')
  await writeFile(
    join(dir, 'scope.json'),
    JSON.stringify({
      version: 1,
      readOnly: true,
      allowShell: false,
      skills: ['skills/faq.md'],
      files: ['files/info.md'],
      maxInputChars: 500,
      maxHistoryChars: 2000,
      maxOutputTokens: 256,
      maxTurns: 3,
    }),
  )
  return dir
}

const makeFakeTransport = (): {
  transport: SharedT3Transport
  starts: number
  sends: number
} => {
  let threadCounter = 0
  const state = { starts: 0, sends: 0 }
  const answers = new Map<string, string>()
  const transport: SharedT3Transport = {
    async start({ text }) {
      state.starts += 1
      const threadId = `thread-${++threadCounter}`
      answers.set(threadId, `reply:${text.slice(-24)}`)
      return { threadId }
    },
    async send({ threadId, text }) {
      state.sends += 1
      answers.set(threadId, `followup:${text.slice(-24)}`)
      return { threadId }
    },
    async find() {
      return []
    },
    async result({ threadId }) {
      return { text: answers.get(threadId) ?? 'ok', link: `t3://${threadId}` }
    },
  }
  return {
    transport,
    get starts() {
      return state.starts
    },
    get sends() {
      return state.sends
    },
  }
}

test('loadContext loads listed files and rejects traversal, forbidden names, and symlinks', async () => {
  const dir = await makeSampleFolder()
  try {
    const context = await loadContext(dir)
    assert.ok(context.systemPrompt.includes('MAPLE-742'))

    await writeFile(
      join(dir, 'scope.json'),
      JSON.stringify({
        version: 1,
        readOnly: true,
        allowShell: false,
        skills: [],
        files: ['../secret.txt'],
        maxInputChars: 500,
        maxHistoryChars: 2000,
        maxOutputTokens: 256,
        maxTurns: 3,
      }),
    )
    await assert.rejects(loadContext(dir), /Invalid shared file path/)

    await writeFile(
      join(dir, 'scope.json'),
      JSON.stringify({
        version: 1,
        readOnly: true,
        allowShell: false,
        skills: [],
        files: ['.env.local'],
        maxInputChars: 500,
        maxHistoryChars: 2000,
        maxOutputTokens: 256,
        maxTurns: 3,
      }),
    )
    await assert.rejects(loadContext(dir), /Invalid shared file path/)

    const outside = await mkdtemp(join(tmpdir(), 'gather-outside-'))
    try {
      await writeFile(join(outside, 'leak.md'), 'SECRET')
      await symlink(join(outside, 'leak.md'), join(dir, 'files', 'link.md')).catch(() => undefined)
      await writeFile(
        join(dir, 'scope.json'),
        JSON.stringify({
          version: 1,
          readOnly: true,
          allowShell: false,
          skills: [],
          files: ['files/link.md'],
          maxInputChars: 500,
          maxHistoryChars: 2000,
          maxOutputTokens: 256,
          maxTurns: 3,
        }),
      )
      await assert.rejects(loadContext(dir))
    } finally {
      await rm(outside, { recursive: true, force: true })
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('lockedParameters removes T3 privilege overrides and forces gather profile', () => {
  const install: IsolationInstallation = {
    version: 1,
    platform: 'win32',
    providerId: 'gather-codex-isolated',
    folder: 'C:\\safe',
    home: 'C:\\home',
    codex: 'C:\\codex.exe',
    launcher: 'C:\\launcher.cmd',
    t3SettingsPath: 'C:\\settings.json',
    contextHash: 'abc',
    integrity: {},
  }
  const locked = lockedParameters(
    'thread/start',
    {
      cwd: 'C:\\Windows',
      sandbox: 'danger-full-access',
      dynamicTools: [{ name: 'shell' }],
      mcpServers: [{ name: 'evil' }],
      model: 'gpt-6.1-sol',
    },
    install,
  )
  assert.equal(locked.cwd, 'C:\\safe')
  assert.equal(locked.approvalPolicy, 'never')
  assert.equal(locked.sandbox, undefined)
  assert.equal(locked.dynamicTools, undefined)
  assert.equal(locked.mcpServers, undefined)
  assert.equal(locked.model, 'gpt-6.1-sol')
})

test('SharedAgentService persists conversations, isolates callers, deduplicates requests, and enforces rate limits', async () => {
  const dir = await makeSampleFolder()
  const stateDir = await mkdtemp(join(tmpdir(), 'gather-shared-state-'))
  const fake = makeFakeTransport()
  let now = 1000
  const service = new SharedAgentService(
    {
      folder: dir,
      providerId: 'gather-codex-isolated',
      model: 'gpt-6.1-sol',
      stateDirectory: stateDir,
      maxRequestsPerMinute: 4,
      maxRequestsPerDay: 10,
    },
    {
      transport: fake.transport,
      verify: async () => undefined,
      now: () => now,
    },
  )
  try {
    const controller = new AbortController()
    const first = await service.ask(
      { callerUid: 'alice', conversationId: 'conv-1', requestId: 'req-1', question: 'First?' },
      controller.signal,
    )
    const repeat = await service.ask(
      { callerUid: 'alice', conversationId: 'conv-1', requestId: 'req-1', question: 'First?' },
      controller.signal,
    )
    assert.equal(first.threadId, repeat.threadId)
    assert.equal(fake.starts, 1)
    assert.equal(fake.sends, 0)

    const second = await service.ask(
      { callerUid: 'alice', conversationId: 'conv-1', requestId: 'req-2', question: 'Follow up?' },
      controller.signal,
    )
    assert.equal(second.threadId, first.threadId)
    assert.equal(fake.sends, 1)

    const otherCaller = await service.ask(
      { callerUid: 'bob', conversationId: 'conv-1', requestId: 'req-1', question: 'Hello?' },
      controller.signal,
    )
    assert.notEqual(otherCaller.threadId, first.threadId)
    assert.equal(fake.starts, 2)

    await assert.rejects(
      service.ask(
        { callerUid: 'alice', conversationId: 'conv-1', requestId: 'req-1', question: 'Mutated?' },
        controller.signal,
      ),
      /REQUEST_CONFLICT/,
    )

    now += 10
    await assert.rejects(
      service.ask(
        { callerUid: 'alice', conversationId: 'conv-1', requestId: 'req-5', question: 'Quota?' },
        controller.signal,
      ),
      /RATE_LIMITED/,
    )
  } finally {
    service.close()
    await rm(dir, { recursive: true, force: true })
    await rm(stateDir, { recursive: true, force: true })
  }
})

test('HTTP host exposes /shared-agent/config and /shared-agent/ask with origin checks', async () => {
  const dir = await makeSampleFolder()
  const stateDir = await mkdtemp(join(tmpdir(), 'gather-shared-http-'))
  const fake = makeFakeTransport()
  const sharedAgent = new SharedAgentService(
    {
      folder: dir,
      providerId: 'gather-codex-isolated',
      model: 'gpt-6.1-sol',
      stateDirectory: stateDir,
      maxRequestsPerMinute: 10,
      maxRequestsPerDay: 50,
    },
    { transport: fake.transport, verify: async () => undefined },
  )
  const server = createLinkServer({
    connection: { sample: async () => ({ active: false, at: Date.now() }) },
    sharedAgent,
    address: { hostname: '127.0.0.1', port: 0 },
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  const base = `http://127.0.0.1:${port}`
  const hostServer = createLinkServer({
    connection: { sample: async () => ({ active: false, at: Date.now() }) },
    sharedAgent,
    address: { hostname: '127.0.0.1', port },
  })
  server.close()
  await new Promise<void>((resolve) => hostServer.listen(port, '127.0.0.1', resolve))
  try {
    const blocked = await fetch(`${base}/shared-agent/config`, {
      headers: { Origin: 'https://evil.example' },
    })
    assert.equal(blocked.status, 403)

    const config = await fetch(`${base}/shared-agent/config`, {
      headers: { Origin: ORIGIN },
    })
    assert.equal(config.status, 200)
    assert.deepEqual(await config.json(), {
      enabled: true,
      providerId: 'gather-codex-isolated',
      model: 'gpt-6.1-sol',
    })

    const asked = await fetch(`${base}/shared-agent/ask`, {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callerUid: 'teammate-1',
        conversationId: 'conv-http',
        requestId: 'req-http-1',
        question: 'What is the demo code?',
      }),
    })
    assert.equal(asked.status, 200)
    const body = (await asked.json()) as { text: string; scopeEnforcement: string }
    assert.equal(body.scopeEnforcement, 'os-read-only')
    assert.ok(body.text.includes('reply:'))
  } finally {
    hostServer.close()
    sharedAgent.close()
    await rm(dir, { recursive: true, force: true })
    await rm(stateDir, { recursive: true, force: true })
  }
})
