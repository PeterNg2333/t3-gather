import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  APPROVAL_WAIT_TIMEOUT_MS,
  ASK_TIMEOUT_MS,
  CHANNEL_PREFIX,
  DEFAULT_GATHER_ORIGIN,
  GATHER_AGENT_VERSION,
  MAX_QUESTION_CHARS,
  PEER_NAME_PATTERN,
  STATUS_UPDATE_TIMEOUT_MS,
  TOKEN_PATTERN,
} from './constants.ts'
import {
  buildRtdbUrl,
  exchangeRefreshToken,
  openBrowserUrl,
  waitForGatherAuth,
} from './auth.helper.ts'
import {
  buildBinding,
  deriveChannel,
  parseDecryptedStatus,
  parseRelayTarget,
  parseWireInbound,
  toBase64Url,
} from './crypto.helper.ts'
import { createLineSplitter, encodeJsonLine, isRecord } from './json.helper.ts'
import { registerAcpPeerProvider } from './sandbox.helper.ts'
import type {
  AgentMode,
  AgentReply,
  ClientConfigStore,
  ClientPeerConfig,
  DecryptedStatus,
  WireResponse,
  WireStatus,
} from './types.ts'
import { checkForUpdate } from './updater.ts'

const clientConfigPath = (env: NodeJS.ProcessEnv = process.env): string =>
  resolve(env.GATHER_AGENT_CLIENT_CONFIG ?? join(homedir(), '.gather-agent', 'client.json'))

const parsePeerConfig = (name: string, raw: unknown): ClientPeerConfig | null => {
  if (
    !isRecord(raw) ||
    typeof raw.url !== 'string' ||
    typeof raw.owner !== 'string' ||
    typeof raw.session !== 'string' ||
    typeof raw.hostPub !== 'string' ||
    typeof raw.token !== 'string' ||
    typeof raw.uid !== 'string' ||
    typeof raw.email !== 'string' ||
    typeof raw.displayName !== 'string' ||
    typeof raw.refreshToken !== 'string' ||
    typeof raw.apiKey !== 'string' ||
    typeof raw.databaseUrl !== 'string' ||
    typeof raw.conversationId !== 'string'
  ) {
    return null
  }
  const authEmulatorOrigin =
    typeof raw.authEmulatorOrigin === 'string' && raw.authEmulatorOrigin
      ? raw.authEmulatorOrigin
      : undefined
  return {
    name,
    url: raw.url,
    owner: raw.owner,
    session: raw.session,
    hostPub: raw.hostPub,
    token: raw.token,
    uid: raw.uid,
    email: raw.email,
    displayName: raw.displayName,
    refreshToken: raw.refreshToken,
    apiKey: raw.apiKey,
    databaseUrl: raw.databaseUrl,
    ...(authEmulatorOrigin ? { authEmulatorOrigin } : {}),
    conversationId: raw.conversationId,
  }
}

const readClientStore = async (filePath = clientConfigPath()): Promise<ClientConfigStore> => {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(filePath, 'utf8'))
  } catch {
    throw new Error('Gather Agent client is not configured. Run `login` first.')
  }
  if (!isRecord(raw) || raw.version !== 2 || !isRecord(raw.peers)) {
    throw new Error('Invalid Gather Agent client config. Run `login` again.')
  }
  const peers: Record<string, ClientPeerConfig> = {}
  for (const [name, entry] of Object.entries(raw.peers)) {
    const parsed = parsePeerConfig(name, entry)
    if (parsed) peers[name] = parsed
  }
  const names = Object.keys(peers)
  if (names.length === 0) {
    throw new Error('No connected teammate peers configured. Run `login` first.')
  }
  const defaultPeer =
    typeof raw.defaultPeer === 'string' && peers[raw.defaultPeer]
      ? raw.defaultPeer
      : (names[0] ?? 'default')
  return { version: 2, defaultPeer, peers }
}

const writeClientStore = async (
  store: ClientConfigStore,
  filePath = clientConfigPath(),
): Promise<void> => {
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 })
}

