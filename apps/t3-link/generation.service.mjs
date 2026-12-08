import { runT3 } from './t3-cli.runner.mjs'

const REQUEST_KEYS = ['id', 'kind', 'prompt', 'attempt', 'repairHints']
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/
const HINT_PATTERN = /^[A-Za-z0-9_.]{1,64}: [a-z ]{1,40}$/
const SAFE_NAME = /^[A-Za-z0-9:_./\\ -]{1,260}$/
const SAFE_SLUG = /^[A-Za-z0-9._:/-]{1,128}$/
const LIMITS = { promptMax: 280, hintsMax: 8, payloadMax: 16000, timeoutMs: 85000 }

class GenerationError extends Error {
  constructor(code, status = 503) {
    super(code)
    this.status = status
  }
}

const isPlainObject = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const KIND_RULES = {
  effect:
    '6. Total durationMs is 500-10000. Use 1-6 layers and spread them over time with startMs\n   (wind-up, peak, fade). Layer durationMs is at least 100 and ends before the total.\n   scale is 0.25-4, count is 1-24, spin is -2 to 2, shake and flash are 0-2.',
}

const fill = (template, values) =>
  template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => values[key] ?? '')

const cleanPrompt = (prompt) =>
  prompt
    .replace(/\r/g, '')
    .replace(/[<>]/g, (char) => (char === '<' ? '‹' : '›'))
    .trim()

const repairBlock = (hints) =>
  hints?.length
    ? `Your previous reply was rejected for these fields:\n${hints.map((hint) => `- ${hint}`).join('\n')}\nReply again with the complete corrected JSON object only.`
    : ''

const parseFenced = (reply) => {
  const body = reply
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  try {
    return JSON.parse(body)
  } catch {
    throw new GenerationError('INVALID_REPLY')
  }
}

const readOutput = (result) => {
  if (!result || result.status !== 'completed') throw new GenerationError('T3_INCOMPLETE')
  let output = result.output
  if (output === undefined && typeof result.reply === 'string') output = parseFenced(result.reply)
  if (typeof output === 'string') output = parseFenced(output)
  if (!isPlainObject(output)) throw new GenerationError('INVALID_REPLY')
  if (Buffer.byteLength(JSON.stringify(output)) > LIMITS.payloadMax)
    throw new GenerationError('INVALID_REPLY')
  return output
}

class GenerationService {
  requests = new Map()
  busy = false

  constructor(config, { template, schemas, run = runT3 }) {
    this.config = config
    this.template = template
    this.schemas = schemas
    this.run = run
  }

  available() {
    return {
      protocol: 1,
      effect: Boolean(this.config.project || this.config.threadId),
      skill: false,
    }
  }

  validate(request) {
    if (!isPlainObject(request)) throw new GenerationError('INVALID_REQUEST', 400)
    if (Object.keys(request).some((key) => !REQUEST_KEYS.includes(key)))
      throw new GenerationError('INVALID_REQUEST', 400)
    if (typeof request.id !== 'string' || !ID_PATTERN.test(request.id))
      throw new GenerationError('INVALID_REQUEST', 400)
    if (!['effect', 'skill'].includes(request.kind))
      throw new GenerationError('INVALID_REQUEST', 400)
    if (
      typeof request.prompt !== 'string' ||
      !request.prompt.trim() ||
      request.prompt.length > LIMITS.promptMax
    )
      throw new GenerationError('INVALID_REQUEST', 400)
    if (![1, 2].includes(request.attempt)) throw new GenerationError('INVALID_REQUEST', 400)
    const hints = request.repairHints
    if (hints !== undefined) {
      if (
        request.attempt !== 2 ||
        !Array.isArray(hints) ||
        hints.length > LIMITS.hintsMax ||
        hints.some((hint) => typeof hint !== 'string' || !HINT_PATTERN.test(hint))
      )
        throw new GenerationError('INVALID_REQUEST', 400)
    }
  }

  buildInput({ id, kind, prompt, repairHints }) {
    return fill(this.template, {
      KIND: kind,
      KIND_RULES: KIND_RULES[kind],
      ID: id,
      PROMPT: cleanPrompt(prompt),
      REPAIR: repairBlock(repairHints),
    })
  }

  buildArgs(kind) {
    const { project, threadId, provider, model } = this.config
    const base = ['--output-schema', this.schemas[kind], '--wait', '--json']
    if (project)
      return [
        'thread',
        'start',
        '--title',
        'Gather-FX',
        ...base,
        ...(provider && model ? ['--provider', provider, '--model', model] : []),
        project,
        '-',
      ]
    return ['thread', 'send', ...base, threadId, '-']
  }

  async ask(request, signal) {
    this.validate(request)
    const { id, kind, prompt, attempt } = request
    const prior = this.requests.get(id)
    if (prior) {
      if (prior.kind !== kind || prior.prompt !== prompt || prior.attempt !== attempt)
        throw new GenerationError('REQUEST_CONFLICT', 409)
      return prior.result
    }
    if (!this.available()[kind] || !this.schemas[kind]) throw new GenerationError('NOT_CONFIGURED')
    if (this.busy) throw new GenerationError('BUSY', 409)
    if (signal.aborted) throw new GenerationError('CANCELLED', 499)
    this.busy = true
    const result = this.execute(request, signal)
      .then((payload) => ({ id, kind, payload }))
      .finally(() => {
        this.busy = false
      })
    this.requests.set(id, { kind, prompt, attempt, result })
    if (this.requests.size > 100) this.requests.delete(this.requests.keys().next().value)
    return result
  }

  async execute(request, signal) {
    let raw
    try {
      raw = await this.run({
        args: this.buildArgs(request.kind),
        input: this.buildInput(request),
        timeoutMs: LIMITS.timeoutMs,
        signal,
      })
    } catch (error) {
      const code = /^[A-Z0-9_]+$/.test(error.message) ? error.message : 'T3_UNAVAILABLE'
      throw new GenerationError(code, code === 'CANCELLED' ? 499 : 503)
    }
    return readOutput(raw)
  }
}

const generationConfig = (env = process.env) => {
  const project = env.GATHER_T3_GEN_PROJECT?.trim()
  const threadId = env.GATHER_T3_GEN_THREAD_ID?.trim()
  const provider = env.GATHER_T3_GEN_PROVIDER?.trim()
  const model = env.GATHER_T3_GEN_MODEL?.trim()
  if (project && !SAFE_NAME.test(project)) throw new Error('Invalid GATHER_T3_GEN_PROJECT.')
  if (threadId && !/^[a-zA-Z0-9:_-]{1,128}$/.test(threadId))
    throw new Error('Invalid GATHER_T3_GEN_THREAD_ID.')
  if (Boolean(provider) !== Boolean(model))
    throw new Error('Set both GATHER_T3_GEN_PROVIDER and GATHER_T3_GEN_MODEL, or neither.')
  if ((provider && !SAFE_SLUG.test(provider)) || (model && !SAFE_SLUG.test(model)))
    throw new Error('Invalid GATHER_T3_GEN_PROVIDER or GATHER_T3_GEN_MODEL.')
  return { project, threadId, provider, model }
}

export { GenerationError, GenerationService, generationConfig, readOutput }
