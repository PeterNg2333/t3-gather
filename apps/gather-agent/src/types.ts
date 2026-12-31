import type { webcrypto } from 'node:crypto'

type AgentMode = 'read-only' | 'supervised'
type IsolationPlatform = 'win32' | 'darwin'
type AuditStatus = 'ok' | 'busy' | 'error' | 'rejected'
type RelayStatusState = 'running' | 'waiting_approval'

interface ScopeConfig {
  readonly version: 1
  readonly mode: AgentMode
  readonly skills: readonly string[]
  readonly files: readonly string[]
  readonly maxInputChars: number
  readonly maxHistoryChars: number
  readonly maxOutputTokens: number
  readonly maxTurns: number
}

interface SharedContext {
  readonly root: string
  readonly scope: ScopeConfig
  readonly systemPrompt: string
}

interface SandboxInstallation {
  readonly version: 2
  readonly platform: IsolationPlatform
  readonly mode: AgentMode
  readonly providerId: string
  readonly folder: string
  readonly home: string
  readonly codex: string
  readonly launcher: string
  readonly t3SettingsPath: string
  readonly projectId?: string
  readonly contextHash: string
  readonly integrity: Readonly<Record<string, string>>
}

interface HostAuthConfig {
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
  readonly updatedAt: number
}

interface CallerGrant {
  readonly id: string
  readonly uid: string
  readonly label: string
  readonly mode: AgentMode
  readonly token: string
  readonly createdAt: number
  readonly revokedAt?: number
}

interface GrantsDocument {
  readonly version: 1
  readonly session: string
  readonly hostPub: string
  readonly hostPrivateJwk: webcrypto.JsonWebKey
  readonly auth?: HostAuthConfig
  readonly grants: readonly CallerGrant[]
}

interface HostConfig {
  readonly version: 1
  readonly folder: string
  readonly mode: AgentMode
  readonly model: string
  readonly maxRequestsPerMinute: number
  readonly maxRequestsPerDay: number
  readonly approvalTimeoutMs: number
}

interface AuditEntry {
  readonly at: number
  readonly callerUid: string
  readonly grantId: string | null
  readonly label: string
  readonly mode: AgentMode
  readonly conversationId: string | null
  readonly requestId: string
  readonly questionPreview: string
  readonly status: AuditStatus
  readonly durationMs: number
  readonly error?: string
}

interface AuditSummary {
  readonly callerUid: string
  readonly label: string
  readonly total: number
  readonly ok: number
  readonly rejected: number
  readonly error: number
  readonly busy: number
  readonly lastAt: number
}

interface AuditReport {
  readonly totalEntries: number
  readonly callers: readonly AuditSummary[]
  readonly entries: readonly AuditEntry[]
}

interface WireRequest {
  readonly v: 1
  readonly type: 'req'
  readonly id: string
  readonly pub: string
  readonly iv: string
  readonly ct: string
}

interface WireResponse {
  readonly v: 1
  readonly type: 'res'
  readonly id: string
  readonly iv: string
  readonly ct: string
}

interface WireStatus {
  readonly v: 1
  readonly type: 'status'
  readonly id: string
  readonly iv: string
  readonly ct: string
}

interface DecryptedQuestion {
  readonly id: string
  readonly conversationId: string
  readonly question: string
  readonly ts: number
}

interface DecryptedStatus {
  readonly id: string
  readonly state: RelayStatusState
  readonly message: string
}

interface ParsedRelayTarget {
  readonly owner: string
  readonly session: string
  readonly hostPub: string
  readonly secret?: string
}

interface AuthCallbackPayload {
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
}

interface ClientPeerConfig {
  readonly name: string
  readonly url: string
  readonly owner: string
  readonly session: string
  readonly hostPub: string
  readonly token: string
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
  readonly conversationId: string
}

interface ClientConfigStore {
  readonly version: 2
  readonly defaultPeer: string
  readonly peers: Readonly<Record<string, ClientPeerConfig>>
}

interface AgentReply {
  readonly text: string
  readonly host: string
  readonly mode: AgentMode
  readonly threadId: string
  readonly conversationId: string
  readonly link?: string
}

interface HostTurnRequest {
  readonly callerUid: string
  readonly callerLabel: string
  readonly grantMode: AgentMode
  readonly conversationId: string
  readonly requestId: string
  readonly question: string
}

interface T3ThreadMatch {
  readonly threadId: string
  readonly title?: string
  readonly providerInstanceId?: string
  readonly model?: string
  readonly runtimeMode?: string
}

interface T3TurnAnswer {
  readonly text: string
  readonly link?: string
}

interface T3Transport {
  start(options: {
    title: string
    providerId: string
    model: string
    text: string
  }): Promise<{ threadId: string }>
  send(options: { threadId: string; text: string }): Promise<{ threadId: string }>
  find(options: {
    title: string
    providerId: string
    model: string
  }): Promise<readonly T3ThreadMatch[]>
  result(options: {
    threadId: string
    marker: string
    providerId: string
    model: string
    mode: AgentMode
    signal?: AbortSignal
    timeoutMs: number
    onStatus?: (state: RelayStatusState, message: string) => void
  }): Promise<T3TurnAnswer>
}

interface VerifierOptions {
  readonly folder: string
  readonly mode: AgentMode
  readonly providerId: string
  readonly stateDirectory: string
}

type InstallationVerifier = (options: VerifierOptions) => Promise<void>

interface ReleaseInfo {
  readonly version: string
  readonly tag: string
  readonly releaseUrl: string
  readonly assets: Readonly<Record<string, string>>
  readonly checksumsUrl: string
}

interface UpdateCheckResult {
  readonly currentVersion: string
  readonly latestVersion: string
  readonly updateAvailable: boolean
  readonly releaseTag: string
  readonly releaseUrl: string
}

interface UpdateApplyResult {
  readonly status: 'updated' | 'up-to-date'
  readonly currentVersion: string
  readonly latestVersion: string
  readonly releaseTag: string
  readonly releaseUrl: string
  readonly skillDir: string
  readonly filesUpdated: readonly string[]
}

export type {
  AgentMode,
  AgentReply,
  AuditEntry,
  AuditReport,
  AuditStatus,
  AuditSummary,
  AuthCallbackPayload,
  CallerGrant,
  ClientConfigStore,
  ClientPeerConfig,
  DecryptedQuestion,
  DecryptedStatus,
  GrantsDocument,
  HostAuthConfig,
  HostConfig,
  HostTurnRequest,
  InstallationVerifier,
  IsolationPlatform,
  ParsedRelayTarget,
  RelayStatusState,
  ReleaseInfo,
  SandboxInstallation,
  ScopeConfig,
  SharedContext,
  T3ThreadMatch,
  T3Transport,
  T3TurnAnswer,
  UpdateApplyResult,
  UpdateCheckResult,
  VerifierOptions,
  WireRequest,
  WireResponse,
  WireStatus,
}
