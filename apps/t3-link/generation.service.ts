import { runT3 } from './t3-cli.runner.ts'
import { errorCode, isJsonObject, isRecord } from './json.helper.ts'
import type {
  GenerationAttempt,
  GenerationAvailability,
  GenerationConfig,
  GenerationKind,
  GenerationRequest,
  GenerationResult,
  Generator,
  JsonObject,
  RunT3,
  T3RunOptions,
} from './types.ts'

const REQUEST_KEYS: readonly string[] = ['id', 'kind', 'prompt', 'attempt', 'repairHints']
const KINDS: readonly GenerationKind[] = ['effect', 'skill']
const ATTEMPTS: readonly GenerationAttempt[] = [1, 2]
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/
const HINT_PATTERN = /^[A-Za-z0-9_.]{1,64}: [a-z ]{1,40}$/
const SAFE_NAME = /^[A-Za-z0-9:_./\\ -]{1,260}$/
const SAFE_SLUG = /^[A-Za-z0-9._:/-]{1,128}$/
const LIMITS = { promptMax: 280, hintsMax: 8, payloadMax: 16000, timeoutMs: 85000 }

const SIGNATURES: readonly string[] = [
  'groundCrack or fissure with a burst on the target',
  'slash or claw marks across the target',
  'a vortex or wave that reaches the target',
  'a swirl, puddle or shockwave on the floor',
  'an orb, barrier or chains around the target',
  'an eruption or spikes running toward the target',
  'lightning, meteor or blades from the sky',
  'a beam or cone from the caster to the target',
  'an implode that ends in an explosion',
  'rays, a portal or wisps for a mystic mood',
  'vines and smoke for a nature or poison mood',
  'pillars of light with ringHalo rings',
  'projectiles, rain or a summon built from the theme sprite',
  'confetti, coins or a spotlight for a celebration',
  'a cloud, rainbow or bubbles that show a mood',
  'notes, heal or speedLines that show what the player is doing',
]

const signatureFor = (id: string): string => {
  let hash = 0
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003
  return SIGNATURES[hash % SIGNATURES.length] ?? ''
}

class GenerationError extends Error {
  readonly status: number

  constructor(code: string, status = 503) {
    super(code)
    this.status = status
  }
}

const invalid = (): GenerationError => new GenerationError('INVALID_REQUEST', 400)

const KIND_RULES: Readonly<Record<GenerationKind, string>> = {
  effect:
    '6. Total durationMs is 500-10000. Use 1-6 layers and spread them over time with startMs\n   (wind-up, peak, fade). Layer durationMs is at least 100 and ends before the total.\n   scale is 0.25-4, count is 1-24, spin is -2 to 2, shake and flash are 0-2.',
  skill:
    '6. Put 1-3 layers in each of phases.windup, phases.impact and phases.linger, at most 7 in\n   total. A layer startMs is 0-2900 and startMs + durationMs is at most 3000 (the time is\n   counted from the start of its phase). castMs is 0-1500, hits is 1-5, tickMs is 200-1000.\n   Attack and debuff skills use shape single, line, cone or circle and rangeTiles 1-8.\n   Only the circle shape has radiusTiles 1-3 (all others use 0). Defence and buff skills use\n   shape "self", rangeTiles 0, radiusTiles 0 and damage 0.\n   Fair play: every attack deals 15 damage per cast and every debuff 5, split over its hits.\n   Set damage to that total divided by hits, rounded up (an attack with 3 hits uses 5).\n   The game sets cooldownMs (4000-20000) from the skill: a bigger area, a longer range or a\n   stronger status gives a longer cooldown, and a longer castMs wind-up gives a shorter one.\n   A shield or guard slows its user by the same amount while it lasts, and haste makes its\n   user take that much more damage. So make the skill clever, not strong: choose the shape,\n   range, wind-up, hits and status that fit the idea, and leave the opponent a way to\n   dodge or counter it.\n   status.type by skillKind: attack none or knockback (magnitude 1-3, durationMs 0);\n   defence none, shield (magnitude 1-40) or guard (magnitude 1-30), durationMs 100-6000;\n   buff none or haste (magnitude 1-30, durationMs 100-6000); debuff none, slow (magnitude\n   1-40, durationMs 100-3000), freeze (magnitude 0, durationMs 100-1500) or silence\n   (magnitude 0, durationMs 100-2000). With "none" use magnitude 0 and durationMs 0.\n   Every status durationMs is a multiple of 100. Each cast applies its status once.\n   If the request asks for something impossible ("instant kill", "infinite", "unblockable"),\n   make a fair skill that keeps the idea and mention the trade-off in "flavor" (at most 120\n   characters).',
}

const parseFenced = (reply: string): unknown => {
  const body = reply
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  try {
    return JSON.parse(body) as unknown
  } catch {
    throw new GenerationError('INVALID_REPLY')
  }
}

const readOutput = (result: unknown): JsonObject => {
  if (!isRecord(result) || result.status !== 'completed') throw new GenerationError('T3_INCOMPLETE')
  let output = result.output
  if (output === undefined && typeof result.reply === 'string') output = parseFenced(result.reply)
  if (typeof output === 'string') output = parseFenced(output)
  if (!isJsonObject(output)) throw new GenerationError('INVALID_REPLY')
  if (Buffer.byteLength(JSON.stringify(output)) > LIMITS.payloadMax)
    throw new GenerationError('INVALID_REPLY')
  return output
}

