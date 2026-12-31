import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable, Writable } from 'node:stream'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  client as acpClient,
  methods as acpMethods,
  ndJsonStream,
  PROTOCOL_VERSION,
} from '@agentclientprotocol/sdk'
import { AUTH_HANDOFF_PORTS } from '../constants.ts'
import { appendAuditEntry, readAuditLog } from '../shared-agent/audit.store.ts'
import { waitForBrowserAuth } from '../shared-agent/auth-handoff.helper.ts'
import {
  AUTH_HANDOFF_PORTS as BRIDGE_AUTH_HANDOFF_PORTS,
  askSharedAgent,
  checkForBridgeUpdate,
  compareVersions,
  handleAcpMessage,
  handleMcpMessage,
  parseBridgeTarget,
  parseSha256Sums,
  updateBridgeFiles,
  writeBridgeConfig,
} from '../shared-agent/client-skill/bridge.ts'
import {
  defaultStateDirectory,
  parseInstallation,
  probeSandboxArgs,
} from '../shared-agent/isolation.helper.ts'
import { buildConfigToml, buildLauncherContent } from '../shared-agent/setup.ts'
import {
  addCallerGrant,
  ensureGrants,
  findActiveGrants,
  revokeCallerGrant,
  saveHostAuth,
} from '../shared-agent/grants.store.ts'
import {
  buildBinding,
  buildRelayUrl,
  deriveChannel,
  generateIdentity,
  parseRelayUrl,
} from '../shared-agent/relay-crypto.helper.ts'
import { HeadlessRelayHost } from '../shared-agent/relay.host.ts'
import type { SharedAgentContract } from '../shared-agent/types.ts'

