import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { localAgent } from './vite.local-agent.ts'
import { peerChat } from './vite.peer-chat.ts'
import { firebaseBridge } from './vite.firebase-bridge.ts'

const sharedChat = process.env.GATHER_SHARED_CHAT === '1'
const t3BotOrigin = process.env.GATHER_DIRECT_BOT_ORIGIN
const bridgeHost = t3BotOrigin ? process.env.GATHER_DIRECT_BOT_HOST?.trim() : undefined
const usesLocalAgentApi = Boolean(t3BotOrigin && process.env.GATHER_DIRECT_BOT_API === 'local-agent')
const directOrigin = t3BotOrigin || (!sharedChat ? process.env.GATHER_DIRECT_MOCK_ORIGIN : undefined)
const directTarget = directOrigin ? new URL(directOrigin) : undefined

if (directTarget && !['http:', 'https:'].includes(directTarget.protocol)) {
  throw new Error('The Direct bot origin must use HTTP or HTTPS.')
}
if ((sharedChat || usesLocalAgentApi) && directTarget && !['localhost', '127.0.0.1', '[::1]'].includes(directTarget.hostname)) {
  throw new Error('Shared Direct chat must use a loopback T3 bridge. Forward its port before starting Gather.')
}
if (bridgeHost && !/^(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$/.test(bridgeHost)) {
  throw new Error('The T3 bridge Host header must be a loopback address with a port.')
}

const directProxy = directTarget && {
  target: directTarget.origin,
  changeOrigin: !bridgeHost,
  ...(bridgeHost && { headers: { host: bridgeHost } }),
}

const guardDirectProxy = (): Plugin => {
  const register = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use((request, response, next) => {
      if (request.url?.split('?', 1)[0] !== '/api/direct-bot' || request.method !== 'POST') return next()
      const { host, origin } = request.headers
      if (host && /^(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$/.test(host) && origin === `http://${host}`) {
        return next()
      }
      response.writeHead(403, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ error: 'Send messages from the Gather preview.' }))
    })
  }
  return { name: 'gather-direct-proxy-guard', configureServer: register, configurePreviewServer: register }
}

export default defineConfig(({ mode }) => ({
  root: 'web',
  base: './',
  appType: 'mpa',
  plugins: mode === 'firebase' ? [react(), firebaseBridge()] : [react(), peerChat(), !sharedChat && localAgent(), usesLocalAgentApi && guardDirectProxy()],
  define: {
    __DIRECT_BOT_TYPE__: JSON.stringify(mode === 'cloud' || t3BotOrigin ? 't3' : directTarget ? 'http-mock' : 'peer'),
    __LOCAL_AGENT_AVAILABLE__: JSON.stringify(mode !== 'cloud' && !sharedChat),
    __DIRECT_BOT_USES_LOCAL_AGENT_API__: JSON.stringify(mode === 'cloud' || usesLocalAgentApi),
    __GATHER_CLOUD__: JSON.stringify(mode === 'cloud'),
  },
  server: {
    proxy: mode !== 'firebase' && directProxy ? {
      '^/api/direct-bot$': {
        ...directProxy,
        proxyTimeout: t3BotOrigin ? 110_000 : 5000,
        ...(usesLocalAgentApi && {
          headers: { ...directProxy.headers, origin: bridgeHost ? `http://${bridgeHost}` : directProxy.target },
        }),
        rewrite: () => usesLocalAgentApi ? '/api/local-agent' : '/message:send',
      },
      ...(t3BotOrigin && {
        '^/api/direct-bot/status$': {
          ...directProxy,
          proxyTimeout: 5000,
          rewrite: () => '/health',
        },
      }),
    } : undefined,
  },
  build: {
    license: { fileName: 'THIRD-PARTY-LICENSES.md' },
  },
}))
