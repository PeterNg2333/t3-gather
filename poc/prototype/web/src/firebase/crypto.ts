const encoder = new TextEncoder()
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))
const decode = (text: string) => Uint8Array.from(atob(text), c => c.charCodeAt(0))

export async function identity() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
  return { privateKey: pair.privateKey, pub: encode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))) }
}

export type Envelope = { iv: string; ct: string }
export async function channel(privateKey: CryptoKey, peer: string, secret: string, binding: string[]) {
  const pub = await crypto.subtle.importKey('raw', decode(peer), { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, privateKey, 256)
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey'])
  const aad = encoder.encode(JSON.stringify(binding))
  const key = (direction: string) => crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(secret), info: encoder.encode(JSON.stringify([...binding, direction])),
  }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return {
    async seal(text: string, direction: string): Promise<Envelope> {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, await key(direction), encoder.encode(text))
      return { iv: encode(iv), ct: encode(new Uint8Array(encrypted)) }
    },
    async open(box: Envelope, direction: string) {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(box.iv), additionalData: aad }, await key(direction), decode(box.ct))
      return new TextDecoder().decode(plain)
    },
  }
}
