import * as z from 'zod/mini'

const DEFAULT_ICE_SERVERS: readonly RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
]

const LOCAL_TURN = {
  urls: 'turn:127.0.0.1:3478',
  username: 'water-arena',
  hosts: new Set(['127.0.0.1', 'localhost']),
} as const

const iceUrl = z.string().check(z.regex(/^(stun|stuns|turn|turns):[^\s]{1,250}$/))

const iceServerSchema = z.object({
  urls: z.union([iceUrl, z.array(iceUrl).check(z.minLength(1), z.maxLength(8))]),
  username: z.optional(z.string().check(z.maxLength(256))),
  credential: z.optional(z.string().check(z.maxLength(512))),
})

const iceListSchema = z.array(iceServerSchema).check(z.minLength(1), z.maxLength(8))

interface IceEnvironment {
  servers: unknown
  localRelayKey: unknown
  dev: boolean
  hostname: string
}

const readJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

const toIceServer = ({
  urls,
  username,
  credential,
}: z.infer<typeof iceServerSchema>): RTCIceServer => ({
  urls,
  ...(username === undefined ? {} : { username }),
  ...(credential === undefined ? {} : { credential }),
})

const parseIceServers = (raw: unknown): readonly RTCIceServer[] => {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_ICE_SERVERS
  const result = z.safeParse(iceListSchema, typeof raw === 'string' ? readJson(raw) : raw)
  if (result.success) return result.data.map(toIceServer)
  console.warn('VITE_ICE_SERVERS is not a valid ICE server list. The default STUN list is used.')
  return DEFAULT_ICE_SERVERS
}

const resolveIceConfig = (env: IceEnvironment): RTCConfiguration => {
  const key = env.localRelayKey
  if (env.dev && LOCAL_TURN.hosts.has(env.hostname) && typeof key === 'string' && key) {
    return {
      iceTransportPolicy: 'relay',
      iceServers: [{ urls: LOCAL_TURN.urls, username: LOCAL_TURN.username, credential: key }],
    }
  }
  return { iceServers: [...parseIceServers(env.servers)] }
}

const kernelIceConfig = (): RTCConfiguration =>
  resolveIceConfig({
    servers: import.meta.env.VITE_ICE_SERVERS as unknown,
    localRelayKey: import.meta.env.VITE_WATER_ARENA_LOCAL_RELAY_KEY as unknown,
    dev: import.meta.env.DEV,
    hostname: globalThis.location?.hostname ?? '',
  })

export { DEFAULT_ICE_SERVERS, kernelIceConfig, parseIceServers, resolveIceConfig }
export type { IceEnvironment }
