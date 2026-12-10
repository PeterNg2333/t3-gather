import * as z from 'zod/mini'
import { PEER_CONFIG } from '@/kernel/constants.ts'

const sealed = z.string().check(z.minLength(40), z.maxLength(PEER_CONFIG.maxSealedChars))

const signalSchema = z.object({
  v: z.literal(1),
  k: z.string().check(z.length(88)),
  o: z.optional(sealed),
  a: z.optional(sealed),
})

type PeerSignal = z.infer<typeof signalSchema>

const readSignal = (message: string): PeerSignal | null => {
  try {
    return z.safeParse(signalSchema, JSON.parse(message)).data ?? null
  } catch {
    return null
  }
}

const waitForGathering = (peer: RTCPeerConnection) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      peer.removeEventListener('icegatheringstatechange', check)
      resolve()
    }
    const check = () => {
      if (peer.iceGatheringState === 'complete') done()
    }
    const timer = setTimeout(done, PEER_CONFIG.gatherTimeoutMs)
    peer.addEventListener('icegatheringstatechange', check)
    check()
  })

const localSdp = async (peer: RTCPeerConnection, type: 'offer' | 'answer') => {
  await peer.setLocalDescription(
    type === 'offer' ? await peer.createOffer() : await peer.createAnswer(),
  )
  if (peer.iceGatheringState !== 'complete') await waitForGathering(peer)
  const sdp = peer.localDescription?.sdp
  if (!sdp || peer.signalingState === 'closed') throw new Error('Peer connection was closed.')
  return sdp
}

const releaseConnection = (connection: RTCPeerConnection, channel?: RTCDataChannel) => {
  connection.onconnectionstatechange = null
  connection.ondatachannel = null
  if (channel) {
    channel.onopen = null
    channel.onclose = null
    channel.onmessage = null
    channel.close()
  }
  connection.close()
}

export { localSdp, readSignal, releaseConnection }
export type { PeerSignal }
