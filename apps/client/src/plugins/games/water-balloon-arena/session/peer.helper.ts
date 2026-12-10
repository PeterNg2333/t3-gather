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

const STUN_SERVERS: readonly RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
]

const newPeer = (iceServers: readonly RTCIceServer[]) => {
  const localKey: unknown = import.meta.env.VITE_WATER_ARENA_LOCAL_RELAY_KEY
  if (
    import.meta.env.DEV &&
    (location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
    typeof localKey === 'string' &&
    localKey
  ) {
    return new RTCPeerConnection({
      iceTransportPolicy: 'relay',
      iceServers: [{ urls: 'turn:127.0.0.1:3478', username: 'water-arena', credential: localKey }],
    })
  }
  return new RTCPeerConnection({ iceServers: [...iceServers] })
}

const localSdp = async (peer: RTCPeerConnection, type: 'offer' | 'answer') => {
  await peer.setLocalDescription(
    type === 'offer' ? await peer.createOffer() : await peer.createAnswer(),
  )
  if (peer.iceGatheringState !== 'complete') {
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer)
        peer.removeEventListener('icegatheringstatechange', check)
        resolve()
      }
      const check = () => {
        if (peer.iceGatheringState === 'complete') done()
      }
      const timer = setTimeout(done, 2200)
      peer.addEventListener('icegatheringstatechange', check)
      check()
    })
  }
  const sdp = peer.localDescription?.sdp
  if (!sdp || peer.signalingState === 'closed') throw new Error('Peer connection was closed.')
  return sdp
}

export { createIdentity, localSdp, newPeer, seal, sharedKey, STUN_SERVERS, unseal }