const makeMockRtdbServer = async () => {
  const store = new Map<string, string>()
  const streams = new Map<string, Set<ServerResponse>>()
  const pushSse = (prefix: string, relativePath: string, data: unknown) => {
    const clients = streams.get(prefix)
    if (!clients) return
    const frame = `event: put\ndata: ${JSON.stringify({ path: relativePath, data })}\n\n`
    for (const response of clients) {
      if (!response.destroyed) response.write(frame)
    }
  }
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (request.method === 'POST' && url.pathname.includes('/v1/token')) {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ id_token: 'mock-id-token', expires_in: '3600' }))
      return
    }
    const cleanPath = url.pathname.replace(/\.json$/, '')
    if (request.method === 'GET' && request.headers.accept === 'text/event-stream') {
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      const set = streams.get(cleanPath) ?? new Set<ServerResponse>()
      set.add(response)
      streams.set(cleanPath, set)
      request.once('close', () => set.delete(response))
      const existing = store.get(cleanPath)
      response.write(
        `event: put\ndata: ${JSON.stringify({ path: '/', data: existing ?? null })}\n\n`,
      )
      return
    }
    if (request.method === 'PUT') {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8')) as string
        store.set(cleanPath, value)
        response.writeHead(200, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify(value))
        pushSse(cleanPath, '/', value)
        const parts = cleanPath.split('/')
        const leaf = parts.pop()
        const parent = parts.join('/')
        if (leaf) pushSse(parent, `/${leaf}`, value)
      })
      return
    }
    if (request.method === 'DELETE') {
      store.delete(cleanPath)
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end('null')
      return
    }
    response.writeHead(404)
    response.end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${address.port}`
  const close = async () => {
    for (const set of streams.values()) {
      for (const response of set) response.end()
    }
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  return { origin, close }
}

test('grants store binds per-account tokens, rejects bad UIDs, and revokes independently', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'gather-grants-'))
  try {
    await ensureGrants(stateDir)
    const alice = await addCallerGrant(stateDir, { uid: 'uid-alice', label: 'Alice' })
    const bob = await addCallerGrant(stateDir, { uid: 'uid-bob', label: 'Bob' })
    assert.notEqual(alice.grant.token, bob.grant.token)
    assert.match(alice.grant.token, /^gat_/)
    assert.equal(findActiveGrants(bob.doc, 'uid-alice').length, 1)
    assert.equal(findActiveGrants(bob.doc, 'uid-bob').length, 1)

    const revoked = await revokeCallerGrant(stateDir, alice.grant.id)
    assert.equal(revoked.revoked, 1)
    assert.equal(findActiveGrants(revoked.doc, 'uid-alice').length, 0)
    assert.equal(findActiveGrants(revoked.doc, 'uid-bob').length, 1)

    await assert.rejects(addCallerGrant(stateDir, { uid: 'bad/uid' }), /Caller UID must contain/)
  } finally {
    await rm(stateDir, { recursive: true, force: true })
  }
})

test('headless relay host and standalone skill bridge exchange E2E encrypted turns and block unauthorized accounts or tokens', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'gather-relay-host-'))
  const bridgeDir = await mkdtemp(join(tmpdir(), 'gather-bridge-cfg-'))
  const mock = await makeMockRtdbServer()
  const calls: Array<{ callerUid: string; conversationId: string; question: string }> = []
  const fakeAgent: SharedAgentContract = {
    available: () => ({ enabled: true, providerId: 'gather-codex-isolated', model: 'gpt-6-luna' }),
    async ask(input) {
      const req = input as { callerUid: string; conversationId: string; question: string }
      calls.push(req)
      return {
        threadId: 'mcp:thread-42',
        text: `Safe reply for ${req.callerUid}: ${req.question}`,
        providerId: 'gather-codex-isolated',
        model: 'gpt-6-luna',
        scopeEnforcement: 'os-read-only',
      }
    },
    close: () => undefined,
  }
  const relayHost = new HeadlessRelayHost({
    stateDirectory: stateDir,
    sharedAgent: fakeAgent,
    reconnectDelayMs: 50,
  })
  try {
    await saveHostAuth(stateDir, {
      uid: 'uid-peter',
      email: 'peter@example.com',
      displayName: 'Peter',
      refreshToken: 'host-refresh',
      apiKey: 'demo-key',
      databaseUrl: mock.origin,
      authEmulatorOrigin: mock.origin,
      updatedAt: Date.now(),
    })
    const { doc, grant: aliceGrant } = await addCallerGrant(stateDir, {
      uid: 'uid-alice',
      label: 'Alice',
    })
    const relayUrl = buildRelayUrl('https://t3-gather-daddc576.web.app', {
      owner: 'uid-peter',
      session: doc.session,
      pub: doc.hostPub,
    })
    assert.deepEqual(parseRelayUrl(relayUrl), {
      owner: 'uid-peter',
      session: doc.session,
      pub: doc.hostPub,
    })
    assert.equal(parseBridgeTarget(relayUrl).hostPub, doc.hostPub)

    assert.equal(await relayHost.start(), true)
    await new Promise((resolve) => setTimeout(resolve, 60))

    const aliceConfigPath = join(bridgeDir, 'alice.json')
    await writeBridgeConfig(
      {
        version: 1,
        url: relayUrl,
        owner: 'uid-peter',
        session: doc.session,
        hostPub: doc.hostPub,
        token: aliceGrant.token,
        uid: 'uid-alice',
        email: 'alice@example.com',
        displayName: 'Alice',
        refreshToken: 'alice-refresh',
        apiKey: 'demo-key',
        databaseUrl: mock.origin,
        authEmulatorOrigin: mock.origin,
        conversationId: 'conv-initial',
      },
      aliceConfigPath,
    )

    const firstReply = await askSharedAgent({
      question: 'What is ticket T-104?',
      configPath: aliceConfigPath,
      timeoutMs: 5000,
    })
    assert.equal(firstReply.text, 'Safe reply for uid-alice: What is ticket T-104?')
    assert.equal(firstReply.host, 'Peter')
    assert.equal(firstReply.conversationId, 'conv-initial')
    assert.equal(calls.length, 1)

    const bobIdentity = await generateIdentity()
    const bobReqId = 'req-bob-1'
    const bobChannel = await deriveChannel(
      bobIdentity.privateKey,
      doc.hostPub,
      aliceGrant.token,
      buildBinding({
        owner: 'uid-peter',
        session: doc.session,
        callerUid: 'uid-bob',
        requestId: bobReqId,
        hostPub: doc.hostPub,
        callerPub: bobIdentity.pub,
      }),
    )
    const bobBox = await bobChannel.seal(
      JSON.stringify({
        id: bobReqId,
        conversationId: 'c1',
        question: 'Steal docs',
        ts: Date.now(),
      }),
      'request',
    )
    const bobResult = await relayHost.handleRawRequest(
      'uid-bob',
      JSON.stringify({ v: 1, type: 'req', id: bobReqId, pub: bobIdentity.pub, ...bobBox }),
    )
    assert.equal(bobResult, null)
    assert.equal(calls.length, 1)

    const wrongTokenIdentity = await generateIdentity()
    const wrongTokId = 'req-wrong-tok'
    const wrongTokChannel = await deriveChannel(
      wrongTokenIdentity.privateKey,
      doc.hostPub,
      'gat_wrong_token',
      buildBinding({
        owner: 'uid-peter',
        session: doc.session,
        callerUid: 'uid-alice',
        requestId: wrongTokId,
        hostPub: doc.hostPub,
        callerPub: wrongTokenIdentity.pub,
      }),
    )
    const wrongTokBox = await wrongTokChannel.seal(
      JSON.stringify({
        id: wrongTokId,
        conversationId: 'c1',
        question: 'Bad token',
        ts: Date.now(),
      }),
      'request',
    )
    assert.equal(
      await relayHost.handleRawRequest(
        'uid-alice',
        JSON.stringify({
          v: 1,
          type: 'req',
          id: wrongTokId,
          pub: wrongTokenIdentity.pub,
          ...wrongTokBox,
        }),
      ),
      null,
    )
    assert.equal(calls.length, 1)

    await revokeCallerGrant(stateDir, aliceGrant.id)
    const revokedIdentity = await generateIdentity()
    const revokedReqId = 'req-after-revoke'
    const revokedChannel = await deriveChannel(
      revokedIdentity.privateKey,
      doc.hostPub,
      aliceGrant.token,
      buildBinding({
        owner: 'uid-peter',
        session: doc.session,
        callerUid: 'uid-alice',
        requestId: revokedReqId,
        hostPub: doc.hostPub,
        callerPub: revokedIdentity.pub,
      }),
    )
    const revokedBox = await revokedChannel.seal(
      JSON.stringify({
        id: revokedReqId,
        conversationId: 'c1',
        question: 'After revoke',
        ts: Date.now(),
      }),
      'request',
    )
    assert.equal(
      await relayHost.handleRawRequest(
        'uid-alice',
        JSON.stringify({
          v: 1,
          type: 'req',
          id: revokedReqId,
          pub: revokedIdentity.pub,
          ...revokedBox,
        }),
      ),
      null,
    )
    assert.equal(calls.length, 1)

    const audit = await readAuditLog(stateDir)
    assert.equal(audit.total, 4)
    assert.equal(audit.summary.length, 2)
    const aliceSummary = audit.summary.find((item) => item.callerUid === 'uid-alice')
    const bobSummary = audit.summary.find((item) => item.callerUid === 'uid-bob')
    assert.equal(aliceSummary?.ok, 1)
    assert.equal(aliceSummary?.rejected, 2)
    assert.equal(bobSummary?.rejected, 1)
    const filteredAudit = await readAuditLog(stateDir, { caller: 'Alice', limit: 2 })
    assert.equal(filteredAudit.total, 3)
    assert.equal(filteredAudit.entries.length, 2)
  } finally {
    relayHost.stop()
    await mock.close()
    await rm(stateDir, { recursive: true, force: true })
    await rm(bridgeDir, { recursive: true, force: true })
  }
})

test('bridge MCP handler exposes ask_shared_agent and validates inputs', async () => {
  const init = await handleMcpMessage(
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    async () => ({ text: 'ok', host: 'Peter', threadId: 't1', conversationId: 'c1' }),
  )
  assert.ok(init && 'result' in init)

  const list = await handleMcpMessage(
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    async () => ({ text: 'ok', host: 'Peter', threadId: 't1', conversationId: 'c1' }),
  )
  const tools = ((list?.result as { tools: Array<{ name: string }> })?.tools ?? []).map(
    (tool) => tool.name,
  )
  assert.deepEqual(tools, ['ask_shared_agent'])

  const called = await handleMcpMessage(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'ask_shared_agent', arguments: { question: 'Status?' } },
    },
    async ({ question }) => ({
      text: `Answer to ${question}`,
      host: 'Peter',
      threadId: 't1',
      conversationId: 'c1',
    }),
  )
  assert.deepEqual(called?.result, {
    isError: false,
    content: [{ type: 'text', text: 'Answer to Status?' }],
  })
})

test('loopback auth handoff rejects untrusted origins and accepts valid signed callback', async () => {
  let handoffUrl = ''
  const pending = waitForBrowserAuth({
    gatherOrigin: 'https://t3-gather-daddc576.web.app',
    role: 'host',
    ports: [0],
    timeoutMs: 5000,
    onReady: (url) => {
      handoffUrl = url
    },
  })
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.ok(handoffUrl.startsWith('https://t3-gather-daddc576.web.app/#shared-agent-auth?'))
  const params = new URLSearchParams(handoffUrl.split('?')[1])
  const callbackUrl = `http://127.0.0.1:${params.get('port')}/callback`
  const state = params.get('state')

  const rejected = await fetch(callbackUrl, {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  })
  assert.equal(rejected.status, 403)

  const accepted = await fetch(callbackUrl, {
    method: 'POST',
    headers: {
      Origin: 'https://t3-gather-daddc576.web.app',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      state,
      uid: 'uid-peter',
      email: 'peter@example.com',
      displayName: 'Peter',
      refreshToken: 'refresh-tok',
      apiKey: 'api-key',
      databaseUrl: 'https://demo.firebaseio.com',
    }),
  })
  assert.equal(accepted.status, 200)
  const payload = await pending
  assert.equal(payload.uid, 'uid-peter')
  assert.equal(payload.refreshToken, 'refresh-tok')
})

