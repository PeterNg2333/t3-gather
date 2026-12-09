import type { Page } from '@playwright/test'
import * as z from 'zod/mini'

type ByteMap = Record<string, number>
type WireUsage = {
  connections: number
  receivedByPath: ByteMap
  sentByPath: ByteMap
  assetBytes: number
  assetRequests: number
}

const RTDB_SOCKET = /\/\.ws\?.*\bns=/
const HOSTED_TYPES = new Set(['image', 'media', 'font', 'manifest', 'texttrack', 'xhr', 'fetch'])
const DataFrameSchema = z.object({
  t: z.literal('d'),
  d: z.object({ b: z.optional(z.object({ p: z.optional(z.string()) })) }),
})

const frameKey = (payload: string | Uint8Array): string => {
  const text = typeof payload === 'string' ? payload : new TextDecoder().decode(payload)
  if (!text.startsWith('{')) return 'control'
  try {
    const frame = DataFrameSchema.safeParse(JSON.parse(text))
    if (!frame.success) return 'control'
    const path = frame.data.d.b?.p
    return path === undefined ? 'reply' : path.replace(/^\//, '').split('/')[0] || 'root'
  } catch {
    return 'fragment'
  }
}

const addFrame = (target: ByteMap, payload: string | Uint8Array): void => {
  const key = frameKey(payload)
  const bytes = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload
  target[key] = (target[key] ?? 0) + bytes.byteLength
}

const subtractMap = (after: ByteMap, before: ByteMap): ByteMap =>
  Object.fromEntries(
    Object.entries(after)
      .map(([key, bytes]): [string, number] => [key, bytes - (before[key] ?? 0)])
      .filter(([, bytes]) => bytes > 0),
  )

const subtractWire = (after: WireUsage, before: WireUsage): WireUsage => ({
  connections: after.connections - before.connections,
  receivedByPath: subtractMap(after.receivedByPath, before.receivedByPath),
  sentByPath: subtractMap(after.sentByPath, before.sentByPath),
  assetBytes: after.assetBytes - before.assetBytes,
  assetRequests: after.assetRequests - before.assetRequests,
})

const meterWire = (page: Page, origin: string) => {
  const usage: WireUsage = {
    connections: 0,
    receivedByPath: {},
    sentByPath: {},
    assetBytes: 0,
    assetRequests: 0,
  }
  const pending = new Set<Promise<void>>()
  page.on('websocket', (socket) => {
    if (!RTDB_SOCKET.test(socket.url())) return
    usage.connections += 1
    socket.on('framereceived', ({ payload }) => addFrame(usage.receivedByPath, payload))
    socket.on('framesent', ({ payload }) => addFrame(usage.sentByPath, payload))
  })
  page.on('requestfinished', (request) => {
    if (!request.url().startsWith(origin) || !HOSTED_TYPES.has(request.resourceType())) return
    const sized = request.sizes().then(({ responseBodySize, responseHeadersSize }) => {
      usage.assetBytes += responseBodySize + responseHeadersSize
      usage.assetRequests += 1
    })
    pending.add(sized)
    void sized.finally(() => pending.delete(sized))
  })
  return {
    read: async (): Promise<WireUsage> => {
      await Promise.all(pending)
      return structuredClone(usage)
    },
  }
}

export { frameKey, meterWire, subtractWire }
export type { WireUsage }
