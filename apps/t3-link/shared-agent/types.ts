interface SharedScope {
  readonly version: 1
  readonly readOnly: true
  readonly allowShell: false
  readonly skills: readonly string[]
  readonly files: readonly string[]
  readonly maxInputChars: number
  readonly maxHistoryChars: number
  readonly maxOutputTokens: number
  readonly maxTurns: number
}

interface SharedContext {
  readonly root: string
  readonly scope: SharedScope
  readonly systemPrompt: string
}

type IsolationPlatform = 'win32' | 'darwin'

interface SharedAgentManifest {
  readonly version: 1
  readonly providerId: string
  readonly folder: string
  readonly home: string
  readonly launcher: string
  readonly t3SettingsPath: string
  readonly contextHash: string
  readonly integrity: Readonly<Record<string, string>>
}

interface IsolationInstallation extends SharedAgentManifest {
  readonly platform: IsolationPlatform
  readonly codex: string
}

interface ClaudeInstallation extends SharedAgentManifest {
  readonly agent: 'claude'
  readonly claude: string
  readonly profile: string
  readonly apiKeyPath: string
  readonly apiOrigin?: string
}

interface SharedAgentRequest {
  readonly callerUid: string
  readonly conversationId: string
  readonly requestId: string
  readonly question: string
}

interface SharedAgentReply {
  readonly threadId: string
  readonly text: string
  readonly providerId: string
  readonly model: string
  readonly scopeEnforcement: 'os-read-only'
  readonly link?: string
}

interface SharedAgentAvailability {
  readonly enabled: boolean
  readonly providerId: string
  readonly model: string
}

interface SharedAgentConfig {
  readonly folder: string | undefined
  readonly providerId: string
  readonly model: string
  readonly stateDirectory: string
  readonly maxRequestsPerMinute: number
  readonly maxRequestsPerDay: number
}

interface SharedT3ThreadMatch {
  readonly threadId: string
  readonly title?: string
  readonly providerInstanceId?: string
  readonly model?: string
}

interface SharedT3Answer {
  readonly text: string
  readonly link?: string
}

interface SharedT3Transport {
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
  }): Promise<readonly SharedT3ThreadMatch[]>
  result(options: {
    threadId: string
    marker: string
    providerId: string
    model: string
    signal?: AbortSignal
  }): Promise<SharedT3Answer>
}

interface SharedAgentVerifierOptions {
  readonly folder: string
  readonly providerId: string
  readonly stateDirectory: string
}

type SharedAgentVerifier = (options: SharedAgentVerifierOptions) => Promise<void>

interface SharedAgentContract {
  available(): SharedAgentAvailability
  ask(input: unknown, signal: AbortSignal): Promise<SharedAgentReply>
  close(): void
}

export type {
  ClaudeInstallation,
  IsolationInstallation,
  IsolationPlatform,
  SharedAgentAvailability,
  SharedAgentConfig,
  SharedAgentContract,
  SharedAgentManifest,
  SharedAgentReply,
  SharedAgentRequest,
  SharedAgentVerifier,
  SharedAgentVerifierOptions,
  SharedContext,
  SharedScope,
  SharedT3Answer,
  SharedT3ThreadMatch,
  SharedT3Transport,
}