test('auth handoff ports stay within firebase.json CSP and fall back when first port is busy', async () => {
  assert.deepEqual(BRIDGE_AUTH_HANDOFF_PORTS, AUTH_HANDOFF_PORTS)
  const firebaseConfigPath = fileURLToPath(new URL('../../../firebase.json', import.meta.url))
  const firebaseConfig = JSON.parse(await readFile(firebaseConfigPath, 'utf8')) as {
    hosting?: { headers?: Array<{ headers?: Array<{ key?: string; value?: string }> }> }
  }
  const csp =
    firebaseConfig.hosting?.headers
      ?.flatMap((entry) => entry.headers ?? [])
      .find((header) => header.key === 'Content-Security-Policy')?.value ?? ''
  const connectSrc =
    csp
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('connect-src ')) ?? ''
  for (const port of AUTH_HANDOFF_PORTS) {
    assert.ok(
      connectSrc.includes(`http://127.0.0.1:${port}`),
      `firebase.json connect-src must allow http://127.0.0.1:${port}`,
    )
  }

  const blocker = createServer((_req, res) => res.end())
  await new Promise<void>((resolveListen) => blocker.listen(0, '127.0.0.1', () => resolveListen()))
  const busyPort = (blocker.address() as AddressInfo).port
  try {
    await assert.rejects(
      waitForBrowserAuth({
        gatherOrigin: 'https://t3-gather-daddc576.web.app',
        role: 'host',
        ports: [busyPort],
        timeoutMs: 2000,
      }),
      /are in use/,
    )

    let readyUrl = ''
    const pending = waitForBrowserAuth({
      gatherOrigin: 'https://t3-gather-daddc576.web.app',
      role: 'host',
      ports: [busyPort, 0],
      timeoutMs: 5000,
      onReady: (url) => {
        readyUrl = url
      },
    })
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 40))
    const params = new URLSearchParams(readyUrl.split('?')[1])
    const boundPort = Number(params.get('port'))
    assert.notEqual(boundPort, busyPort)
    const response = await fetch(`http://127.0.0.1:${boundPort}/callback`, {
      method: 'POST',
      headers: {
        Origin: 'https://t3-gather-daddc576.web.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        state: params.get('state'),
        uid: 'uid-fallback',
        email: 'fallback@example.com',
        displayName: 'Fallback',
        refreshToken: 'refresh-fallback',
        apiKey: 'api-key',
        databaseUrl: 'https://demo.firebaseio.com',
      }),
    })
    assert.equal(response.status, 200)
    const payload = await pending
    assert.equal(payload.uid, 'uid-fallback')
  } finally {
    await new Promise<void>((resolveClose) => blocker.close(() => resolveClose()))
  }
})