const resolvePeer = (store: ClientConfigStore, peerName?: string): ClientPeerConfig => {
  const target = peerName?.trim() || store.defaultPeer
  const found = store.peers[target]
  if (!found) {
    const available = Object.keys(store.peers).join(', ')
    throw new Error(`Unknown peer "${target}". Available peers: ${available}`)
  }
  return found
}

const extractInboundPacket = (
  eventType: string,
  rawData: string,
  requestId: string,
): WireResponse | WireStatus | null => {
  if (eventType !== 'put' && eventType !== 'patch') return null
  let parsed: unknown
  try {
    parsed = JSON.parse(rawData)
  } catch {
    return null
  }
  if (!isRecord(parsed) || typeof parsed.data !== 'string') return null
  const packet = parseWireInbound(parsed.data)
  return packet && packet.id === requestId ? packet : null
}

const waitForEncryptedReply = async ({
  databaseUrl,
  channel,
  uid,
  owner,
  idToken,
  requestId,
  fetchFn,
  timeoutMs,
  approvalTimeoutMs,
  onEncryptedStatus,
}: {
  databaseUrl: string
  channel: string
  uid: string
  owner: string
  idToken: string
  requestId: string
  fetchFn: typeof fetch
  timeoutMs: number
  approvalTimeoutMs: number
  onEncryptedStatus?: (packet: WireStatus) => Promise<void>
}): Promise<WireResponse> => {
  const controller = new AbortController()
  let timer = setTimeout(() => controller.abort(), timeoutMs)
  const extendForApproval = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => controller.abort(), approvalTimeoutMs)
  }
  const url = buildRtdbUrl(databaseUrl, `relay/${channel}/${uid}/${owner}`, idToken)
  try {
    const response = await fetchFn(url, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    })
    if (!response.ok || !response.body) {
      throw new Error(`Relay stream failed (${response.status}).`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let eventType = 'message'
    const dataLines: string[] = []
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (line === '') {
            if (dataLines.length > 0) {
              const payload = dataLines.join('\n')
              dataLines.length = 0
              const packet = extractInboundPacket(eventType, payload, requestId)
              if (packet?.type === 'status') {
                extendForApproval()
                await onEncryptedStatus?.(packet)
              } else if (packet?.type === 'res') {
                return packet
              }
            }
            eventType = 'message'
            continue
          }
          if (line.startsWith('event:')) eventType = line.slice(6).trim()
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
        }
      }
      throw new Error('Relay stream ended before the host replied.')
    } finally {
      reader.releaseLock()
    }
  } catch (caught) {
    if (controller.signal.aborted) {
      throw new Error('Timed out waiting for the host Gather Agent.', { cause: caught })
    }
    throw caught
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
}