const parseRequest = (value: unknown): GenerationRequest => {
  if (!isRecord(value) || Object.keys(value).some((key) => !REQUEST_KEYS.includes(key)))
    throw invalid()
  const { id, kind, prompt, attempt, repairHints } = value
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw invalid()
  const knownKind = KINDS.find((item) => item === kind)
  const knownAttempt = ATTEMPTS.find((item) => item === attempt)
  if (!knownKind || !knownAttempt) throw invalid()
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > LIMITS.promptMax)
    throw invalid()
  const hintsOk =
    repairHints === undefined ||
    (knownAttempt === 2 &&
      Array.isArray(repairHints) &&
      repairHints.length <= LIMITS.hintsMax &&
      repairHints.every((hint) => typeof hint === 'string' && HINT_PATTERN.test(hint)))
  if (!hintsOk) throw invalid()
  const hints = Array.isArray(repairHints) ? repairHints.map(String) : undefined
  return {
    id,
    kind: knownKind,
    prompt,
    attempt: knownAttempt,
    ...(hints ? { repairHints: hints } : {}),
  }
}

interface GenerationDeps {
  template: string
  schemas: Partial<Record<GenerationKind, string>>
  pieceGuide?: string
  run?: RunT3
}

interface PriorRequest {
  kind: GenerationKind
  prompt: string
  attempt: GenerationAttempt
  result: Promise<GenerationResult>
}

class GenerationService implements Generator {
  private readonly requests = new Map<string, PriorRequest>()
  private busy = false
  private readonly config: Partial<GenerationConfig>
  private readonly template: string
  private readonly schemas: Partial<Record<GenerationKind, string>>
  private readonly run: RunT3
  private readonly pieceGuide: string

  constructor(
    config: Partial<GenerationConfig>,
    { template, schemas, pieceGuide = '', run = runT3 }: GenerationDeps,
  ) {
    this.config = config
    this.template = template
    this.schemas = schemas
    this.run = run
    this.pieceGuide = pieceGuide
  }

  available(): GenerationAvailability {
    const configured = Boolean(this.config.project || this.config.threadId)
    return { protocol: 1, effect: configured, skill: configured }
  }

  async ask(input: unknown, signal: AbortSignal): Promise<GenerationResult> {
    return this.start(parseRequest(input), signal)
  }

  private start(request: GenerationRequest, signal: AbortSignal): Promise<GenerationResult> {
    const { id, kind, prompt, attempt } = request
    const prior = this.requests.get(id)
    if (prior) {
      if (prior.kind !== kind || prior.prompt !== prompt || prior.attempt !== attempt)
        return Promise.reject(new GenerationError('REQUEST_CONFLICT', 409))
      return prior.result
    }
    const schema = this.schemas[kind]
    if (!this.available()[kind] || !schema)
      return Promise.reject(new GenerationError('NOT_CONFIGURED'))
    if (this.busy) return Promise.reject(new GenerationError('BUSY', 409))
    if (signal.aborted) return Promise.reject(new GenerationError('CANCELLED', 499))
    this.busy = true
    const result = this.execute(request, schema, signal)
      .then((payload) => ({ id, kind, payload }))
      .finally(() => {
        this.busy = false
      })
    this.requests.set(id, { kind, prompt, attempt, result })
    const oldest = this.requests.keys().next().value
    if (this.requests.size > 100 && oldest !== undefined) this.requests.delete(oldest)
    return result
  }

  buildInput({ id, kind, prompt, repairHints }: GenerationRequest): string {
    const cleaned = prompt
      .replace(/\r/g, '')
      .replace(/[<>]/g, (char) => (char === '<' ? '‹' : '›'))
      .trim()
    const repair = repairHints?.length
      ? `Your previous reply was rejected for these fields:\n${repairHints.map((hint) => `- ${hint}`).join('\n')}\nReply again with the complete corrected JSON object only.`
      : ''
    const values: Readonly<Record<string, string>> = {
      KIND: kind,
      KIND_RULES: KIND_RULES[kind],
      PIECES: this.pieceGuide,
      STYLE: `   If it suits the request, try this signature: ${signatureFor(id)}.`,
      ID: id,
      PROMPT: cleaned,
      REPAIR: repair,
    }
    return this.template.replace(/\{\{([A-Z_]+)\}\}/g, (_, key: string) => values[key] ?? '')
  }

  buildArgs(schema: string): readonly string[] {
    const { project, threadId = '', provider, model } = this.config
    const base = ['--output-schema', schema, '--wait', '--json']
    if (!project) return ['thread', 'send', ...base, threadId, '-']
    const pinned = provider && model ? ['--provider', provider, '--model', model] : []
    return ['thread', 'start', '--title', 'Gather-FX', ...base, ...pinned, project, '-']
  }

  private async execute(
    request: GenerationRequest,
    schema: string,
    signal: AbortSignal,
  ): Promise<JsonObject> {
    const options: T3RunOptions = {
      args: this.buildArgs(schema),
      input: this.buildInput(request),
      timeoutMs: LIMITS.timeoutMs,
      signal,
    }
    let raw: unknown
    try {
      raw = await this.run(options)
    } catch (error) {
      const code = errorCode(error) || 'T3_UNAVAILABLE'
      throw new GenerationError(code, code === 'CANCELLED' ? 499 : 503)
    }
    return readOutput(raw)
  }
}

const generationConfig = (env: NodeJS.ProcessEnv = process.env): GenerationConfig => {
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

export { GenerationError, GenerationService, generationConfig, parseRequest, readOutput }
