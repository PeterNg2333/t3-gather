import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  askPeerAgent,
  handleAcpMessage,
  handleMcpMessage,
  writeClientStore,
} from '../src/client.ts'
import { SKILL_FILES } from '../src/constants.ts'
import { buildRelayUrl } from '../src/crypto.helper.ts'
import { HostAgentService, HostRelayDaemon, resolveEffectiveMode } from '../src/host.service.ts'
import { scaffoldFolder } from '../src/scope.helper.ts'
import {
  addCallerGrant,
  readAuditLog,
  revokeCallerGrant,
  saveHostAuth,
} from '../src/store.helper.ts'
import { evaluateThreadSnapshot, extractProjectIdFromOutput } from '../src/t3-runner.helper.ts'
import type {
  AgentMode,
  ClientConfigStore,
  HostConfig,
  T3Transport,
  WireStatus,
} from '../src/types.ts'
import { applyUpdate, checkForUpdate } from '../src/updater.ts'

test('resolveEffectiveMode enforces the strictest permission across folder, host, and grant', () => {
  assert.equal(resolveEffectiveMode('read-only', 'read-only', 'read-only'), 'read-only')
  assert.equal(resolveEffectiveMode('read-only', 'supervised', 'supervised'), 'read-only')
  assert.equal(resolveEffectiveMode('supervised', 'read-only', 'supervised'), 'read-only')
  assert.equal(resolveEffectiveMode('supervised', 'supervised', 'read-only'), 'read-only')
  assert.equal(resolveEffectiveMode('supervised', 'supervised', 'supervised'), 'supervised')
})

test('evaluateThreadSnapshot handles supervised waiting approval and rejects wrong runtimeMode', () => {
  const marker = '[gather-request:abc]'
  const waitingPayload = {
    thread: {
      providerInstanceId: 'gather-agent-supervised',
      model: 'gpt-6-luna',
      runtimeMode: 'approval-required',
      status: 'waiting',
      waitingForInput: true,
      link: 'https://app.t3.codes/threads/t1',
    },
    messages: [{ role: 'user', runId: 'r1', text: `${marker}\nhello` }],
  }
  const supWaiting = evaluateThreadSnapshot({
    payload: waitingPayload,
    marker,
    providerId: 'gather-agent-supervised',
    model: 'gpt-6-luna',
    mode: 'supervised',
  })
  assert.equal(supWaiting.waitingApproval, true)

  assert.throws(
    () =>
      evaluateThreadSnapshot({
        payload: {
          ...waitingPayload,
          thread: { ...waitingPayload.thread, runtimeMode: 'full-access' },
        },
        marker,
        providerId: 'gather-agent-supervised',
        model: 'gpt-6-luna',
        mode: 'supervised',
      }),
    /approval-required/,
  )

  assert.throws(
    () =>
      evaluateThreadSnapshot({
        payload: {
          ...waitingPayload,
          thread: { ...waitingPayload.thread, providerInstanceId: 'gather-agent-ro' },
        },
        marker,
        providerId: 'gather-agent-ro',
        model: 'gpt-6-luna',
        mode: 'read-only',
      }),
    /waiting state unexpectedly/,
  )

  assert.equal(
    extractProjectIdFromOutput('Added project mcp:proj-99 (Demo) at /tmp/demo.'),
    'mcp:proj-99',
  )
})