const askPeerAgent = async ({
  question,
  peer,
  newConversation = false,
  conversationId,
  configPath = clientConfigPath(),
  fetchFn = globalThis.fetch.bind(globalThis),
  now = Date.now,
  timeoutMs = ASK_TIMEOUT_MS,
  approvalTimeoutMs = APPROVAL_WAIT_TIMEOUT_MS,
  onStatus,
}: {
  question: string
  peer?: string
  newConversation?: boolean
  conversationId?: string
  configPath?: string
  fetchFn?: typeof fetch
  now?: () => number
  timeoutMs?: number
  approvalTimeoutMs?: number
  onStatus?: (status: DecryptedStatus) => void
}): Promise<AgentReply> => {
  const trimmed = question.trim()
  if (!trimmed || trimmed.length > MAX_QUESTION_CHARS) {
    throw new Error(`Question must be 1 to ${MAX_QUESTION_CHARS} characters.`)
  }
  const store = await readClientStore(configPath)
  let target = resolvePeer(store, peer)
  const activeConversationId = conversationId?.trim()
    ? conversationId.trim()
    : newConversation
      ? randomUUID()
      : target.conversationId
  if (!conversationId && newConversation) {
    target = { ...target, conversationId: activeConversationId }
    await writeClientStore(
      { ...store, peers: { ...store.peers, [target.name]: target } },
      configPath,
    )
  }
  const { idToken } = await exchangeRefreshToken(target, fetchFn, now())
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const callerPub = toBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)),
  )
  const requestId = randomUUID()
  const binding = buildBinding({
    owner: target.owner,
    session: target.session,
    callerUid: target.uid,
    requestId,
    hostPub: target.hostPub,
    callerPub,
  })
  const cryptoChannel = await deriveChannel(pair.privateKey, target.hostPub, target.token, binding)
  const box = await cryptoChannel.seal(
    JSON.stringify({
      id: requestId,
      conversationId: activeConversationId,
      question: trimmed,
      ts: now(),
    }),
    'request',
  )
  const channel = `${CHANNEL_PREFIX}~${target.session}`
  const replyWaiter = waitForEncryptedReply({
    databaseUrl: target.databaseUrl,
    channel,
    uid: target.uid,
    owner: target.owner,
    idToken,
    requestId,
    fetchFn,
    timeoutMs,
    approvalTimeoutMs,
    onEncryptedStatus: async (packet) => {
      try {
        const plain = await cryptoChannel.open(packet, 'response')
        const parsed = parseDecryptedStatus(plain, requestId)
        if (parsed) onStatus?.(parsed)
      } catch {
        return
      }
    },
  })
  const wireRequest = {
    v: 1,
    type: 'req',
    id: requestId,
    pub: callerPub,
    iv: box.iv,
    ct: box.ct,
  }
  const sendUrl = buildRtdbUrl(
    target.databaseUrl,
    `relay/${channel}/${target.owner}/${target.uid}`,
    idToken,
  )
  const putResponse = await fetchFn(sendUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(JSON.stringify(wireRequest)),
  })
  if (!putResponse.ok) {
    throw new Error(`Relay request rejected (${putResponse.status}). Check your Google account.`)
  }
  const wireResponse = await replyWaiter
  const plain: unknown = JSON.parse(await cryptoChannel.open(wireResponse, 'response'))
  if (!isRecord(plain) || plain.id !== requestId) {
    throw new Error('Invalid encrypted reply from host.')
  }
  if (typeof plain.error === 'string') throw new Error(plain.error)
  if (typeof plain.text !== 'string') throw new Error('Invalid encrypted reply from host.')
  const mode: AgentMode = plain.mode === 'supervised' ? 'supervised' : 'read-only'
  return {
    text: plain.text,
    host: typeof plain.host === 'string' ? plain.host : target.name,
    mode,
    threadId: typeof plain.threadId === 'string' ? plain.threadId : '',
    conversationId: activeConversationId,
  }
}

