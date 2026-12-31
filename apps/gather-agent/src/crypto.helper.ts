import { randomBytes, type webcrypto } from 'node:crypto'
import {
  HASH_PREFIX,
  ID_PATTERN,
  MAX_CLOCK_SKEW_MS,
  MAX_QUESTION_CHARS,
  PROTOCOL_ID,
  TOKEN_PATTERN,
  UID_PATTERN,
} from './constants.ts'
import { isRecord } from './json.helper.ts'
import type {
  DecryptedQuestion,
  DecryptedStatus,
  ParsedRelayTarget,
  WireRequest,
  WireResponse,
  WireStatus,
} from './types.ts'

interface CryptoChannel {
  seal(text: string, direction: 'request' | 'response'): Promise<{ iv: string; ct: string }>
  open(box: { iv: string; ct: string }, direction: 'request' | 'response'): Promise<string>
}

interface HostIdentity {
  readonly pub: string
  readonly privateJwk: webcrypto.JsonWebKey
}

const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url')

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
  const decoded = Buffer.from(value, 'base64url')
  const buffer = new ArrayBuffer(decoded.length)
  const bytes = new Uint8Array(buffer)
  bytes.set(decoded)
  return bytes
}

const generateToken = (): string => randomBytes(24).toString('base64url')

const generateIdentity = async (): Promise<HostIdentity> => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const pub = toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  const privateJwk = (await crypto.subtle.exportKey('jwk', pair.privateKey)) as webcrypto.JsonWebKey
  return { pub, privateJwk }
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
}): readonly string[] => [PROTOCOL_ID, owner, session, callerUid, requestId, hostPub, callerPub]

const deriveChannel = async (
  privateKey: webcrypto.CryptoKey,
  peerPub: string,
  token: string,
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
  const tokenBytes = encoder.encode(token)
  const sharedBytes = new Uint8Array(sharedBits)
  const ikm = new Uint8Array(sharedBytes.length + tokenBytes.length)
  ikm.set(sharedBytes, 0)
  ikm.set(tokenBytes, sharedBytes.length)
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

const parseWireRequest = (raw: string): WireRequest | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1 || parsed.type !== 'req') return null
    if (
      typeof parsed.id !== 'string' ||
      !ID_PATTERN.test(parsed.id) ||
      typeof parsed.pub !== 'string' ||
      typeof parsed.iv !== 'string' ||
      typeof parsed.ct !== 'string'
    ) {
      return null
    }
    return {
      v: 1,
      type: 'req',
      id: parsed.id,
      pub: parsed.pub,
      iv: parsed.iv,
      ct: parsed.ct,
    }
  } catch {
    return null
  }
}

const parseWireInbound = (raw: string): WireResponse | WireStatus | null => {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.v !== 1) return null
    if (parsed.type !== 'res' && parsed.type !== 'status') return null
    if (
      typeof parsed.id !== 'string' ||
      typeof parsed.iv !== 'string' ||
      typeof parsed.ct !== 'string'
    ) {
      return null
    }
    return {
      v: 1,
      type: parsed.type,
      id: parsed.id,
      iv: parsed.iv,
      ct: parsed.ct,
    }
  } catch {
    return null
  }
}

const parseDecryptedQuestion = (
  plain: string,
  expectedId: string,
  now: number,
): DecryptedQuestion | null => {
  try {
    const parsed: unknown = JSON.parse(plain)
    if (!isRecord(parsed) || parsed.id !== expectedId) return null
    if (
      typeof parsed.conversationId !== 'string' ||
      !ID_PATTERN.test(parsed.conversationId) ||
      typeof parsed.question !== 'string' ||
      !parsed.question.trim() ||
      parsed.question.length > MAX_QUESTION_CHARS ||
      typeof parsed.ts !== 'number' ||
      Math.abs(now - parsed.ts) > MAX_CLOCK_SKEW_MS
    ) {
      return null
    }
    return {
      id: parsed.id,
      conversationId: parsed.conversationId,
      question: parsed.question.trim(),
      ts: parsed.ts,
    }
  } catch {
    return null
  }
}

const parseDecryptedStatus = (plain: string, expectedId: string): DecryptedStatus | null => {
  try {
    const parsed: unknown = JSON.parse(plain)
    if (!isRecord(parsed) || parsed.id !== expectedId) return null
    if (
      (parsed.state !== 'running' && parsed.state !== 'waiting_approval') ||
      typeof parsed.message !== 'string'
    ) {
      return null
    }
    return {
      id: parsed.id,
      state: parsed.state,
      message: parsed.message,
    }
  } catch {
    return null
  }
}

const buildRelayUrl = (
  gatherOrigin: string,
  { owner, session, pub }: { owner: string; session: string; pub: string },
): string => {
  const cleanOrigin = gatherOrigin.replace(/\/+$/, '')
  const params = new URLSearchParams({ owner, session, pub })
  return `${cleanOrigin}/${HASH_PREFIX}${params.toString()}`
}

const buildBrowserInviteUrl = (
  gatherOrigin: string,
  { owner, session, secret, pub }: { owner: string; session: string; secret: string; pub: string },
): string => {
  const cleanOrigin = gatherOrigin.replace(/\/+$/, '')
  const params = new URLSearchParams({ owner, session, secret, pub })
  return `${cleanOrigin}/${HASH_PREFIX}${params.toString()}`
}

const parseRelayTarget = (rawUrl: string): ParsedRelayTarget => {
  const trimmed = rawUrl.trim()
  const hashIndex = trimmed.indexOf('#')
  const fragment = hashIndex >= 0 ? trimmed.slice(hashIndex) : trimmed
  const query = fragment.startsWith(HASH_PREFIX)
    ? fragment.slice(HASH_PREFIX.length)
    : fragment.replace(/^#/, '')
  const params = new URLSearchParams(query)
  const owner = params.get('owner') ?? ''
  const session = params.get('session') ?? ''
  const hostPub = params.get('pub') ?? ''
  const secret = params.get('secret') ?? undefined
  if (
    !UID_PATTERN.test(owner) ||
    !TOKEN_PATTERN.test(session) ||
    !TOKEN_PATTERN.test(hostPub) ||
    (secret !== undefined && !TOKEN_PATTERN.test(secret))
  ) {
    throw new Error('Invalid Gather Agent relay URL.')
  }
  return secret ? { owner, session, hostPub, secret } : { owner, session, hostPub }
}

export {
  buildBinding,
  buildBrowserInviteUrl,
  buildRelayUrl,
  deriveChannel,
  fromBase64Url,
  generateIdentity,
  generateToken,
  importPrivateKey,
  parseDecryptedQuestion,
  parseDecryptedStatus,
  parseRelayTarget,
  parseWireInbound,
  parseWireRequest,
  toBase64Url,
}
export type { CryptoChannel, HostIdentity }
