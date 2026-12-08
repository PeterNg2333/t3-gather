import { describe, expect, test } from 'vitest'
import rulesRaw from '../../../../firestore/firestore.rules.tmpl?raw'
import databaseRulesRaw from '../../../../firestore/database.rules.tmpl.json?raw'
import {
  FX_ANCHORS,
  FX_BLENDS,
  FX_COLOR_SLOTS,
  FX_DEPTHS,
  FX_ELEMENTS,
  FX_GRADIENTS,
  FX_LIMITS,
  FX_MOTIFS,
  FX_MOTIONS,
  FX_PIECES,
  FX_SPRITES,
  SKILL_DAMAGE_TEXTS,
  SKILL_DELIVERIES,
  SKILL_KINDS,
  SKILL_LIMITS,
  SKILL_SHAPES,
  SKILL_STACKING,
  SKILL_STATUS_LIMITS,
} from '@/shared/lobby/fx.constants.ts'

const functionBody = (name: string): string => {
  const start = rulesRaw.indexOf(`function ${name}(`)
  if (start < 0) throw new Error(`rules function ${name} is missing`)
  const end = rulesRaw.indexOf('\n    }\n', start)
  return rulesRaw.slice(start, end)
}
const list = (values: readonly string[]): string => `[${values.map((v) => `'${v}'`).join(', ')}]`

describe('Firestore skills rules match the shared constants', () => {
  const layer = functionBody('skillLayer')
  const skill = functionBody('validSkill')

  test.each([
    ['piece', FX_PIECES],
    ['anchor', FX_ANCHORS],
    ['depth', FX_DEPTHS],
    ['motion', FX_MOTIONS],
    ['motif', FX_MOTIFS],
    ['sprite', FX_SPRITES],
    ['color', FX_COLOR_SLOTS],
    ['blend', FX_BLENDS],
  ] as const)('layer %s lists exactly the shared values', (key, values) => {
    expect(layer).toContain(`layer.${key} in ${list(values)}`)
  })

  test.each([
    ['skillKind', SKILL_KINDS],
    ['element', FX_ELEMENTS],
    ['shape', SKILL_SHAPES],
    ['delivery', SKILL_DELIVERIES],
    ['stacking', SKILL_STACKING],
    ['damageText', SKILL_DAMAGE_TEXTS],
    ['statusIcon', FX_MOTIFS],
  ] as const)('skill %s lists exactly the shared values', (key, values) => {
    expect(skill).toContain(`spec.${key} in ${list(values)}`)
  })

  test('palette gradient lists exactly the shared values', () => {
    expect(functionBody('fxPalette')).toContain(`palette.gradient in ${list(FX_GRADIENTS)}`)
  })

  test('numeric limits match', () => {
    expect(layer).toContain(
      `layer.scale >= ${FX_LIMITS.scale.min} && layer.scale <= ${FX_LIMITS.scale.max}`,
    )
    expect(layer).toContain(
      `layer.count >= ${FX_LIMITS.count.min} && layer.count <= ${FX_LIMITS.count.max}`,
    )
    expect(layer).toContain(`layer.durationMs >= ${FX_LIMITS.layerDurationMinMs}`)
    expect(layer).toContain(`layer.startMs + layer.durationMs <= ${SKILL_LIMITS.phaseMs}`)
    expect(layer).toContain(
      `layer.spin >= ${FX_LIMITS.spin.min} && layer.spin <= ${FX_LIMITS.spin.max}`,
    )
    expect(skill).toContain(`{1,${FX_LIMITS.nameMax}}`)
    expect(skill).toContain(`{0,${SKILL_LIMITS.flavorMax}}`)
    expect(skill).toContain(
      `spec.rangeTiles >= ${SKILL_LIMITS.rangeTiles.min + 1} && spec.rangeTiles <= ${SKILL_LIMITS.rangeTiles.max}`,
    )
    expect(skill).toContain(`spec.radiusTiles <= ${SKILL_LIMITS.radiusTiles.max}`)
    expect(skill).toContain(
      `spec.castMs >= ${SKILL_LIMITS.castMs.min} && spec.castMs <= ${SKILL_LIMITS.castMs.max}`,
    )
    expect(skill).toContain(
      `spec.hits >= ${SKILL_LIMITS.hits.min} && spec.hits <= ${SKILL_LIMITS.hits.max}`,
    )
    expect(skill).toContain(
      `spec.tickMs >= ${SKILL_LIMITS.tickMs.min} && spec.tickMs <= ${SKILL_LIMITS.tickMs.max}`,
    )
    expect(skill).toContain(
      `spec.damage >= ${SKILL_LIMITS.damage.min} && spec.damage <= ${SKILL_LIMITS.damage.max}`,
    )
    expect(skill).toContain(`spec.damage * spec.hits <= ${SKILL_LIMITS.totalDamageMax}`)
    expect(skill).toContain(
      `spec.cooldownMs >= ${SKILL_LIMITS.cooldownMs.min} && spec.cooldownMs <= ${SKILL_LIMITS.cooldownMs.max}`,
    )
    expect(skill).toContain(`skillPower100(spec) <= ${SKILL_LIMITS.powerMax * 100}`)
    expect(skill).toContain(
      `skillPower100(spec) * 10 <= ${SKILL_LIMITS.powerPerSecond} * spec.cooldownMs`,
    )
    expect(functionBody('skillPhase')).toContain(`phase.size() <= ${SKILL_LIMITS.phaseLayersMax}`)
    expect(functionBody('skillPhases')).toContain(`>= 1`)
    expect(functionBody('skillPhases')).toContain(`<= ${SKILL_LIMITS.layersMax}`)
  })

  test('every status type has its magnitude and duration range in the rules', () => {
    const status = functionBody('skillStatus')
    for (const [type, limits] of Object.entries(SKILL_STATUS_LIMITS)) {
      if (type === 'none') continue
      const line = status.split('\n').find((row) => row.includes(`status.type == '${type}'`))
      expect(line, type).toBeDefined()
      const { magnitude, durationMs } = limits
      if (magnitude.max === 0) expect(line).toContain('status.magnitude == 0')
      else
        expect(line).toContain(
          `status.magnitude >= ${magnitude.min} && status.magnitude <= ${magnitude.max}`,
        )
      if (durationMs.max === 0) expect(line).toContain('status.durationMs == 0')
      else
        expect(line).toContain(
          `status.durationMs >= ${durationMs.min} && status.durationMs <= ${durationMs.max}`,
        )
    }
  })

  test('the save cooldown, revision and server time rules are present and delete is not allowed', () => {
    const match = rulesRaw.slice(rulesRaw.indexOf('match /skills/{uid}'))
    const block = match.slice(0, match.indexOf('\n    }\n'))
    expect(block).toContain(`duration.value(${SKILL_LIMITS.saveCooldownMs / 60_000}, 'm')`)
    expect(block).toContain('request.resource.data.generatedAt == request.time')
    expect(block).toContain('request.resource.data.revision == resource.data.revision + 1')
    expect(block).not.toMatch(/allow [^:]*delete/)
    expect(block).not.toMatch(/allow [^:]*write/)
  })

  test('the RTDB shot rules accept the skill kind with a required revision', () => {
    const fx = (
      JSON.parse(databaseRulesRaw) as {
        rules: { fx: { $uid: Record<string, { '.validate'?: string }> } }
      }
    ).rules.fx.$uid
    expect(fx.k!['.validate']).toContain('fire|water|snow|skill')
    expect(fx.s!['.validate']).toContain("=== 'skill'")
    expect(fx['.validate']).toContain("child('s').isNumber()")
  })
})