const handleMcpMessage = async (
  raw: unknown,
  deps: {
    ask: (options: {
      question: string
      peer?: string
      newConversation?: boolean
    }) => Promise<AgentReply>
    listPeers: () => Promise<{ defaultPeer: string; peers: readonly string[] }>
  },
): Promise<Record<string, unknown> | null> => {
  if (!isRecord(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') return null
  const id = raw.id
  if (raw.method === 'notifications/initialized' || id === undefined || id === null) return null
  if (raw.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'gather-agent', version: GATHER_AGENT_VERSION },
      },
    }
  }
  if (raw.method === 'ping') return { jsonrpc: '2.0', id, result: {} }
  if (raw.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'ask_shared_agent',
            description:
              'Ask a teammate’s isolated Gather Agent over the T3 Gather end-to-end encrypted relay.',
            inputSchema: {
              type: 'object',
              properties: {
                question: {
                  type: 'string',
                  description: 'Question or request for the teammate agent (max 1800 characters).',
                },
                peer: {
                  type: 'string',
                  description: 'Optional teammate peer name configured via login.',
                },
                newConversation: {
                  type: 'boolean',
                  description: 'Start a fresh conversation thread instead of continuing.',
                },
              },
              required: ['question'],
            },
          },
          {
            name: 'list_shared_agents',
            description: 'List configured teammate Gather Agent peers available to call.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    }
  }
  if (raw.method === 'tools/call') {
    const params = isRecord(raw.params) ? raw.params : {}
    const name = params.name
    const args = isRecord(params.arguments) ? params.arguments : {}
    if (name === 'list_shared_agents') {
      try {
        const info = await deps.listPeers()
        return {
          jsonrpc: '2.0',
          id,
          result: { isError: false, content: [{ type: 'text', text: JSON.stringify(info) }] },
        }
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : 'Failed to list peers.'
        return {
          jsonrpc: '2.0',
          id,
          result: { isError: true, content: [{ type: 'text', text: message }] },
        }
      }
    }
    if (name !== 'ask_shared_agent' || typeof args.question !== 'string') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'Unknown tool or missing question string.' }],
        },
      }
    }
    try {
      const reply = await deps.ask({
        question: args.question,
        ...(typeof args.peer === 'string' && args.peer.trim() ? { peer: args.peer.trim() } : {}),
        newConversation: args.newConversation === true,
      })
      return {
        jsonrpc: '2.0',
        id,
        result: { isError: false, content: [{ type: 'text', text: reply.text }] },
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Gather Agent request failed.'
      return {
        jsonrpc: '2.0',
        id,
        result: { isError: true, content: [{ type: 'text', text: message }] },
      }
    }
  }
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${raw.method}` },
  }
}

const extractAcpPromptText = (prompt: unknown): string => {
  if (!Array.isArray(prompt)) return ''
  const parts: string[] = []
  for (const item of prompt) {
    if (isRecord(item) && item.type === 'text' && typeof item.text === 'string') {
      parts.push(item.text)
    }
  }
  return parts.join('\n').trim()
}

const handleAcpMessage = async (
  raw: unknown,
  askFn: (options: {
    question: string
    conversationId?: string
    onStatus?: (status: DecryptedStatus) => void
  }) => Promise<AgentReply>,
  notify: (payload: Record<string, unknown>) => void,
  sessions: Set<string>,
): Promise<Record<string, unknown> | null> => {
  if (!isRecord(raw) || raw.jsonrpc !== '2.0' || typeof raw.method !== 'string') return null
  const id = raw.id
  if (raw.method === 'session/cancel' || id === undefined || id === null) return null
  const params = isRecord(raw.params) ? raw.params : {}
  if (raw.method === 'initialize') {
    const requestedVersion =
      typeof params.protocolVersion === 'number' && params.protocolVersion >= 1
        ? params.protocolVersion
        : 1
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: requestedVersion,
        agentInfo: { name: 'gather-agent', version: GATHER_AGENT_VERSION },
        agentCapabilities: {},
        authMethods: [],
      },
    }
  }
  if (raw.method === 'session/new') {
    const sessionId = randomUUID()
    sessions.add(sessionId)
    return { jsonrpc: '2.0', id, result: { sessionId } }
  }
  if (raw.method === 'session/prompt') {
    const sessionId = typeof params.sessionId === 'string' ? params.sessionId : ''
    if (!sessionId || !sessions.has(sessionId)) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: 'Unknown ACP sessionId.' } }
    }
    const question = extractAcpPromptText(params.prompt)
    if (!question) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'ACP prompt requires at least one text block.' },
      }
    }
    try {
      const reply = await askFn({
        question,
        conversationId: sessionId,
        onStatus: (status) => {
          notify({
            jsonrpc: '2.0',
            method: 'session/update',
            params: {
              sessionId,
              update: {
                sessionUpdate: 'agent_thought_chunk',
                content: { type: 'text', text: `[${status.state}] ${status.message}\n` },
              },
            },
          })
        },
      })
      notify({
        jsonrpc: '2.0',
        method: 'session/update',
        params: {
          sessionId,
          update: {
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text: reply.text },
          },
        },
      })
      return { jsonrpc: '2.0', id, result: { stopReason: 'end_turn' } }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Gather Agent request failed.'
      return { jsonrpc: '2.0', id, error: { code: -32000, message } }
    }
  }
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${raw.method}` },
  }
}

const runAcpServer = (peer: string | undefined, configPath = clientConfigPath()): void => {
  const sessions = new Set<string>()
  const send = (payload: Record<string, unknown>): void => {
    process.stdout.write(encodeJsonLine(payload))
  }
  process.stdin.setEncoding('utf8').on(
    'data',
    createLineSplitter((line) => {
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        return
      }
      void handleAcpMessage(
        parsed,
        (options) => askPeerAgent({ ...options, peer, configPath }),
        send,
        sessions,
      ).then((response) => {
        if (response) send(response)
      })
    }),
  )
}

