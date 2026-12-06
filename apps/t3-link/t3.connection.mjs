import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { ACTIVE_STATUSES, LINK_TIMING } from './constants.mjs'
import { activityOf } from './endpoint.helper.mjs'
import { createMemoryAuth } from './oauth-memory.provider.mjs'

class LinkUnavailable extends Error {
  constructor(status = 503) {
    super(status === 401 ? 'Approve Link to T3 again.' : 'T3 activity is unavailable.')
    this.status = status
  }
}

const createT3Connection = (endpoint, redirectUrl, options = {}) => {
  const now = options.now ?? Date.now
  const auth = createMemoryAuth(redirectUrl, now)
  const makeClient =
    options.makeClient ?? (() => new Client({ name: 'T3 Gather Activity Link', version: '0.1.0' }))
  const makeTransport =
    options.makeTransport ??
    (() => new StreamableHTTPClientTransport(endpoint, { authProvider: auth.provider }))
  let client
  let signInTransport
  let ready = false
  let connecting
  let sampling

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
  const open = async () => {
    await closeClient()
    const transport = makeTransport(auth.provider)
    client = makeClient()
    try {
      await client.connect(transport, { timeout: LINK_TIMING.callMs })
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
  const sample = async () => {
    if (!ready || !client) throw new LinkUnavailable(401)
    if (sampling) return sampling
    sampling = (async () => {
      try {
        const result = await client.callTool(
          {
            name: 't3_thread_list',
            arguments: {
              allProjects: true,
              includeSubagents: true,
              statuses: ACTIVE_STATUSES,
              limit: 100,
            },
          },
          undefined,
          { timeout: LINK_TIMING.callMs },
        )
        return { active: activityOf(result), at: now() }
      } catch (error) {
        const status = error instanceof UnauthorizedError || error?.code === 401 ? 401 : 503
        await reset()
        throw new LinkUnavailable(status)
      } finally {
        sampling = undefined
      }
    })()
    return sampling
  }
  return {
    begin: async () => {
      if (ready) return null
      if (connecting) return connecting
      connecting = open().finally(() => {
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
        const redirect = await open()
        if (redirect) return false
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
