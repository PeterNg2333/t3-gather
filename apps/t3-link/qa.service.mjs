import { askT3 } from './t3-question.service.mjs'
import { askAgent } from './acp-question.service.mjs'

class QuestionError extends Error {
  constructor(code, status = 503) {
    super(code)
    this.status = status
  }
}

const createQuestionService = (config, providers = { t3: askT3, agent: askAgent }) => {
  const requests = new Map()
  const busy = new Set()
  const available = () => ({ t3: Boolean(config.threadId), agent: Boolean(config.agentCommand) })
  return {
    available,
    ask: async (request, signal) => {
      if (
        !request ||
        typeof request !== 'object' ||
        Array.isArray(request) ||
        typeof request.id !== 'string' ||
        Object.keys(request).some((key) => !['id', 'target', 'text'].includes(key)) ||
        !/^[a-zA-Z0-9-]{8,64}$/.test(request.id ?? '') ||
        !['t3', 'agent'].includes(request.target) ||
        typeof request.text !== 'string' ||
        !request.text.trim() ||
        request.text.length > 2000
      )
        throw new QuestionError('INVALID_REQUEST', 400)
      const { id, target, text } = request
      if (!available()[target]) throw new QuestionError('NOT_CONFIGURED')
      const prior = requests.get(id)
      if (prior) {
        if (prior.target !== target || prior.text !== text)
          throw new QuestionError('REQUEST_CONFLICT', 409)
        return prior.result
      }
      if (busy.has(target)) throw new QuestionError('BUSY', 409)
      if (signal.aborted) throw new QuestionError('CANCELLED', 499)
      busy.add(target)
      const result = Promise.resolve()
        .then(() => providers[target](text.trim(), id, config, signal))
        .then((reply) => {
          if (!reply?.text?.trim() || reply.text.length > 64000)
            throw new QuestionError('INVALID_REPLY')
          return { id, target, text: reply.text, provider: reply.provider }
        })
        .finally(() => busy.delete(target))
      requests.set(id, { target, text, result })
      if (requests.size > 100) requests.delete(requests.keys().next().value)
      return result
    },
  }
}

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
