import { askT3 } from './t3-question.service.ts'
import { askAgent } from './acp-question.service.ts'
import { isRecord } from './json.helper.ts'
import type {
  AskProvider,
  QuestionAnswer,
  QuestionConfig,
  QuestionRequest,
  Questions,
  QuestionTarget,
} from './types.ts'

const TARGETS: readonly QuestionTarget[] = ['t3', 'agent']
const REQUEST_KEYS: readonly string[] = ['id', 'target', 'text']

class QuestionError extends Error {
  readonly status: number

  constructor(code: string, status = 503) {
    super(code)
    this.status = status
  }
}

const invalid = (): QuestionError => new QuestionError('INVALID_REQUEST', 400)

type Providers = Partial<Record<QuestionTarget, AskProvider>>

interface PriorQuestion {
  target: QuestionTarget
  text: string
  result: Promise<QuestionAnswer>
}

class QuestionService implements Questions {
  private readonly requests = new Map<string, PriorQuestion>()
  private readonly busy = new Set<QuestionTarget>()
  private readonly config: Partial<QuestionConfig>
  private readonly providers: Providers

  constructor(config: Partial<QuestionConfig>, providers: Providers) {
    this.config = config
    this.providers = providers
  }

  available(): Record<QuestionTarget, boolean> {
    return { t3: Boolean(this.config.threadId), agent: Boolean(this.config.agentCommand) }
  }

  async ask(input: unknown, signal: AbortSignal): Promise<QuestionAnswer> {
    const { id, target, text } = this.parse(input)
    const provider = this.providers[target]
    if (!this.available()[target] || !provider) throw new QuestionError('NOT_CONFIGURED')
    const prior = this.requests.get(id)
    if (prior) {
      if (prior.target !== target || prior.text !== text)
        throw new QuestionError('REQUEST_CONFLICT', 409)
      return prior.result
    }
    if (this.busy.has(target)) throw new QuestionError('BUSY', 409)
    if (signal.aborted) throw new QuestionError('CANCELLED', 499)
    this.busy.add(target)
    const config = this.fullConfig()
    const result = Promise.resolve()
      .then(() => provider(text.trim(), id, config, signal))
      .then((reply) => {
        if (!reply.text.trim() || reply.text.length > 64000)
          throw new QuestionError('INVALID_REPLY')
        return { id, target, text: reply.text, provider: reply.provider }
      })
      .finally(() => this.busy.delete(target))
    this.requests.set(id, { target, text, result })
    const oldest = this.requests.keys().next().value
    if (this.requests.size > 100 && oldest !== undefined) this.requests.delete(oldest)
    return result
  }

  private parse(value: unknown): QuestionRequest {
    if (!isRecord(value) || Object.keys(value).some((key) => !REQUEST_KEYS.includes(key)))
      throw invalid()
    const { id, target, text } = value
    if (typeof id !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(id)) throw invalid()
    const known = TARGETS.find((item) => item === target)
    if (!known) throw invalid()
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw invalid()
    return { id, target: known, text }
  }

  private fullConfig(): QuestionConfig {
    const { threadId, agentCommand, agentArgs = [], agentCwd = process.cwd() } = this.config
    return { threadId, agentCommand, agentArgs, agentCwd }
  }
}

const createQuestionService = (
  config: Partial<QuestionConfig>,
  providers: Providers = { t3: askT3, agent: askAgent },
): QuestionService => new QuestionService(config, providers)

const questionConfig = (env: NodeJS.ProcessEnv = process.env): QuestionConfig => {
  const threadId = env.GATHER_T3_THREAD_ID?.trim()
  if (threadId && !/^[a-zA-Z0-9:_-]{1,128}$/.test(threadId))
    throw new Error('Invalid GATHER_T3_THREAD_ID.')
  const agentArgs: unknown = JSON.parse(env.GATHER_ACP_ARGS_JSON || '[]')
  if (!Array.isArray(agentArgs) || agentArgs.some((item) => typeof item !== 'string'))
    throw new Error('GATHER_ACP_ARGS_JSON must be a JSON string array.')
  return {
    threadId,
    agentCommand: env.GATHER_ACP_COMMAND?.trim(),
    agentArgs: agentArgs.map(String),
    agentCwd: env.GATHER_ACP_CWD || process.cwd(),
  }
}

export { QuestionError, createQuestionService, questionConfig }