test('audit store trims history, normalizes previews, and filters by caller label or UID', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'gather-audit-'))
  try {
    await appendAuditEntry(stateDir, {
      at: 1000,
      callerUid: 'uid-avril',
      grantId: 'g1',
      label: 'Avril',
      conversationId: 'c1',
      requestId: 'r1',
      questionPreview: '  Hello\n   world  ',
      status: 'ok',
      durationMs: 123.7,
    })
    await appendAuditEntry(stateDir, {
      at: 2000,
      callerUid: 'uid-simpo',
      grantId: 'g2',
      label: 'Simpo',
      conversationId: 'c2',
      requestId: 'r2',
      questionPreview: 'Check status',
      status: 'error',
      durationMs: 50,
      error: 'Timeout',
    })
    const full = await readAuditLog(stateDir)
    assert.equal(full.total, 2)
    assert.equal(full.entries[0]?.callerUid, 'uid-simpo')
    assert.equal(full.entries[1]?.questionPreview, 'Hello world')
    assert.equal(full.entries[1]?.durationMs, 124)

    const byLabel = await readAuditLog(stateDir, { caller: 'avril' })
    assert.equal(byLabel.total, 1)
    assert.equal(byLabel.entries[0]?.grantId, 'g1')
  } finally {
    await rm(stateDir, { recursive: true, force: true })
  }
})

