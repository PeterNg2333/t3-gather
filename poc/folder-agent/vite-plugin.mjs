import { hostname } from 'node:os'
import { createConversations } from './conversations.mjs'
import { defaultStateDirectory, readInstallation, verifyInstallation } from './isolation.mjs'

const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9:_-]{1,128}$/.test(value)
export function firebaseBridge(dependencies = {}) {
  const readInstall = dependencies.readInstallation ?? readInstallation
  const verify = dependencies.verifyInstallation ?? verifyInstallation
  const create = dependencies.createConversations ?? createConversations
  const request = dependencies.fetch ?? fetch
  const register = server => {
    const env = server.config.env
    const demo = env.VITE_GATHER_EMULATOR === '1'
    const projectId = demo ? 'demo-t3-gather' : env.VITE_FIREBASE_PROJECT_ID
    const apiKey = demo ? 'demo-key' : env.VITE_FIREBASE_API_KEY
    const databaseBase = demo ? 'http://127.0.0.1:9000' : env.VITE_FIREBASE_DATABASE_URL
    const authBase = demo ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com'
    let conversations
    server.middlewares.use(async (req, res, next) => {
      if (!['/api/folder-agent/status', '/api/folder-agent/answer'].includes(req.url ?? '')) return next()
      const host = req.headers.host ?? ''
      const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)) }
      if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
          !/^(localhost|127\.0\.0\.1):\d+$/.test(host)) return send(403, { error: 'Open Gather on the agent PC.' })
      try {
        const install = await readInstall()
        await verify({ folder: install.folder, providerId: install.providerId, stateDirectory: defaultStateDirectory })
        if (req.url.endsWith('/status') && req.method === 'GET') return send(200, { host: hostname() })
        if (req.method !== 'POST' || req.headers.origin !== 'http://' + host || req.headers['content-type'] !== 'application/json') {
          return send(403, { error: 'Send requests from the local Gather page.' })
        }
        if (!projectId || !apiKey || !databaseBase) return send(503, { error: 'Configure this PC’s Firebase project first.' })
        const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/)?.[1]
        if (!token || token.length > 8192) return send(401, { error: 'Sign in with Google on the agent PC.' })
        let raw = ''
        for await (const chunk of req) {
          raw += chunk
          if (Buffer.byteLength(raw) > 16000) return send(413, { error: 'Request is too large.' })
        }
        let input
        try { input = JSON.parse(raw) } catch { return send(400, { error: 'Invalid conversation request.' }) }
        const { ownerUid, sessionId, requestId, conversationId, question } = input
        if (![ownerUid, sessionId, requestId, conversationId].every(identifier) || typeof question !== 'string' || !question.trim() || question.length > 2000) {
          return send(400, { error: 'Invalid conversation request.' })
        }
        const identity = await request(authBase + '/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }),
          signal: AbortSignal.timeout(10000), redirect: 'error',
        })
        const account = (await identity.json()).users?.[0]
        if (!identity.ok || account?.localId !== ownerUid || account.emailVerified !== true ||
            !account.providerUserInfo?.some(provider => provider.providerId === 'google.com')) return send(401, { error: 'The agent owner’s Google sign-in could not be verified.' })
        const url = new URL('/gatherInbox/' + ownerUid + '/' + sessionId + '/' + requestId + '.json', databaseBase)
        url.searchParams.set('auth', token)
        if (demo) url.searchParams.set('ns', projectId + '-default-rtdb')
        const response = await request(url, { signal: AbortSignal.timeout(10000), redirect: 'error' })
        const record = await response.json()
        if (!response.ok || !identifier(record?.caller) || !record.ct || !record.pub ||
            !Number.isFinite(record.created) || Math.abs(Date.now() - record.created) > 120000) {
          return send(403, { error: 'The authenticated Firebase request is unavailable or expired.' })
        }
        // Caller identity comes from the RTDB record protected by its security rules.
        conversations ??= create({ folder: install.folder })
        const reply = await conversations({ callerUid: record.caller, conversationId, requestId, question })
        return send(200, reply)
      } catch (error) { return send(503, { error: error instanceof Error ? error.message : 'The isolated agent is unavailable.' }) }
    })
    server.httpServer?.once('close', () => { try { conversations?.close() } catch { /* Active requests retain their durable reservations. */ } })
  }
  return { name: 'firebase-isolated-codex', configureServer: register, configurePreviewServer: register }
}
