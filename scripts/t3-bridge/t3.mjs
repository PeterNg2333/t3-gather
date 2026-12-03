import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const workspaceKey = (path) => {
  const absolute = resolve(path)
  return process.platform === 'win32' ? absolute.toLowerCase() : absolute
}

const createT3Connection = (endpoint, workspace, redirectUrl) => {
  let client
  let projectId
  let signInTransport
  let oauthState
  let authorizationUrl
  let clientInfo
  let tokens
  let codeVerifier

  const authProvider = {
    redirectUrl,
    clientMetadata: {
      client_name: 'T3 Gather Bridge',
      redirect_uris: [redirectUrl.href],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    },
    state: () => {
      oauthState = randomUUID()
      return oauthState
    },
    clientInformation: () => clientInfo,
    saveClientInformation: (info) => { clientInfo = info },
    tokens: () => tokens,
    saveTokens: (value) => { tokens = value },
    saveCodeVerifier: (value) => { codeVerifier = value },
    codeVerifier: () => codeVerifier,
    redirectToAuthorization: (url) => {
      authorizationUrl = url.href
      console.log(`Approve T3 Gather Bridge as Supervised at ${new URL('/authorize', redirectUrl).href}`)
    },
  }

  const call = async (name, args, timeout = 15_000) => {
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout })
    if (result.isError || !result.structuredContent) {
      const detail = result.content?.find((item) => item.type === 'text')?.text
      throw new Error(`${name} failed${detail ? `: ${detail}` : '.'}`)
    }
    return result.structuredContent
  }

  const connect = async () => {
    const transport = new StreamableHTTPClientTransport(endpoint, { authProvider })
    client = new Client({ name: 'T3 Gather Bridge', version: '0.1.0' })
    try {
      await client.connect(transport)
    } catch (error) {
      if (!(error instanceof UnauthorizedError)) throw error
      signInTransport = transport
      return
    }

    const { tools } = await client.listTools()
    for (const name of ['t3_thread_launch', 't3_thread_send', 't3_thread_wait', 't3_thread_read']) {
      if (!tools.some((tool) => tool.name === name)) {
        throw new Error(`T3 did not grant ${name}. Restart the bridge and approve Supervised access.`)
      }
    }

    let cursor = 0
    while (cursor !== null) {
      const page = await call('t3_project_list', { cursor, limit: 100 })
      const project = page.projects.find((item) => workspaceKey(item.workspaceRoot) === workspace)
      if (project) {
        projectId = project.id
        console.log(`T3 bridge ready for project ${project.title}.`)
        return
      }
      cursor = page.nextCursor
    }
    throw new Error('Register this exact workspace as a project in T3 Desktop and restart the bridge.')
  }

  const approve = async (code, state) => {
    if (!signInTransport || !code || !oauthState || state !== oauthState) return false
    const transport = signInTransport
    signInTransport = undefined
    oauthState = undefined
    await transport.finishAuth(code)
    await connect()
    if (projectId) authorizationUrl = undefined
    return Boolean(projectId)
  }

  return {
    connect, approve, call,
    get projectId() { return projectId },
    get authorizationUrl() { return authorizationUrl },
  }
}

export { createT3Connection, workspaceKey }