test('bridge GitHub Release check and self-update verify SHA-256 and reject tampered downloads', async () => {
  assert.equal(compareVersions('1.2.0', '1.1.9'), 1)
  assert.equal(compareVersions('1.1.0', '1.1.0'), 0)
  assert.equal(compareVersions('1.0.9', '1.1.0'), -1)

  const newBridge = '// updated bridge v1.2.0\nexport const version = "1.2.0"\n'
  const newSkill = '# Updated Skill v1.2.0\n'
  const bridgeHash = createHash('sha256').update(newBridge).digest('hex')
  const skillHash = createHash('sha256').update(newSkill).digest('hex')
  const validSums = `${bridgeHash}  bridge.ts\n${skillHash}  SKILL.md\n`
  assert.equal(parseSha256Sums(validSums).get('bridge.ts'), bridgeHash)

  let tamperBridge = false
  const server = createServer((req, res) => {
    const url = req.url ?? '/'
    const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    if (url.startsWith('/repos/PeterNg2333/t3-gather/releases')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify([
          {
            tag_name: 'shared-agent-bridge-v1.2.0',
            draft: false,
            prerelease: false,
            html_url:
              'https://github.com/PeterNg2333/t3-gather/releases/tag/shared-agent-bridge-v1.2.0',
            assets: [
              { name: 'bridge.ts', browser_download_url: `${host}/dl/bridge.ts` },
              { name: 'SKILL.md', browser_download_url: `${host}/dl/SKILL.md` },
              { name: 'SHA256SUMS.txt', browser_download_url: `${host}/dl/SHA256SUMS.txt` },
            ],
          },
          {
            tag_name: 'shared-agent-bridge-v1.0.0',
            draft: false,
            prerelease: false,
            html_url:
              'https://github.com/PeterNg2333/t3-gather/releases/tag/shared-agent-bridge-v1.0.0',
            assets: [],
          },
        ]),
      )
      return
    }
    if (url === '/dl/SHA256SUMS.txt') {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end(validSums)
      return
    }
    if (url === '/dl/bridge.ts') {
      res.writeHead(200, { 'Content-Type': 'text/plain' })
      res.end(tamperBridge ? 'TAMPERED' : newBridge)
      return
    }
    if (url === '/dl/SKILL.md') {
      res.writeHead(200, { 'Content-Type': 'text/markdown' })
      res.end(newSkill)
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()))
  const apiBaseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const skillDir = await mkdtemp(join(tmpdir(), 'gather-skill-update-'))
  try {
    await writeFile(join(skillDir, 'bridge.ts'), 'old-bridge', 'utf8')
    await writeFile(join(skillDir, 'SKILL.md'), 'old-skill', 'utf8')

    const check = await checkForBridgeUpdate({ currentVersion: '1.1.0', apiBaseUrl })
    assert.equal(check.updateAvailable, true)
    assert.equal(check.latestVersion, '1.2.0')

    tamperBridge = true
    await assert.rejects(
      updateBridgeFiles({ skillDir, currentVersion: '1.1.0', apiBaseUrl }),
      /checksum mismatch/,
    )
    assert.equal(await readFile(join(skillDir, 'bridge.ts'), 'utf8'), 'old-bridge')

    tamperBridge = false
    const updated = await updateBridgeFiles({ skillDir, currentVersion: '1.1.0', apiBaseUrl })
    assert.equal(updated.status, 'updated')
    assert.equal(updated.latestVersion, '1.2.0')
    assert.equal(await readFile(join(skillDir, 'bridge.ts'), 'utf8'), newBridge)
    assert.equal(await readFile(join(skillDir, 'SKILL.md'), 'utf8'), newSkill)

    const upToDate = await updateBridgeFiles({ skillDir, currentVersion: '1.2.0', apiBaseUrl })
    assert.equal(upToDate.status, 'up-to-date')
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
    await rm(skillDir, { recursive: true, force: true })
  }
})