const runMcpServer = (defaultPeer: string | undefined, configPath = clientConfigPath()): void => {
  process.stdin.setEncoding('utf8').on(
    'data',
    createLineSplitter((line) => {
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        return
      }
      void handleMcpMessage(parsed, {
        ask: (options) =>
          askPeerAgent({
            ...options,
            peer: options.peer ?? defaultPeer,
            configPath,
          }),
        listPeers: async () => {
          const store = await readClientStore(configPath)
          return { defaultPeer: store.defaultPeer, peers: Object.keys(store.peers) }
        },
      }).then((response) => {
        if (response) process.stdout.write(encodeJsonLine(response))
      })
    }),
  )
}

const readFlag = (args: readonly string[], name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const resolveGatherOrigin = (rawUrl: string, override?: string): string => {
  if (override) return override.replace(/\/+$/, '')
  try {
    return new URL(rawUrl).origin
  } catch {
    return DEFAULT_GATHER_ORIGIN
  }
}

const runClientLogin = async (
  args: readonly string[],
  configPath = clientConfigPath(),
): Promise<void> => {
  const rawUrl = readFlag(args, '--url')
  if (!rawUrl) {
    throw new Error(
      'Usage: node cli.ts login [--peer <name>] --url "<relay-url>" --token "<token>"',
    )
  }
  const peerName = (readFlag(args, '--peer') ?? 'default').trim()
  if (!PEER_NAME_PATTERN.test(peerName)) {
    throw new Error('Peer name must be 1 to 48 letters, digits, hyphens, or underscores.')
  }
  const target = parseRelayTarget(rawUrl)
  const token = (readFlag(args, '--token') ?? target.secret ?? '').trim()
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error('Provide a valid --token issued for your Google account.')
  }
  const gatherOrigin = resolveGatherOrigin(rawUrl, readFlag(args, '--origin'))
  const auth = await waitForGatherAuth({
    gatherOrigin,
    role: 'caller',
    onReady: (authUrl) => {
      console.log(`Open T3 Gather in your browser and approve Google sign-in:\n${authUrl}`)
      openBrowserUrl(authUrl)
    },
  })
  const peerConfig: ClientPeerConfig = {
    name: peerName,
    url: rawUrl,
    owner: target.owner,
    session: target.session,
    hostPub: target.hostPub,
    token,
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
    refreshToken: auth.refreshToken,
    apiKey: auth.apiKey,
    databaseUrl: auth.databaseUrl,
    ...(auth.authEmulatorOrigin ? { authEmulatorOrigin: auth.authEmulatorOrigin } : {}),
    conversationId: randomUUID(),
  }
  const existing = await readClientStore(configPath).catch(() => null)
  const nextStore: ClientConfigStore = {
    version: 2,
    defaultPeer: existing ? existing.defaultPeer : peerName,
    peers: { ...(existing?.peers ?? {}), [peerName]: peerConfig },
  }
  await writeClientStore(nextStore, configPath)
  console.log(
    JSON.stringify(
      {
        status: 'connected',
        peer: peerName,
        account: auth.email || auth.uid,
        uid: auth.uid,
        hostUid: target.owner,
        configPath,
      },
      null,
      2,
    ),
  )
}

