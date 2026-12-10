import { ACTIVE_STATUSES } from './constants.ts'
import { isRecord } from './json.helper.ts'

const UNAVAILABLE = 'T3 activity is unavailable.'

const readMcpEndpoint = (value?: string): URL => {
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

const activityOf = (result: unknown): boolean => {
  const reply = isRecord(result) ? result : {}
  let data: unknown = reply.structuredContent
  try {
    const item = Array.isArray(reply.content)
      ? reply.content.find((entry) => isRecord(entry) && entry.type === 'text')
      : undefined
    data ??= JSON.parse(isRecord(item) && typeof item.text === 'string' ? item.text : 'null')
  } catch {
    throw new Error(UNAVAILABLE)
  }
  if (reply.isError || !isRecord(data) || !Array.isArray(data.threads)) throw new Error(UNAVAILABLE)
  return data.threads.some(
    (thread) =>
      isRecord(thread) &&
      typeof thread.status === 'string' &&
      ACTIVE_STATUSES.includes(thread.status),
  )
}

export { activityOf, readMcpEndpoint }
