import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import {
  UnauthorizedError,
  type OAuthClientProvider,
} from '@modelcontextprotocol/sdk/client/auth.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import { ACTIVE_STATUSES, LINK_TIMING } from './constants.ts'
import { activityOf } from './endpoint.helper.ts'
import { isRecord } from './json.helper.ts'
import { createMemoryAuth } from './oauth-memory.provider.ts'
import type { ActivitySample, T3Connection } from './types.ts'

interface SignInTransport extends Transport {
  finishAuth(code: string): Promise<void>
}

interface ToolCall {
  name: string
  arguments: Record<string, unknown>
}

interface McpClient {
  connect(transport: Transport, options?: { timeout?: number }): Promise<void>
  callTool(
    call: ToolCall,
    resultSchema?: undefined,
    options?: { timeout?: number },
  ): Promise<unknown>
  close(): Promise<void>
}

interface ConnectionOptions {
  now?: () => number
  makeClient?: () => McpClient
  makeTransport?: (provider: OAuthClientProvider) => SignInTransport
}

class LinkUnavailable extends Error {
  readonly status: number

  constructor(status = 503) {
    super(status === 401 ? 'Approve Link to T3 again.' : 'T3 activity is unavailable.')
    this.status = status
  }
}

const createT3Connection = (
  endpoint: URL,
  redirectUrl: URL,
  options: ConnectionOptions = {},
): T3Connection => {
  const now = options.now ?? Date.now
  const auth = createMemoryAuth(redirectUrl, now)
  const makeClient =
    options.makeClient ?? (() => new Client({ name: 'T3 Gather Activity Link', version: '0.1.0' }))
  const makeTransport =
    options.makeTransport ??
    ((provider) => new StreamableHTTPClientTransport(endpoint, { authProvider: provider }))
  let client: McpClient | undefined
  let signInTransport: SignInTransport | undefined
  let ready = false
  let connecting: Promise<string | null> | undefined
  let sampling: Promise<ActivitySample> | undefined

  const closeClient = async () => {
    const previous = client
    client = undefined
    ready = false
    if (previous) await previous.close().catch(() => {})
  }
  const reset = async () => {
    signInTransport = undefined
    auth.clear()
    await closeClient()
  }
  const open = async (): Promise<string | null> => {
    await closeClient()
    const transport = makeTransport(auth.provider)
    const opened = makeClient()
    client = opened
    try {
      await opened.connect(transport, { timeout: LINK_TIMING.callMs })
      ready = true
      signInTransport = undefined
    } catch (error) {
      if (error instanceof UnauthorizedError && auth.authorizationUrl) {
        signInTransport = transport
        return auth.authorizationUrl
      }
      await reset()
      throw new LinkUnavailable()
    }
    return null
  }
  const sample = async (): Promise<ActivitySample> => {
    if (!ready || !client) throw new LinkUnavailable(401)
    const active = client
    sampling ??= active
      .callTool(
        {
          name: 't3_thread_list',
          arguments: {
            allProjects: true,
            includeSubagents: true,
            statuses: [...ACTIVE_STATUSES],
            limit: 100,
          },
        },
        undefined,
        { timeout: LINK_TIMING.callMs },
      )
      .then((result) => ({ active: activityOf(result), at: now() }))
      .catch(async (error: unknown) => {
        await reset()
        const isUnauthorized =
          error instanceof UnauthorizedError || (isRecord(error) && error.code === 401)
        throw new LinkUnavailable(isUnauthorized ? 401 : 503)
      })
      .finally(() => {
        sampling = undefined
      })
    return sampling
  }
  return {
    begin: async () => {
      if (ready) return null
      connecting ??= open().finally(() => {
        connecting = undefined
      })
      return connecting
    },
    approve: async (code, state) => {
      if (!signInTransport || typeof code !== 'string' || !code || !auth.consumeState(state))
        return false
      const transport = signInTransport
      signInTransport = undefined
      try {
        await transport.finishAuth(code)
        if (await open()) return false
        await sample()
        return true
      } catch {
        await reset()
        return false
      }
    },
    sample,
    dispose: reset,
  }
}

export { createT3Connection, LinkUnavailable }
export type { ConnectionOptions, McpClient, SignInTransport }