const runClientConnect = async (
  args: readonly string[],
  configPath = clientConfigPath(),
): Promise<void> => {
  const rawUrl = readFlag(args, '--url')
  if (!rawUrl) {
    throw new Error(
      'Usage: node cli.ts connect [--peer <name>] --url "<relay-url>" --token "<token>" [--no-register-acp]',
    )
  }
  const peerName = (readFlag(args, '--peer') ?? 'default').trim()
  if (!PEER_NAME_PATTERN.test(peerName)) {
    throw new Error('Peer name must be 1 to 48 letters, digits, hyphens, or underscores.')
  }
  const target = parseRelayTarget(rawUrl)
  const token = (readFlag(args, '--token') ?? target.secret ?? '').trim()
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error('Provide a valid --token issued for your Google account.')
  }
  const gatherOrigin = resolveGatherOrigin(rawUrl, readFlag(args, '--origin'))
  const auth = await waitForGatherAuth({
    gatherOrigin,
    role: 'caller',
    onReady: (authUrl) => {
      console.log(`Open T3 Gather in your browser and approve Google sign-in:\n${authUrl}`)
      openBrowserUrl(authUrl)
    },
  })
  const peerConfig: ClientPeerConfig = {
    name: peerName,
    url: rawUrl,
    owner: target.owner,
    session: target.session,
    hostPub: target.hostPub,
    token,
    uid: auth.uid,
    email: auth.email,
    displayName: auth.displayName,
    refreshToken: auth.refreshToken,
    apiKey: auth.apiKey,
    databaseUrl: auth.databaseUrl,
    ...(auth.authEmulatorOrigin ? { authEmulatorOrigin: auth.authEmulatorOrigin } : {}),
    conversationId: randomUUID(),
  }
  const existing = await readClientStore(configPath).catch(() => null)
  const nextStore: ClientConfigStore = {
    version: 2,
    defaultPeer: existing ? existing.defaultPeer : peerName,
    peers: { ...(existing?.peers ?? {}), [peerName]: peerConfig },
  }
  await writeClientStore(nextStore, configPath)
  const cliPath = fileURLToPath(new URL('./cli.ts', import.meta.url))
  const acpRegistration = args.includes('--no-register-acp')
    ? { providerId: null, registered: false }
    : await registerAcpPeerProvider({ peer: peerName, cliPath })
  console.log(
    JSON.stringify(
      {
        status: 'connected',
        peer: peerName,
        account: auth.email || auth.uid,
        uid: auth.uid,
        hostUid: target.owner,
        acpProviderId: acpRegistration.providerId,
        acpRegisteredInT3: acpRegistration.registered,
        configPath,
      },
      null,
      2,
    ),
  )
}

const runClientAsk = async (
  args: readonly string[],
  configPath = clientConfigPath(),
): Promise<void> => {
  const newConversation = args.includes('--new')
  const asJson = args.includes('--json')
  const peer = readFlag(args, '--peer')
  const questionParts: string[] = []
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? ''
    if (arg === '--new' || arg === '--json') continue
    if (arg === '--peer') {
      i += 1
      continue
    }
    questionParts.push(arg)
  }
  const reply = await askPeerAgent({
    question: questionParts.join(' '),
    peer,
    newConversation,
    configPath,
    onStatus: (status) => {
      process.stderr.write(`[${status.state}] ${status.message}\n`)
    },
  })
  if (asJson) {
    console.log(JSON.stringify(reply, null, 2))
    return
  }
  console.log(reply.text)
}

const runClientPeers = async (configPath = clientConfigPath()): Promise<void> => {
  const store = await readClientStore(configPath)
  console.log(
    JSON.stringify(
      {
        defaultPeer: store.defaultPeer,
        peers: Object.values(store.peers).map((peer) => ({
          name: peer.name,
          account: peer.email || peer.uid,
          hostUid: peer.owner,
          tokenPreview: `${peer.token.slice(0, 10)}...${peer.token.slice(-4)}`,
        })),
      },
      null,
      2,
    ),
  )
}

const runClientStatus = async (configPath = clientConfigPath()): Promise<void> => {
  const store = await readClientStore(configPath)
  const update = await checkForUpdate({ timeoutMs: STATUS_UPDATE_TIMEOUT_MS }).catch(() => null)
  console.log(
    JSON.stringify(
      {
        version: GATHER_AGENT_VERSION,
        defaultPeer: store.defaultPeer,
        peers: Object.keys(store.peers),
        configPath,
        update,
      },
      null,
      2,
    ),
  )
}

export {
  askPeerAgent,
  clientConfigPath,
  handleAcpMessage,
  handleMcpMessage,
  readClientStore,
  resolvePeer,
  runAcpServer,
  runClientAsk,
  runClientConnect,
  runClientLogin,
  runClientPeers,
  runClientStatus,
  runMcpServer,
  writeClientStore,
}
