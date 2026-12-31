import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { buildRtdbUrl, exchangeRefreshToken, waitForGatherAuth } from '../src/auth.helper.ts'
import {
  buildBinding,
  buildRelayUrl,
  deriveChannel,
  generateIdentity,
  generateToken,
  importPrivateKey,
  parseDecryptedQuestion,
  parseDecryptedStatus,
  parseRelayTarget,
  parseWireInbound,
  parseWireRequest,
  toBase64Url,
} from '../src/crypto.helper.ts'

test('ECDH + HKDF + AES-GCM encrypts and decrypts request, status, and response packets', async () => {
  const host = await generateIdentity()
  const hostPrivate = await importPrivateKey(host.privateJwk)
  const callerPair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const callerPub = toBase64Url(
    new Uint8Array(await crypto.subtle.exportKey('raw', callerPair.publicKey)),
  )
  const token = generateToken()
  const requestId = randomUUID()
  const binding = buildBinding({
    owner: 'host-uid-1',
    session: 'session-1',
    callerUid: 'caller-uid-1',
    requestId,
    hostPub: host.pub,
    callerPub,
  })

  const callerChannel = await deriveChannel(callerPair.privateKey, host.pub, token, binding)
  const hostChannel = await deriveChannel(hostPrivate, callerPub, token, binding)

  const now = 1_800_000_000_000
  const reqBox = await callerChannel.seal(
    JSON.stringify({ id: requestId, conversationId: 'conv-1', question: 'Check status', ts: now }),
    'request',
  )
  const wireReq = parseWireRequest(
    JSON.stringify({
      v: 1,
      type: 'req',
      id: requestId,
      pub: callerPub,
      iv: reqBox.iv,
      ct: reqBox.ct,
    }),
  )
  assert.ok(wireReq)
  const openedReq = parseDecryptedQuestion(
    await hostChannel.open(wireReq, 'request'),
    requestId,
    now,
  )
  assert.deepEqual(openedReq, {
    id: requestId,
    conversationId: 'conv-1',
    question: 'Check status',
    ts: now,
  })

  const statusBox = await hostChannel.seal(
    JSON.stringify({
      id: requestId,
      state: 'waiting_approval',
      message: 'Waiting for host approval in T3 Code.',
    }),
    'response',
  )
  const wireStatus = parseWireInbound(
    JSON.stringify({ v: 1, type: 'status', id: requestId, iv: statusBox.iv, ct: statusBox.ct }),
  )
  assert.ok(wireStatus && wireStatus.type === 'status')
  assert.deepEqual(
    parseDecryptedStatus(await callerChannel.open(wireStatus, 'response'), requestId),
    {
      id: requestId,
      state: 'waiting_approval',
      message: 'Waiting for host approval in T3 Code.',
    },
  )

  const wrongTokenChannel = await deriveChannel(hostPrivate, callerPub, generateToken(), binding)
  await assert.rejects(wrongTokenChannel.open(wireReq, 'request'))

  const wrongUidBinding = buildBinding({
    owner: 'host-uid-1',
    session: 'session-1',
    callerUid: 'other-uid',
    requestId,
    hostPub: host.pub,
    callerPub,
  })
  const wrongUidChannel = await deriveChannel(hostPrivate, callerPub, token, wrongUidBinding)
  await assert.rejects(wrongUidChannel.open(wireReq, 'request'))

  assert.equal(
    parseDecryptedQuestion(
      JSON.stringify({ id: requestId, conversationId: 'conv-1', question: 'Stale', ts: now }),
      requestId,
      now + 10 * 60_000,
    ),
    null,
  )
})

test('relay URL builder and parser round-trip and reject invalid URLs', () => {
  const url = buildRelayUrl('https://t3-gather-daddc576.web.app/', {
    owner: 'owner_1',
    session: 'sess-1',
    pub: 'pub_key_abc',
  })
  assert.deepEqual(parseRelayTarget(url), {
    owner: 'owner_1',
    session: 'sess-1',
    hostPub: 'pub_key_abc',
  })
  assert.throws(() => parseRelayTarget('https://example.com/#shared-agent?owner=bad%20uid'))
  assert.equal(
    buildRtdbUrl('https://demo.firebaseio.com', '/relay/a/b', 'tok-1'),
    'https://demo.firebaseio.com/relay/a/b.json?auth=tok-1',
  )
})

test('waitForGatherAuth rejects unauthorized origins and accepts matching state', async () => {
  const origin = 'http://127.0.0.1:5173'
  let readyUrl = ''
  let readyPort = 0
  const authPromise = waitForGatherAuth({
    gatherOrigin: origin,
    role: 'caller',
    ports: [0],
    timeoutMs: 5_000,
    onReady: (url, port) => {
      readyUrl = url
      readyPort = port
    },
  })
  await new Promise((resolve) => setTimeout(resolve, 50))
  assert.ok(readyPort > 0)
  const state = new URLSearchParams(readyUrl.split('?')[1] ?? '').get('state') ?? ''
  assert.ok(state.length >= 16)

  const evilOrigin = await fetch(`http://127.0.0.1:${readyPort}/callback`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ state }),
  })
  assert.equal(evilOrigin.status, 403)

  const badState = await fetch(`http://127.0.0.1:${readyPort}/callback`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: 'wrong-state', uid: 'u1' }),
  })
  assert.equal(badState.status, 400)

  const okResponse = await fetch(`http://127.0.0.1:${readyPort}/callback`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      state,
      uid: 'simpo-uid',
      email: 'simpo@example.com',
      displayName: 'Simpo',
      refreshToken: 'ref-1',
      apiKey: 'fake-key',
      databaseUrl: 'https://demo.firebaseio.com',
    }),
  })
  assert.equal(okResponse.status, 200)
  const payload = await authPromise
  assert.equal(payload.uid, 'simpo-uid')
  assert.equal(payload.email, 'simpo@example.com')
})

test('exchangeRefreshToken uses emulator origin when configured and rejects errors', async () => {
  let calledUrl = ''
  const fakeFetch: typeof fetch = async (input) => {
    calledUrl = String(input)
    return new Response(JSON.stringify({ id_token: 'id-123', expires_in: '3600' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  const token = await exchangeRefreshToken(
    {
      apiKey: 'k1',
      refreshToken: 'r1',
      authEmulatorOrigin: 'http://127.0.0.1:9099',
    },
    fakeFetch,
    1_000,
  )
  assert.equal(calledUrl, 'http://127.0.0.1:9099/securetoken.googleapis.com/v1/token?key=k1')
  assert.equal(token.idToken, 'id-123')
  assert.equal(token.expiresAt, 3_601_000)

  await assert.rejects(
    exchangeRefreshToken(
      { apiKey: 'k1', refreshToken: 'r1' },
      async () => new Response(JSON.stringify({ error: 'INVALID' }), { status: 400 }),
    ),
    /expired/,
  )
})