test('end-to-end encrypted relay streams approval waiting status, returns reply, and logs audit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'gather-agent-e2e-'))
  const stateDir = join(root, 'host-state')
  const folder = join(root, 'shared-folder')
  const clientConfigFile = join(root, 'client.json')
  try {
    await scaffoldFolder(folder, 'supervised')
    await saveHostAuth(stateDir, {
      uid: 'host-peter',
      email: 'peter@example.com',
      displayName: 'Peter',
      refreshToken: 'host-ref',
      apiKey: 'fake-key',
      databaseUrl: 'https://relay.example.com',
      updatedAt: Date.now(),
    })
    const { doc, grant: simpoGrant } = await addCallerGrant(stateDir, {
      uid: 'caller-simpo',
      label: 'Simpo',
      mode: 'supervised',
    })
    const { grant: avrilGrant } = await addCallerGrant(stateDir, {
      uid: 'caller-avril',
      label: 'Avril',
      mode: 'read-only',
    })

    const observedProviders: { providerId: string; mode: AgentMode }[] = []
    const fakeTransport: T3Transport = {
      start: async ({ providerId }) => ({ threadId: `thread-${providerId}` }),
      send: async ({ threadId }) => ({ threadId }),
      find: async () => [],
      result: async ({ providerId, mode, onStatus }) => {
        observedProviders.push({ providerId, mode })
        if (mode === 'supervised') {
          onStatus?.(
            'waiting_approval',
            'Waiting for host approval in T3 Code before executing an action.',
          )
        }
        return { text: `Handled in ${mode} via ${providerId}` }
      },
    }

    const hostConfig: HostConfig = {
      version: 1,
      folder,
      mode: 'supervised',
      model: 'gpt-6-luna',
      maxRequestsPerMinute: 10,
      maxRequestsPerDay: 60,
      approvalTimeoutMs: 60_000,
    }
    const service = new HostAgentService(hostConfig, {
      stateDirectory: stateDir,
      transport: fakeTransport,
      verify: async () => undefined,
    })
    const daemon = new HostRelayDaemon({ stateDirectory: stateDir, service })

    const relayUrl = buildRelayUrl('https://t3-gather-daddc576.web.app', {
      owner: 'host-peter',
      session: doc.session,
      pub: doc.hostPub,
    })
    const clientStore: ClientConfigStore = {
      version: 2,
      defaultPeer: 'peter-simpo',
      peers: {
        'peter-simpo': {
          name: 'peter-simpo',
          url: relayUrl,
          owner: 'host-peter',
          session: doc.session,
          hostPub: doc.hostPub,
          token: simpoGrant.token,
          uid: 'caller-simpo',
          email: 'simpo@example.com',
          displayName: 'Simpo',
          refreshToken: 'simpo-ref',
          apiKey: 'fake-key',
          databaseUrl: 'https://relay.example.com',
          conversationId: 'conv-simpo',
        },
        'peter-avril': {
          name: 'peter-avril',
          url: relayUrl,
          owner: 'host-peter',
          session: doc.session,
          hostPub: doc.hostPub,
          token: avrilGrant.token,
          uid: 'caller-avril',
          email: 'avril@example.com',
          displayName: 'Avril',
          refreshToken: 'avril-ref',
          apiKey: 'fake-key',
          databaseUrl: 'https://relay.example.com',
          conversationId: 'conv-avril',
        },
      },
    }
    await writeClientStore(clientStore, clientConfigFile)

    let sseController: ReadableStreamDefaultController<Uint8Array> | null = null
    const encoder = new TextEncoder()
    const pushSse = (packet: unknown): void => {
      const data = JSON.stringify({ path: '/', data: JSON.stringify(packet) })
      sseController?.enqueue(encoder.encode(`event: put\ndata: ${data}\n\n`))
    }

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input)
      if (url.includes('securetoken.googleapis.com')) {
        return new Response(JSON.stringify({ id_token: 'tok-ok', expires_in: '3600' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (init?.headers && new Headers(init.headers).get('Accept') === 'text/event-stream') {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            sseController = controller
          },
        })
        return new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      }
      if (init?.method === 'PUT') {
        const match = /\/relay\/[^/]+\/[^/]+\/([^/.]+)\.json/.exec(url)
        const callerUid = match?.[1] ?? ''
        const raw = JSON.parse(String(init.body)) as string
        const statusQueue: WireStatus[] = []
        void daemon
          .handleRawRequest(callerUid, raw, async (statusPacket) => {
            statusQueue.push(statusPacket)
            pushSse(statusPacket)
          })
          .then((responsePacket) => {
            if (responsePacket) pushSse(responsePacket)
          })
        return new Response('null', { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }

    const statuses: string[] = []
    const simpoReply = await askPeerAgent({
      question: 'Run tests in shared folder',
      peer: 'peter-simpo',
      configPath: clientConfigFile,
      fetchFn: mockFetch,
      onStatus: (status) => statuses.push(status.state),
    })
    assert.equal(simpoReply.mode, 'supervised')
    assert.match(simpoReply.text, /gather-agent-supervised/)
    assert.deepEqual(statuses, ['waiting_approval'])

    const avrilReply = await askPeerAgent({
      question: 'Summarize README',
      peer: 'peter-avril',
      configPath: clientConfigFile,
      fetchFn: mockFetch,
    })
    assert.equal(avrilReply.mode, 'read-only')
    assert.match(avrilReply.text, /gather-agent-ro/)

    assert.deepEqual(observedProviders, [
      { providerId: 'gather-agent-supervised', mode: 'supervised' },
      { providerId: 'gather-agent-ro', mode: 'read-only' },
    ])

    const audit = await readAuditLog(stateDir, { limit: 10 })
    assert.equal(audit.totalEntries, 2)
    assert.equal(audit.callers.length, 2)

    const revoked = await revokeCallerGrant(stateDir, simpoGrant.id)
    assert.equal(revoked.revoked, 1)
    service.close()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('MCP and ACP servers expose tools and stream waiting_approval updates', async () => {
  const mcpList = await handleMcpMessage(
    { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    {
      ask: async () => ({
        text: 'ok',
        host: 'Peter',
        mode: 'read-only',
        threadId: 't1',
        conversationId: 'c1',
      }),
      listPeers: async () => ({ defaultPeer: 'peter', peers: ['peter', 'simpo'] }),
    },
  )
  assert.ok(mcpList)
  const tools = (mcpList.result as { tools: { name: string }[] }).tools
  assert.deepEqual(
    tools.map((t) => t.name),
    ['ask_shared_agent', 'list_shared_agents'],
  )

  const peersRes = await handleMcpMessage(
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_shared_agents' } },
    {
      ask: async () => {
        throw new Error('unused')
      },
      listPeers: async () => ({ defaultPeer: 'peter', peers: ['peter', 'simpo'] }),
    },
  )
  assert.ok(peersRes)
  const textContent = (peersRes.result as { content: { text: string }[] }).content[0]?.text ?? ''
  assert.deepEqual(JSON.parse(textContent), { defaultPeer: 'peter', peers: ['peter', 'simpo'] })

  const sessions = new Set<string>()
  const updates: Record<string, unknown>[] = []
  const newSession = await handleAcpMessage(
    { jsonrpc: '2.0', id: 10, method: 'session/new', params: {} },
    async () => {
      throw new Error('unused')
    },
    (payload) => updates.push(payload),
    sessions,
  )
  const sessionId = (newSession?.result as { sessionId: string }).sessionId
  assert.ok(sessionId)

  const promptRes = await handleAcpMessage(
    {
      jsonrpc: '2.0',
      id: 11,
      method: 'session/prompt',
      params: { sessionId, prompt: [{ type: 'text', text: 'Run build' }] },
    },
    async ({ onStatus }) => {
      onStatus?.({
        id: 'req-1',
        state: 'waiting_approval',
        message: 'Waiting for host approval in T3 Code.',
      })
      return {
        text: 'Build passed!',
        host: 'Peter',
        mode: 'supervised',
        threadId: 't1',
        conversationId: sessionId,
      }
    },
    (payload) => updates.push(payload),
    sessions,
  )
  assert.deepEqual(promptRes, { jsonrpc: '2.0', id: 11, result: { stopReason: 'end_turn' } })
  assert.equal(updates.length, 2)
  assert.equal(
    ((updates[0]?.params as Record<string, unknown>).update as Record<string, unknown>)
      .sessionUpdate,
    'agent_thought_chunk',
  )
  assert.equal(
    ((updates[1]?.params as Record<string, unknown>).update as Record<string, unknown>)
      .sessionUpdate,
    'agent_message_chunk',
  )
})

test('updater verifies SHA-256 checksums for all skill files and rejects tampered assets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gather-agent-upd-'))
  try {
    await mkdir(dir, { recursive: true })
    const fileMap = new Map<string, string>()
    const sumLines: string[] = []
    for (const fileName of SKILL_FILES) {
      const content = `updated-${fileName}-v2.1.0\n`
      fileMap.set(fileName, content)
      const hash = createHash('sha256').update(content).digest('hex')
      sumLines.push(`${hash}  ${fileName}`)
    }
    const assets = [
      {
        name: 'SHA256SUMS.txt',
        browser_download_url: 'http://127.0.0.1:9999/SHA256SUMS.txt',
      },
      ...SKILL_FILES.map((name) => ({
        name,
        browser_download_url: `http://127.0.0.1:9999/${name}`,
      })),
    ]
    const makeFetch =
      (tamperFile?: string): typeof fetch =>
      async (input) => {
        const url = String(input)
        if (url.endsWith('/releases?per_page=20')) {
          return new Response(
            JSON.stringify([
              {
                tag_name: 'gather-agent-v2.1.0',
                html_url:
                  'https://github.com/PeterNg2333/t3-gather/releases/tag/gather-agent-v2.1.0',
                draft: false,
                prerelease: false,
                assets,
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          )
        }
        if (url.endsWith('/SHA256SUMS.txt')) {
          return new Response(sumLines.join('\n'), { status: 200 })
        }
        const name = url.split('/').pop() ?? ''
        const content = name === tamperFile ? 'TAMPERED_CONTENT' : (fileMap.get(name) ?? '')
        return new Response(content, { status: 200 })
      }

    const check = await checkForUpdate({
      currentVersion: '2.0.0',
      apiBaseUrl: 'http://127.0.0.1:9999',
      fetchFn: makeFetch(),
    })
    assert.equal(check.updateAvailable, true)
    assert.equal(check.latestVersion, '2.1.0')

    await writeFile(join(dir, 'cli.ts'), 'ORIGINAL_CLI')
    await assert.rejects(
      applyUpdate({
        skillDir: dir,
        currentVersion: '2.0.0',
        apiBaseUrl: 'http://127.0.0.1:9999',
        fetchFn: makeFetch('cli.ts'),
      }),
      /checksum mismatch/,
    )
    assert.equal(await readFile(join(dir, 'cli.ts'), 'utf8'), 'ORIGINAL_CLI')

    const applied = await applyUpdate({
      skillDir: dir,
      currentVersion: '2.0.0',
      apiBaseUrl: 'http://127.0.0.1:9999',
      fetchFn: makeFetch(),
    })
    assert.equal(applied.status, 'updated')
    assert.equal(applied.filesUpdated.length, SKILL_FILES.length)
    assert.equal(await readFile(join(dir, 'cli.ts'), 'utf8'), 'updated-cli.ts-v2.1.0\n')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
