import { askT3 } from './t3-question.service.mjs'
import { askAgent } from './acp-question.service.mjs'

class QuestionError extends Error {
  constructor(code, status = 503) {
    super(code)
    this.status = status
  }
}

class QuestionService {
  requests = new Map()
  busy = new Set()

  constructor(config, providers) {
    this.config = config
    this.providers = providers
  }

  available() {
    return { t3: Boolean(this.config.threadId), agent: Boolean(this.config.agentCommand) }
  }

  validate(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request))
      throw new QuestionError('INVALID_REQUEST', 400)
    if (Object.keys(request).some((key) => !['id', 'target', 'text'].includes(key)))
      throw new QuestionError('INVALID_REQUEST', 400)
    if (typeof request.id !== 'string' || !/^[a-zA-Z0-9-]{8,64}$/.test(request.id))
      throw new QuestionError('INVALID_REQUEST', 400)
    if (!['t3', 'agent'].includes(request.target)) throw new QuestionError('INVALID_REQUEST', 400)
    this.validateText(request.text)
  }

  validateText(text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 2000)
      throw new QuestionError('INVALID_REQUEST', 400)
  }

  async ask(request, signal) {
    this.validate(request)
    const { id, target, text } = request
    if (!this.available()[target]) throw new QuestionError('NOT_CONFIGURED')
    const prior = this.requests.get(id)
    if (prior) {
      if (prior.target !== target || prior.text !== text)
        throw new QuestionError('REQUEST_CONFLICT', 409)
      return prior.result
    }
    if (this.busy.has(target)) throw new QuestionError('BUSY', 409)
    if (signal.aborted) throw new QuestionError('CANCELLED', 499)
    this.busy.add(target)
    const result = Promise.resolve()
      .then(() => this.providers[target](text.trim(), id, this.config, signal))
      .then((reply) => {
        if (!reply?.text?.trim() || reply.text.length > 64000)
          throw new QuestionError('INVALID_REPLY')
        return { id, target, text: reply.text, provider: reply.provider }
      })
      .finally(() => this.busy.delete(target))
    this.requests.set(id, { target, text, result })
    if (this.requests.size > 100) this.requests.delete(this.requests.keys().next().value)
    return result
  }
}

const createQuestionService = (config, providers = { t3: askT3, agent: askAgent }) =>
  new QuestionService(config, providers)

const questionConfig = (env = process.env) => {
  const threadId = env.GATHER_T3_THREAD_ID?.trim()
  if (threadId && !/^[a-zA-Z0-9:_-]{1,128}$/.test(threadId))
    throw new Error('Invalid GATHER_T3_THREAD_ID.')
  const agentArgs = JSON.parse(env.GATHER_ACP_ARGS_JSON || '[]')
  if (!Array.isArray(agentArgs) || agentArgs.some((item) => typeof item !== 'string'))
    throw new Error('GATHER_ACP_ARGS_JSON must be a JSON string array.')
  return {
    threadId,
    agentCommand: env.GATHER_ACP_COMMAND?.trim(),
    agentArgs,
    agentCwd: env.GATHER_ACP_CWD || process.cwd(),
  }
}

export { QuestionError, createQuestionService, questionConfig }
