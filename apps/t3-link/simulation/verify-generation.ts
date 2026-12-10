import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { request, type IncomingHttpHeaders } from 'node:http'
import { fileURLToPath } from 'node:url'
import { APP_ORIGINS } from '#constants'
import { GenerationService, generationConfig } from '#gen'
import { createLinkServer } from '#http'
import { loadPieceGuide } from '#piece-guide'
import { isRecord } from '#json'
import { runT3 } from '#t3-cli'
import type { GenerationKind, JsonObject } from '#types'
import { T3CliSimulator } from './t3-cli.simulator.ts'

interface HttpReply {
  readonly status: number | undefined
  readonly headers: IncomingHttpHeaders
  readonly text: string
}

interface JsonSchemaNode {
  readonly type?: string
  readonly const?: string | number
  readonly enum?: readonly (string | number)[]
  readonly items?: JsonSchemaNode
  readonly required?: readonly string[]
  readonly additionalProperties?: boolean
  readonly properties?: Readonly<Record<string, JsonSchemaNode>>
}

const TEMPLATE_PATH = new URL('../prompts/fx-generator.v1.md', import.meta.url)
const EFFECT_SCHEMA_PATH = fileURLToPath(new URL('../schemas/effect-spec.v1.json', import.meta.url))
const SKILL_SCHEMA_PATH = fileURLToPath(new URL('../schemas/skill-spec.v1.json', import.meta.url))

const loadSchema = (path: string): JsonSchemaNode =>
  JSON.parse(readFileSync(path, 'utf8')) as JsonSchemaNode

class SchemaValidator {
  validate(value: unknown, schema: JsonSchemaNode, path: string): void {
    if (schema.const !== undefined) assert.equal(value, schema.const, `${path} const mismatch`)
    if (schema.enum)
      assert.ok(
        (typeof value === 'string' || typeof value === 'number') && schema.enum.includes(value),
        `${path} must be in enum`,
      )
    if (schema.type === 'number' || schema.type === 'string')
      assert.equal(typeof value, schema.type, `${path} must be ${schema.type}`)
    if (schema.type === 'array') this.validateArray(value, schema, path)
    if (schema.type === 'object') this.validateObject(value, schema, path)
  }

  private validateArray(value: unknown, schema: JsonSchemaNode, path: string): void {
    assert.ok(Array.isArray(value), `${path} must be array`)
    if (!schema.items) return
    value.forEach((entry, index) => this.validate(entry, schema.items!, `${path}[${index}]`))
  }

  private validateObject(value: unknown, schema: JsonSchemaNode, path: string): void {
    assert.ok(isRecord(value), `${path} must be object`)
    const props = schema.properties ?? {}
    for (const key of schema.required ?? []) assert.ok(key in value, `${path}.${key} is required`)
    if (schema.additionalProperties === false) {
      Object.keys(value).forEach((key) => assert.ok(key in props, `${path}.${key} is not allowed`))
    }
    Object.entries(props).forEach(([key, propSchema]) => {
      if (key in value) this.validate(value[key], propSchema, `${path}.${key}`)
    })
  }
}

const validator = new SchemaValidator()
const validateNode = (value: unknown, schema: JsonSchemaNode, path: string): void =>
  validator.validate(value, schema, path)

const sendHttp = (
  port: number,
  path: string,
  method: string,
  headers: Record<string, string>,
  body = '',
): Promise<HttpReply> =>
  new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers: { Host: '127.0.0.1:17879', Origin: APP_ORIGINS[0], ...headers },
      },
      (response) => {
        let text = ''
        response.setEncoding('utf8')
        response.on('data', (chunk: string) => {
          text += chunk
        })
        response.on('end', () =>
          resolve({ status: response.statusCode, headers: response.headers, text }),
        )
      },
    )
    req.on('error', reject)
    req.end(body)
  })

const runVerification = async (live: boolean): Promise<void> => {
  const simulator = new T3CliSimulator({ mode: 'valid' })
  const config = live ? generationConfig() : { project: '/simulated/gather-fx' }
  const generation = new GenerationService(config, {
    template: readFileSync(TEMPLATE_PATH, 'utf8'),
    pieceGuide: loadPieceGuide(),
    schemas: { effect: EFFECT_SCHEMA_PATH, skill: SKILL_SCHEMA_PATH },
    run: live ? runT3 : simulator.run,
  })
  const server = createLinkServer({
    connection: { sample: async () => ({ active: true, at: Date.now() }) },
    generation,
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Could not bind verification server')
  const schemas: Record<GenerationKind, JsonSchemaNode> = {
    effect: loadSchema(EFFECT_SCHEMA_PATH),
    skill: loadSchema(SKILL_SCHEMA_PATH),
  }
  const jsonHeaders = { 'Content-Type': 'application/json' }
  try {
    const cfg = await sendHttp(address.port, '/gen/config', 'GET', {})
    assert.equal(cfg.status, 200)
    assert.deepEqual(JSON.parse(cfg.text), { protocol: 1, effect: true, skill: true })
    for (const [kind, prompt] of [
      ['effect', 'fireworks over the cafe'],
      ['skill', 'frost ring that slows nearby rivals'],
    ] as const) {
      const response = await sendHttp(
        address.port,
        '/gen/ask',
        'POST',
        jsonHeaders,
        JSON.stringify({ id: `verify-${kind}-1001`, kind, prompt, attempt: 1 }),
      )
      assert.equal(response.status, 200, `${kind} generation failed: ${response.text}`)
      const parsed = JSON.parse(response.text) as {
        id: string
        kind: GenerationKind
        payload: JsonObject
      }
      assert.equal(parsed.kind, kind)
      validateNode(parsed.payload, schemas[kind], kind)
    }
    const badOrigin = await sendHttp(
      address.port,
      '/gen/ask',
      'POST',
      { ...jsonHeaders, Origin: 'https://evil.example' },
      JSON.stringify({ id: 'verify-evil-1002', kind: 'effect', prompt: 'spark', attempt: 1 }),
    )
    assert.equal(badOrigin.status, 403)
    const badPrompt = await sendHttp(
      address.port,
      '/gen/ask',
      'POST',
      jsonHeaders,
      JSON.stringify({ id: 'verify-bad-1003', kind: 'effect', prompt: '   ', attempt: 1 }),
    )
    assert.equal(badPrompt.status, 400)
    if (!live) {
      simulator.setScenario({ mode: 'error', code: 'T3_NEEDS_INPUT' })
      const needsInput = await sendHttp(
        address.port,
        '/gen/ask',
        'POST',
        jsonHeaders,
        JSON.stringify({ id: 'verify-err-1004', kind: 'effect', prompt: 'rain', attempt: 1 }),
      )
      assert.equal(needsInput.status, 503)
      assert.deepEqual(JSON.parse(needsInput.text), { error: 'T3_NEEDS_INPUT' })
      assert.equal(simulator.history.length, 3)
    }
    console.log(
      `t3-link generation verification passed (${live ? 'live T3 CLI' : 'typed simulator'}: config, effect schema, skill schema, security rejections).`,
    )
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await runVerification(process.argv.includes('--live'))
}

export { runVerification, validateNode }
