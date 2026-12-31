const GATHER_AGENT_VERSION = '2.0.0'
const DEFAULT_GATHER_ORIGIN = 'https://t3-gather-daddc576.web.app'
const ALLOWED_ORIGINS: readonly string[] = [
  'https://t3-gather-daddc576.web.app',
  'https://t3-gather-daddc576.firebaseapp.com',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:5174',
  'http://localhost:5174',
  'http://127.0.0.1:8787',
  'http://localhost:8787',
]
const AUTH_HANDOFF_PORTS: readonly number[] = [17879, 17880]
const CHANNEL_PREFIX = 'shared-agent'
const HASH_PREFIX = '#shared-agent?'
const PROTOCOL_ID = 'gather-shared-v1'
const DEFAULT_RELEASE_REPO = 'PeterNg2333/t3-gather'
const DEFAULT_GITHUB_API = 'https://api.github.com'
const RELEASE_TAG_PREFIX = 'gather-agent-v'
const PROVIDER_ID_RO = 'gather-agent-ro'
const PROVIDER_ID_SUPERVISED = 'gather-agent-supervised'
const DEFAULT_MODEL = 'gpt-6-luna'
const DEFAULT_RPM = 10
const DEFAULT_RPD = 60
const MAX_RPM = 60
const MAX_RPD = 500
const MAX_QUESTION_CHARS = 1800
const MAX_AUTH_BODY_BYTES = 16_384
const MAX_UPDATE_BYTES = 512_000
const ASK_TIMEOUT_MS = 185_000
const APPROVAL_WAIT_TIMEOUT_MS = 330_000
const LOGIN_TIMEOUT_MS = 180_000
const UPDATE_TIMEOUT_MS = 10_000
const STATUS_UPDATE_TIMEOUT_MS = 3_500
const RECONNECT_DELAY_MS = 3_000
const TOKEN_REFRESH_MARGIN_MS = 60_000
const MAX_AUDIT_ENTRIES = 500
const MAX_DECRYPT_FAILURES = 5
const FAILURE_WINDOW_MS = 60_000
const MAX_CLOCK_SKEW_MS = 5 * 60_000
const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,160}$/
const ID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/
const MODEL_PATTERN = /^[a-zA-Z0-9._-]+(?:\[1m\])?$/
const PEER_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,48}$/
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/
const SHA256_PATTERN = /^[a-f0-9]{64}$/

const SKILL_FILES: readonly string[] = [
  'SKILL.md',
  'auth.helper.ts',
  'cli.ts',
  'client.ts',
  'codex-guard.ts',
  'constants.ts',
  'crypto.helper.ts',
  'host-setup.ts',
  'host.service.ts',
  'json.helper.ts',
  'sandbox.helper.ts',
  'scope.helper.ts',
  'store.helper.ts',
  't3-runner.helper.ts',
  'types.ts',
  'updater.ts',
]

export {
  ALLOWED_ORIGINS,
  APPROVAL_WAIT_TIMEOUT_MS,
  ASK_TIMEOUT_MS,
  AUTH_HANDOFF_PORTS,
  CHANNEL_PREFIX,
  DEFAULT_GATHER_ORIGIN,
  DEFAULT_GITHUB_API,
  DEFAULT_MODEL,
  DEFAULT_RELEASE_REPO,
  DEFAULT_RPD,
  DEFAULT_RPM,
  FAILURE_WINDOW_MS,
  GATHER_AGENT_VERSION,
  HASH_PREFIX,
  ID_PATTERN,
  LOGIN_TIMEOUT_MS,
  MAX_AUDIT_ENTRIES,
  MAX_AUTH_BODY_BYTES,
  MAX_CLOCK_SKEW_MS,
  MAX_DECRYPT_FAILURES,
  MAX_QUESTION_CHARS,
  MAX_RPD,
  MAX_RPM,
  MAX_UPDATE_BYTES,
  MODEL_PATTERN,
  PEER_NAME_PATTERN,
  PROTOCOL_ID,
  PROVIDER_ID_RO,
  PROVIDER_ID_SUPERVISED,
  RECONNECT_DELAY_MS,
  RELEASE_TAG_PREFIX,
  REPO_PATTERN,
  SEMVER_PATTERN,
  SHA256_PATTERN,
  SKILL_FILES,
  STATUS_UPDATE_TIMEOUT_MS,
  TOKEN_PATTERN,
  TOKEN_REFRESH_MARGIN_MS,
  UID_PATTERN,
  UPDATE_TIMEOUT_MS,
}
