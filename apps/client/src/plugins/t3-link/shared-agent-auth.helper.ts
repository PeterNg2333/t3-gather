import type { BridgeAuthExport } from '@/kernel/sdk.ts'
import { SHARED_AGENT_CONFIG } from './constants.ts'

interface BridgeAuthPrompt {
  readonly port: number
  readonly state: string
  readonly role: 'host' | 'caller'
}

const STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/

const parseBridgeAuthHash = (rawHash: string): BridgeAuthPrompt | null => {
  const trimmed = rawHash.trim()
  if (!trimmed.startsWith(SHARED_AGENT_CONFIG.authHashPrefix)) return null
  const params = new URLSearchParams(trimmed.slice(SHARED_AGENT_CONFIG.authHashPrefix.length))
  const port = Number(params.get('port'))
  const state = params.get('state') ?? ''
  const role = params.get('role')
  if (
    !Number.isInteger(port) ||
    port < SHARED_AGENT_CONFIG.bridgePortMin ||
    port > SHARED_AGENT_CONFIG.bridgePortMax ||
    !STATE_PATTERN.test(state) ||
    (role !== 'host' && role !== 'caller')
  ) {
    return null
  }
  return { port, state, role }
}

const submitBridgeAuth = async (
  fetchFn: typeof fetch,
  prompt: BridgeAuthPrompt,
  credentials: BridgeAuthExport,
): Promise<void> => {
  const response = await fetchFn(`http://127.0.0.1:${prompt.port}/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: prompt.state, ...credentials }),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  })
  if (!response.ok) {
    throw new Error(`Local CLI rejected approval (${response.status}).`)
  }
}

export { parseBridgeAuthHash, submitBridgeAuth }
export type { BridgeAuthPrompt }
