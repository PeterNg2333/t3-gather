type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject
interface JsonObject {
  readonly [key: string]: JsonValue
}

type GenerationKind = 'effect' | 'skill'
type GenerationAttempt = 1 | 2

interface GenerationRequest {
  id: string
  kind: GenerationKind
  prompt: string
  attempt: GenerationAttempt
  repairHints?: readonly string[]
}

interface GenerationResult {
  id: string
  kind: GenerationKind
  payload: JsonObject
}

interface GenerationAvailability {
  protocol: 1
  effect: boolean
  skill: boolean
}

interface GenerationConfig {
  project: string | undefined
  threadId: string | undefined
  provider: string | undefined
  model: string | undefined
}

type T3ErrorCode =
  'CANCELLED' | 'T3_INCOMPLETE' | 'T3_NEEDS_INPUT' | 'T3_UNAVAILABLE' | 'INVALID_REPLY'

interface T3RunOptions {
  args: readonly string[]
  input: string
  timeoutMs: number
  signal: AbortSignal
}

type RunT3 = (options: T3RunOptions) => Promise<unknown>

type QuestionTarget = 't3' | 'agent'

interface QuestionRequest {
  id: string
  target: QuestionTarget
  text: string
}

interface QuestionReply {
  text: string
  provider: string
}

interface QuestionAnswer extends QuestionReply {
  id: string
  target: QuestionTarget
}

interface QuestionConfig {
  threadId: string | undefined
  agentCommand: string | undefined
  agentArgs: readonly string[]
  agentCwd: string
}

type AskProvider = (
  text: string,
  requestId: string,
  config: QuestionConfig,
  signal: AbortSignal,
) => Promise<QuestionReply>

interface ActivitySample {
  active: boolean
  at: number
}

interface T3Connection {
  begin(): Promise<string | null>
  approve(code: string | null, state: string | null): Promise<boolean>
  sample(): Promise<ActivitySample>
  dispose(): Promise<void>
}

interface Generator {
  available(): GenerationAvailability
  ask(request: unknown, signal: AbortSignal): Promise<GenerationResult>
}

interface Questions {
  available(): Record<QuestionTarget, boolean>
  ask(request: unknown, signal: AbortSignal): Promise<QuestionAnswer>
}

export type {
  ActivitySample,
  AskProvider,
  GenerationAttempt,
  GenerationAvailability,
  GenerationConfig,
  GenerationKind,
  GenerationRequest,
  GenerationResult,
  Generator,
  JsonObject,
  JsonValue,
  QuestionAnswer,
  QuestionConfig,
  QuestionReply,
  QuestionRequest,
  Questions,
  QuestionTarget,
  RunT3,
  T3Connection,
  T3ErrorCode,
  T3RunOptions,
}
