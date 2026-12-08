import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GenerationService } from '#gen'
import { SAMPLE_EFFECT, SAMPLE_SKILL, T3CliSimulator } from '#simulator'

const template = 'KIND={{KIND}}\nID={{ID}}\n<request>\n{{PROMPT}}\n</request>\n{{REPAIR}}'
const schemas = {
  effect: '/schemas/effect-spec.v1.json',
  skill: '/schemas/skill-spec.v1.json',
}

const makeService = (simulator: T3CliSimulator) =>
  new GenerationService({ project: '/simulated' }, { template, schemas, run: simulator.run })

test('typed simulator returns schema-conformant effect and skill payloads and records history', async () => {
  const simulator = new T3CliSimulator({ mode: 'valid' })
  const service = makeService(simulator)
  const effect = await service.ask(
    { id: 'sim-effect-01', kind: 'effect', prompt: 'fireworks', attempt: 1 },
    new AbortController().signal,
  )
  const skill = await service.ask(
    { id: 'sim-skill-01', kind: 'skill', prompt: 'frost ring', attempt: 1 },
    new AbortController().signal,
  )
  assert.deepEqual(effect.payload, SAMPLE_EFFECT)
  assert.deepEqual(skill.payload, SAMPLE_SKILL)
  assert.equal(simulator.history.length, 2)
  assert.equal(simulator.history[0]?.kind, 'effect')
  assert.equal(simulator.history[1]?.kind, 'skill')
})

test('typed simulator models fenced replies, repair attempts, and error codes', async () => {
  const simulator = new T3CliSimulator({ mode: 'valid', fenced: true })
  const service = makeService(simulator)
  const fenced = await service.ask(
    { id: 'sim-fenced-01', kind: 'effect', prompt: 'sparks', attempt: 1 },
    new AbortController().signal,
  )
  assert.deepEqual(fenced.payload, SAMPLE_EFFECT)

  simulator.setScenario({ mode: 'repair', firstOutput: { broken: true } })
  const first = await service.ask(
    { id: 'sim-repair-01', kind: 'skill', prompt: 'ice', attempt: 1 },
    new AbortController().signal,
  )
  assert.deepEqual(first.payload, { broken: true })
  const repaired = await service.ask(
    {
      id: 'sim-repair-02',
      kind: 'skill',
      prompt: 'ice',
      attempt: 2,
      repairHints: ['damage: too high'],
    },
    new AbortController().signal,
  )
  assert.deepEqual(repaired.payload, SAMPLE_SKILL)
  assert.equal(simulator.history.at(-1)?.hasRepairHints, true)

  simulator.setScenario({ mode: 'error', code: 'T3_NEEDS_INPUT' })
  await assert.rejects(
    service.ask(
      { id: 'sim-error-01', kind: 'effect', prompt: 'storm', attempt: 1 },
      new AbortController().signal,
    ),
    /T3_NEEDS_INPUT/,
  )
})