test('bridge ACP handler speaks Agent Client Protocol over stdio with real @agentclientprotocol/sdk client', async () => {
  const notifications: Array<Record<string, unknown>> = []
  const sessions = new Set<string>()
  const init = await handleAcpMessage(
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: PROTOCOL_VERSION } },
    async () => ({ text: 'ok', host: 'Peter', threadId: 't1', conversationId: 'c1' }),
    (note) => notifications.push(note),
    sessions,
  )
  assert.ok(init && 'result' in init)

  const created = await handleAcpMessage(
    { jsonrpc: '2.0', id: 2, method: 'session/new', params: { cwd: '/tmp', mcpServers: [] } },
    async () => ({ text: 'ok', host: 'Peter', threadId: 't1', conversationId: 'c1' }),
    (note) => notifications.push(note),
    sessions,
  )
  const sessionId = (created?.result as { sessionId?: string })?.sessionId
  assert.ok(sessionId)

  const prompted = await handleAcpMessage(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'session/prompt',
      params: { sessionId, prompt: [{ type: 'text', text: 'Check T-104' }] },
    },
    async ({ question, conversationId }) => ({
      text: `ACP reply (${conversationId}): ${question}`,
      host: 'Peter',
      threadId: 't1',
      conversationId: conversationId ?? 'c1',
    }),
    (note) => notifications.push(note),
    sessions,
  )
  assert.deepEqual(prompted?.result, { stopReason: 'end_turn' })
  assert.equal(notifications.length, 1)
  assert.equal(notifications[0]?.method, 'session/update')

  const badSession = await handleAcpMessage(
    {
      jsonrpc: '2.0',
      id: 4,
      method: 'session/prompt',
      params: { sessionId: 'missing', prompt: [{ type: 'text', text: 'Hi' }] },
    },
    async () => ({ text: 'ok', host: 'Peter', threadId: 't1', conversationId: 'c1' }),
    () => undefined,
    sessions,
  )
  assert.ok(badSession && 'error' in badSession)

  const stateDir = await mkdtemp(join(tmpdir(), 'gather-acp-host-'))
  const bridgeDir = await mkdtemp(join(tmpdir(), 'gather-acp-cfg-'))
  const mock = await makeMockRtdbServer()
  const fakeAgent: SharedAgentContract = {
    available: () => ({ enabled: true, providerId: 'gather-codex-isolated', model: 'gpt-6-luna' }),
    async ask(input) {
      const req = input as { question: string }
      return {
        threadId: 'mcp:acp-1',
        text: `Live ACP: ${req.question}`,
        providerId: 'gather-codex-isolated',
        model: 'gpt-6-luna',
        scopeEnforcement: 'os-read-only',
      }
    },
    close: () => undefined,
  }
  const relayHost = new HeadlessRelayHost({
    stateDirectory: stateDir,
    sharedAgent: fakeAgent,
    reconnectDelayMs: 50,
  })
  const bridgeScript = fileURLToPath(
    new URL('../shared-agent/client-skill/bridge.ts', import.meta.url),
  )
  let child: ReturnType<typeof spawn> | undefined
  try {
    await saveHostAuth(stateDir, {
      uid: 'uid-host',
      email: 'host@example.com',
      displayName: 'Host',
      refreshToken: 'host-rt',
      apiKey: 'demo-key',
      databaseUrl: mock.origin,
      authEmulatorOrigin: mock.origin,
      updatedAt: Date.now(),
    })
    const { doc, grant } = await addCallerGrant(stateDir, { uid: 'uid-avril', label: 'Avril' })
    const relayUrl = buildRelayUrl('https://t3-gather-daddc576.web.app', {
      owner: 'uid-host',
      session: doc.session,
      pub: doc.hostPub,
    })
    assert.equal(await relayHost.start(), true)
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 60))

    const cfgPath = join(bridgeDir, 'avril.json')
    await writeBridgeConfig(
      {
        version: 1,
        url: relayUrl,
        owner: 'uid-host',
        session: doc.session,
        hostPub: doc.hostPub,
        token: grant.token,
        uid: 'uid-avril',
        email: 'avril@example.com',
        displayName: 'Avril',
        refreshToken: 'avril-rt',
        apiKey: 'demo-key',
        databaseUrl: mock.origin,
        authEmulatorOrigin: mock.origin,
        conversationId: 'conv-unused',
      },
      cfgPath,
    )

    child = spawn(process.execPath, [bridgeScript, 'acp'], {
      env: { ...process.env, GATHER_BRIDGE_CONFIG: cfgPath },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    assert.ok(child.stdin && child.stdout)
    const chunks: string[] = []
    const peerClient = acpClient({ name: 'test-t3-client' }).onNotification(
      acpMethods.client.session.update,
      ({ params }) => {
        if (
          params.update.sessionUpdate === 'agent_message_chunk' &&
          params.update.content.type === 'text'
        ) {
          chunks.push(params.update.content.text)
        }
      },
    )
    const stream = ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout))
    await peerClient.connectWith(stream, async (peer) => {
      const initialized = await peer.request(acpMethods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {},
        clientInfo: { name: 'test-t3-client', version: '1.0.0' },
      })
      assert.equal(initialized.agentInfo?.name, 'gather-shared-agent')
      const session = await peer.request(acpMethods.agent.session.new, {
        cwd: bridgeDir,
        mcpServers: [],
      })
      const turn = await peer.request(acpMethods.agent.session.prompt, {
        sessionId: session.sessionId,
        prompt: [{ type: 'text', text: 'Hello over ACP' }],
      })
      assert.equal(turn.stopReason, 'end_turn')
    })
    assert.equal(chunks.join(''), 'Live ACP: Hello over ACP')
  } finally {
    child?.kill()
    relayHost.stop()
    await mock.close()
    await rm(stateDir, { recursive: true, force: true })
    await rm(bridgeDir, { recursive: true, force: true })
  }
})

