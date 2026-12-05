import { hostname } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'

const cloud = new URL(process.env.GATHER_CLOUD_URL)
if (cloud.protocol !== 'https:' && !(cloud.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(cloud.hostname))) {
  throw new Error('Use an HTTPS cloud URL or an HTTP loopback URL for local testing.')
}
const token = process.env.GATHER_CONNECTOR_TOKEN
if (!token) throw new Error('Set GATHER_CONNECTOR_TOKEN.')
const bridge = 'http://127.0.0.1:' + Number(process.env.GATHER_BRIDGE_PORT ?? 8792)
const localApi = process.env.GATHER_DIRECT_BOT_API === 'local-agent'
const host = hostname()

async function post(path, data) {
  return fetch(new URL(path, cloud), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
}

async function bridgeReady() {
  try {
    const res = await fetch(bridge + '/health', { signal: AbortSignal.timeout(3000), redirect: 'error' })
    const status = await res.json()
    return res.ok && status.ready === true && status.host?.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}

async function ask({ id, chatId, message }) {
  const res = await fetch(bridge + (localApi ? '/api/local-agent' : '/message:send'), {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(95000),
    headers: localApi ? { 'content-type': 'application/json', origin: bridge }
      : { 'content-type': 'application/a2a+json', 'A2A-Version': '1.0' },
    body: JSON.stringify(localApi ? { chatId, message } : {
      message: { messageId: id, contextId: chatId, role: 'ROLE_USER', parts: [{ text: message }] },
    }),
  })
  const result = await res.json()
  const nextChat = localApi ? result.chatId : result.message?.contextId ?? result.contextId
  if (!res.ok) return { chatId: nextChat, error: result.error || 'The local bridge rejected this turn.' }
  return { chatId: nextChat, reply: localApi ? result.reply : result.message?.parts?.[0]?.text }
}

console.log('Connecting', host, 'to', cloud.origin)
while (true) {
  try {
    const poll = await post('/connector/poll', { host, ready: await bridgeReady() })
    if (poll.status === 204) continue
    if (!poll.ok) throw new Error('Poll returned HTTP ' + poll.status)
    const job = await poll.json()
    console.log('Received turn', job.id, 'on', host)
    const result = await ask(job).catch(() => ({ error: 'Could not obtain a reply from the local T3 bridge.' }))
    const ack = await post('/connector/result', { id: job.id, ...result })
    if (!ack.ok) throw new Error('Result returned HTTP ' + ack.status)
  } catch (error) {
    console.error(error.message)
    await sleep(2000)
  }
}
