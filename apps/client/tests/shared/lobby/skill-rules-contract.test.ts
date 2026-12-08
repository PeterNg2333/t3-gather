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

describe('Firestore skills rules match the shared constants', () => {
  const layer = functionBody('skillLayer')
  const skill = functionBody('validSkill')

  const alt = (values: readonly string[]): string => `(${values.join('|')})`

  test('layer enums are one regex listing exactly the shared values in order', () => {
    const groups = [
      FX_PIECES,
      FX_ANCHORS,
      FX_DEPTHS,
      FX_MOTIONS,
      FX_MOTIFS,
      FX_SPRITES,
      FX_COLOR_SLOTS,
      FX_BLENDS,
    ]
    expect(layer).toContain(`'^${groups.map(alt).join(' ')}$'`)
    expect(layer).toContain(
      "layer.piece + ' ' + layer.anchor + ' ' + layer.depth + ' ' + layer.motion + ' ' + layer.motif + ' ' + layer.sprite + ' ' + layer.color + ' ' + layer.blend",
    )
    expect(layer).toContain('layer.size() == 13')
  })

  test('skill enums are one regex listing exactly the shared values in order', () => {
    const groups = [
      SKILL_KINDS,
      FX_ELEMENTS,
      SKILL_SHAPES,
      SKILL_DELIVERIES,
      SKILL_STACKING,
      SKILL_DAMAGE_TEXTS,
      FX_MOTIFS,
    ]
    expect(skill).toContain(`'^${groups.map(alt).join(' ')}$'`)
    expect(skill).toContain(
      "spec.skillKind + ' ' + spec.element + ' ' + spec.shape + ' ' + spec.delivery + ' ' + spec.stacking + ' ' + spec.damageText + ' ' + spec.statusIcon",
    )
    expect(skill).toContain('spec.size() == 23')
  })

  test('palette gradient lists exactly the shared values', () => {
    expect(functionBody('fxPalette')).toContain(`${alt(FX_GRADIENTS)}$'`)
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
    const power = functionBody('skillPowerOk')
    expect(power).toContain(`p <= ${SKILL_LIMITS.powerMax * 100}`)
    expect(power).toContain(`p * 10 <= ${SKILL_LIMITS.powerPerSecond} * spec.cooldownMs`)
    expect(functionBody('skillPhase')).toContain(`phase.size() <= ${SKILL_LIMITS.phaseLayersMax}`)
    const total = Array.from({ length: SKILL_LIMITS.layersMax }, (_, i) => i + 1).join(', ')
    expect(functionBody('skillPhases')).toContain(`in [${total}]`)
  })

  test('the status rules pair kinds with types and bound magnitude and duration by the shared maxima', () => {
    const status = functionBody('skillStatus')
    const types = Object.keys(SKILL_STATUS_LIMITS).filter((type) => type !== 'none')
    for (const type of types) expect(status).toContain(type)
    const limits = Object.values(SKILL_STATUS_LIMITS)
    const maxMagnitude = Math.max(...limits.map((l) => l.magnitude.max))
    const maxDuration = Math.max(...limits.map((l) => l.durationMs.max))
    expect(status).toContain(`status.magnitude <= ${maxMagnitude}`)
    expect(status).toContain(`status.durationMs <= ${maxDuration}`)
    expect(status).toContain('status.durationMs % 100 == 0')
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
