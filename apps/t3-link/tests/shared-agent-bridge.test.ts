import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { AUTH_HANDOFF_PORTS } from '../constants.ts'
import { waitForBrowserAuth } from '../shared-agent/auth-handoff.helper.ts'
import {
  AUTH_HANDOFF_PORTS as BRIDGE_AUTH_HANDOFF_PORTS,
  askSharedAgent,
  handleMcpMessage,
  parseBridgeTarget,
  writeBridgeConfig,
} from '../shared-agent/client-skill/bridge.ts'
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
