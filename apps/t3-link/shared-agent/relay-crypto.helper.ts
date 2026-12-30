import type { webcrypto } from 'node:crypto'
import { isRecord } from '../json.helper.ts'

const HASH_PREFIX = '#shared-agent?'
const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{1,160}$/
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const MAX_QUESTION_CHARS = 1800
const REQUEST_WINDOW_MS = 120_000

interface RelayTarget {
  readonly owner: string
  readonly session: string
  readonly pub: string
  readonly secret?: string
}

interface EncryptedBox {
  readonly iv: string
  readonly ct: string
}

interface WireRequest {
  readonly v: 1
  readonly type: 'req'
  readonly id: string
  readonly pub: string
  readonly iv: string
  readonly ct: string
}

interface WireResponse {
  readonly v: 1
  readonly type: 'res'
  readonly id: string
  readonly iv: string
  readonly ct: string
}

interface DecryptedQuestion {
  readonly id: string
  readonly conversationId: string
  readonly question: string
  readonly ts: number
}

interface HostKeyPair {
  readonly privateKey: webcrypto.CryptoKey
  readonly privateJwk: webcrypto.JsonWebKey
  readonly pub: string
}

interface CryptoChannel {
  seal(text: string, direction: 'request' | 'response'): Promise<EncryptedBox>
  open(box: EncryptedBox, direction: 'request' | 'response'): Promise<string>
}

const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
  const decoded = Buffer.from(value, 'base64url')
  const buffer = new ArrayBuffer(decoded.length)
  const bytes = new Uint8Array(buffer)
  bytes.set(decoded)
  return bytes
}

const generateToken = (): string => {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return `gat_${toBase64Url(bytes)}`
}

const generateIdentity = async (): Promise<HostKeyPair> => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  return { privateKey: pair.privateKey, privateJwk, pub: toBase64Url(raw) }
}

const importPrivateKey = (jwk: webcrypto.JsonWebKey): Promise<webcrypto.CryptoKey> =>
  crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])

const buildBinding = ({
  owner,
  session,
  callerUid,
  requestId,
  hostPub,
  callerPub,
}: {
  owner: string
  session: string
  callerUid: string
  requestId: string
  hostPub: string
  callerPub: string
}): readonly string[] => [
  'gather-shared-v1',
  owner,
  session,
  callerUid,
  requestId,
  hostPub,
  callerPub,
]

const deriveChannel = async (
  privateKey: webcrypto.CryptoKey,
  peerPub: string,
  secret: string,
  binding: readonly string[],
): Promise<CryptoChannel> => {
  const peerKey = await crypto.subtle.importKey(
    'raw',
    fromBase64Url(peerPub),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerKey },
    privateKey,
    256,
  )
  const encoder = new TextEncoder()
  const aad = encoder.encode(JSON.stringify(binding))
  const secretBytes = encoder.encode(secret)
  const sharedBytes = new Uint8Array(sharedBits)
  const ikm = new Uint8Array(sharedBytes.length + secretBytes.length)
  ikm.set(sharedBytes, 0)
  ikm.set(secretBytes, sharedBytes.length)
  const baseKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey'])

  const deriveKey = (direction: 'request' | 'response') =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: aad,
        info: encoder.encode(`t3-gather-shared-agent:${direction}`),
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    )

  return {
    async seal(text, direction) {
      const iv = new Uint8Array(12)
      crypto.getRandomValues(iv)
      const cipher = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: aad },
        await deriveKey(direction),
        encoder.encode(text),
      )
      return { iv: toBase64Url(iv), ct: toBase64Url(new Uint8Array(cipher)) }
    },
    async open(box, direction) {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(box.iv), additionalData: aad },
        await deriveKey(direction),
        fromBase64Url(box.ct),
      )
      return new TextDecoder().decode(plain)
    },
  }
}

