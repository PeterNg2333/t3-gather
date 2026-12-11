const encode = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (value) => String.fromCharCode(value)).join(''))
const decode = (data: string) => Uint8Array.from(atob(data), (value) => value.charCodeAt(0))

const createIdentity = async () => {
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
    'deriveKey',
  ])
  return {
    secret: keys.privateKey,
    publicKey: encode(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))),
  }
}

const sharedKey = async (secret: CryptoKey, publicKey: string) => {
  const peer = await crypto.subtle.importKey(
    'raw',
    decode(publicKey),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  )
  return crypto.subtle.deriveKey(
    { name: 'ECDH', public: peer },
    secret,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

const seal = async (data: string, key: CryptoKey) => {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(data)),
  )
  const bytes = new Uint8Array(iv.length + encrypted.length)
  bytes.set(iv)
  bytes.set(encrypted, iv.length)
  return encode(bytes)
}

const unseal = async (data: string, key: CryptoKey) => {
  const bytes = decode(data)
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12) },
    key,
    bytes.slice(12),
  )
  return new TextDecoder().decode(plain)
}

type PeerIdentity = Awaited<ReturnType<typeof createIdentity>>

export { createIdentity, seal, sharedKey, unseal }
export type { PeerIdentity }
