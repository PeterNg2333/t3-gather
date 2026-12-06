import { ACTIVE_STATUSES } from './constants.mjs'

const readMcpEndpoint = (value) => {
  if (!value)
    throw new Error('NOT_CONFIGURED: Set GATHER_T3_MCP_URL to this computer’s T3 /mcp URL.')
  const endpoint = new URL(value)
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
  if (
    !loopback ||
    !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.pathname !== '/mcp' ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new Error('GATHER_T3_MCP_URL must be a loopback HTTP(S) URL ending in /mcp.')
  }
  return endpoint
}

const activityOf = ({ isError, structuredContent, content = [] } = {}) => {
  let data = structuredContent
  try {
    const text = content.find((item) => item.type === 'text') ?? { text: 'null' }
    data ??= JSON.parse(text.text)
  } catch {
    throw new Error('T3 activity is unavailable.')
  }
  if (isError || !Array.isArray(data?.threads)) {
    throw new Error('T3 activity is unavailable.')
  }
  return data.threads.some((thread) => ACTIVE_STATUSES.includes(thread.status))
}

export { activityOf, readMcpEndpoint }