const hasStrings = (record: Record<string, unknown>, keys: readonly string[]): boolean =>
  keys.every((key) => typeof record[key] === 'string')

const parseWireRequest = (raw: string): WireRequest | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1 || parsed.type !== 'req') return null
    if (!hasStrings(parsed, ['id', 'pub', 'iv', 'ct'])) return null
    return {
      v: 1,
      type: 'req',
      id: parsed.id as string,
      pub: parsed.pub as string,
      iv: parsed.iv as string,
      ct: parsed.ct as string,
    }
  } catch {
    return null
  }
}

const parseWireResponse = (raw: string): WireResponse | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1 || parsed.type !== 'res') return null
    if (!hasStrings(parsed, ['id', 'iv', 'ct'])) return null
    return {
      v: 1,
      type: 'res',
      id: parsed.id as string,
      iv: parsed.iv as string,
      ct: parsed.ct as string,
    }
  } catch {
    return null
  }
}

const parseDecryptedQuestion = (
  plain: string,
  expectedId: string,
  now: number,
  windowMs = REQUEST_WINDOW_MS,
): DecryptedQuestion | null => {
  try {
    const parsed: unknown = JSON.parse(plain)
    if (!isRecord(parsed) || parsed.id !== expectedId) return null
    if (!hasStrings(parsed, ['conversationId', 'question'])) return null
    if (typeof parsed.ts !== 'number') return null
    const question = (parsed.question as string).trim()
    const fresh = Math.abs(now - parsed.ts) <= windowMs
    if (!fresh || !question || question.length > MAX_QUESTION_CHARS) return null
    return {
      id: expectedId,
      conversationId: parsed.conversationId as string,
      question,
      ts: parsed.ts,
    }
  } catch {
    return null
  }
}

const buildRelayUrl = (origin: string, target: Omit<RelayTarget, 'secret'>): string => {
  const params = new URLSearchParams({
    owner: target.owner,
    session: target.session,
    pub: target.pub,
  })
  return `${origin.replace(/\/+$/, '')}/${HASH_PREFIX}${params.toString()}`
}

const buildBrowserInviteUrl = (origin: string, target: Required<RelayTarget>): string => {
  const params = new URLSearchParams({
    owner: target.owner,
    session: target.session,
    secret: target.secret,
    pub: target.pub,
  })
  return `${origin.replace(/\/+$/, '')}/${HASH_PREFIX}${params.toString()}`
}

const parseRelayUrl = (raw: string): RelayTarget => {
  const trimmed = raw.trim()
  const hashIndex = trimmed.indexOf('#')
  const fragment = hashIndex >= 0 ? trimmed.slice(hashIndex) : trimmed
  const query = fragment.startsWith(HASH_PREFIX)
    ? fragment.slice(HASH_PREFIX.length)
    : fragment.replace(/^#/, '')
  const params = new URLSearchParams(query)
  const owner = params.get('owner') ?? ''
  const session = params.get('session') ?? ''
  const pub = params.get('pub') ?? ''
  const secret = params.get('secret') ?? undefined
  if (
    !UID_PATTERN.test(owner) ||
    !TOKEN_PATTERN.test(session) ||
    !TOKEN_PATTERN.test(pub) ||
    (secret !== undefined && !TOKEN_PATTERN.test(secret))
  ) {
    throw new Error('Invalid Shared Agent URL.')
  }
  return secret ? { owner, session, pub, secret } : { owner, session, pub }
}

export {
  buildBinding,
  buildBrowserInviteUrl,
  buildRelayUrl,
  deriveChannel,
  generateIdentity,
  generateToken,
  importPrivateKey,
  parseDecryptedQuestion,
  parseRelayUrl,
  parseWireRequest,
  parseWireResponse,
}
export type {
  CryptoChannel,
  DecryptedQuestion,
  EncryptedBox,
  HostKeyPair,
  RelayTarget,
  WireRequest,
  WireResponse,
}
