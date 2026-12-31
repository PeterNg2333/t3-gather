const LINK_ADDRESS = { hostname: '127.0.0.1', port: 17879 }
const AUTH_HANDOFF_PORTS: readonly number[] = [LINK_ADDRESS.port, 17880]
const ACTIVE_STATUSES: readonly string[] = ['starting', 'running']
const APP_ORIGINS: readonly string[] = [
  'https://t3-gather-daddc576.web.app',
  'https://t3-gather-daddc576.firebaseapp.com',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:5174',
  'http://localhost:5174',
  'http://127.0.0.1:8787',
  'http://localhost:8787',
]
const LINK_TIMING = { approvalMs: 300_000, callMs: 5000 }

export { ACTIVE_STATUSES, APP_ORIGINS, AUTH_HANDOFF_PORTS, LINK_ADDRESS, LINK_TIMING }