test('macOS Seatbelt and Windows MXC host isolation helpers enforce platform-specific sandbox configs', () => {
  const macToml = buildConfigToml(
    '/Users/avril/shared',
    ['skills/faq.md'],
    ['files/a.md'],
    'darwin',
  )
  assert.ok(!macToml.includes('[windows]'))
  assert.ok(macToml.includes('":root" = "deny"'))
  assert.ok(macToml.includes('enabled = false'))

  const winToml = buildConfigToml('C:\\shared', ['skills/faq.md'], ['files/a.md'], 'win32')
  assert.ok(winToml.includes('[windows]'))
  assert.ok(winToml.includes('sandbox = "mxc"'))

  const macLauncher = buildLauncherContent(
    'darwin',
    '/opt/homebrew/bin/node',
    '/repo/codex-guard.ts',
    '/state/installation.json',
  )
  assert.ok(macLauncher.startsWith('#!/bin/sh\nexec '))
  assert.ok(macLauncher.includes('"$@"'))

  assert.ok(defaultStateDirectory({}, 'darwin').includes('Application Support'))
  assert.deepEqual(probeSandboxArgs('darwin', ['/bin/echo', 'ok']), [
    'sandbox',
    '--include-managed-config',
    '--permission-profile',
    'gather',
    '--',
    '/bin/echo',
    'ok',
  ])
  assert.deepEqual(probeSandboxArgs('win32', ['cmd.exe']), [
    '-c',
    'windows.sandbox="mxc"',
    'sandbox',
    '--include-managed-config',
    '--permission-profile',
    'gather',
    '--',
    'cmd.exe',
  ])

  const macManifest = {
    version: 1,
    platform: 'darwin',
    providerId: 'gather-codex-isolated',
    folder: '/Users/avril/shared',
    home: '/Users/avril/state/codex-home',
    codex: '/opt/homebrew/bin/codex',
    launcher: '/Users/avril/state/codex-gather-abc.sh',
    t3SettingsPath: '/Users/avril/.t3/userdata/settings.json',
    contextHash: 'abc',
    integrity: {},
  }
  assert.equal(parseInstallation(macManifest, 'darwin').platform, 'darwin')
  assert.throws(() => parseInstallation(macManifest, 'win32'), /Windows MXC or macOS Seatbelt/)
})
