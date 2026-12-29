import { SHARED_AGENT_CONFIG } from './constants.ts'

interface SharedInvite {
  readonly owner: string
  readonly session: string
  readonly secret: string
  readonly pub: string
}

interface EncryptedBox {
  readonly iv: string
  readonly ct: string
}

interface KeyIdentity {
  readonly privateKey: CryptoKey
  readonly pub: string
}

interface CryptoChannel {
  seal(text: string, direction: 'request' | 'response'): Promise<EncryptedBox>
  open(box: EncryptedBox, direction: 'request' | 'response'): Promise<string>
}

const TOKEN_PATTERN = /^[a-zA-Z0-9_-]{1,160}$/

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

const fromBase64Url = (value: string): Uint8Array<ArrayBuffer> => {
  const padded = value
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=')
  const binary = atob(padded)
  const buffer = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buffer)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

const generateSecret = (): string => {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return toBase64Url(bytes)
}

const generateIdentity = async (): Promise<KeyIdentity> => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  return { privateKey: pair.privateKey, pub: toBase64Url(raw) }
}

const deriveChannel = async (
  privateKey: CryptoKey,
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

const buildBinding = (
  invite: SharedInvite,
  callerUid: string,
  requestId: string,
  hostPub: string,
  callerPub: string,
): readonly string[] => [
  'gather-shared-v1',
  invite.owner,
  invite.session,
  callerUid,
  requestId,
  hostPub,
  callerPub,
]

const buildSharedInvite = (origin: string, invite: SharedInvite): string => {
  const params = new URLSearchParams({
    owner: invite.owner,
    session: invite.session,
    secret: invite.secret,
    pub: invite.pub,
  })
  return `${origin.replace(/\/+$/, '')}/${SHARED_AGENT_CONFIG.hashPrefix}${params.toString()}`
}

const extractInviteQuery = (raw: string): string => {
  const trimmed = raw.trim()
  const hashIndex = trimmed.indexOf('#')
  const fragment = hashIndex >= 0 ? trimmed.slice(hashIndex) : trimmed
  if (fragment.startsWith(SHARED_AGENT_CONFIG.hashPrefix)) {
    return fragment.slice(SHARED_AGENT_CONFIG.hashPrefix.length)
  }
  return fragment.replace(/^#/, '')
}

const parseSharedInvite = (raw: string): SharedInvite => {
  const params = new URLSearchParams(extractInviteQuery(raw))
  const owner = params.get('owner') ?? ''
  const session = params.get('session') ?? ''
  const secret = params.get('secret') ?? ''
  const pub = params.get('pub') ?? ''
  if (
    !TOKEN_PATTERN.test(owner) ||
    !TOKEN_PATTERN.test(session) ||
    !TOKEN_PATTERN.test(secret) ||
    !TOKEN_PATTERN.test(pub)
  ) {
    throw new Error('Paste a complete Shared Agent invite link from the host PC.')
  }
  return { owner, session, secret, pub }
}

const tryParseSharedInvite = (raw: string): SharedInvite | null => {
  try {
    return parseSharedInvite(raw)
  } catch {
    return null
  }
}

export {
  buildBinding,
  buildSharedInvite,
  deriveChannel,
  generateIdentity,
  generateSecret,
  parseSharedInvite,
  tryParseSharedInvite,
}
export type { CryptoChannel, EncryptedBox, KeyIdentity, SharedInvite }
