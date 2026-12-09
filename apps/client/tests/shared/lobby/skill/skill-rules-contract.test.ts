import { describe, expect, test } from 'vitest'
import rawRules from '@repo/apps/firestore/firestore.rules.tmpl?raw'
import databaseRulesRaw from '@repo/apps/firestore/database.rules.tmpl.json?raw'
import { FX_ELEMENTS, FX_GRADIENTS, FX_LIMITS, FX_MOTIFS } from '@/shared/lobby/fx/fx.constants.ts'
import { FX_PICTURE_LIMITS } from '@/shared/lobby/fx/fx-picture.dto.ts'
import {
  SKILL_DAMAGE_TEXTS,
  SKILL_DELIVERIES,
  SKILL_KINDS,
  SKILL_LIMITS,
  SKILL_SHAPES,
  SKILL_STACKING,
  SKILL_STATUS_LIMITS,
} from '@/shared/lobby/skill/skill.constants.ts'

const rulesRaw = rawRules.replaceAll('\r\n', '\n')

const functionBody = (name: string): string => {
  const start = rulesRaw.indexOf(`function ${name}(`)
  if (start < 0) throw new Error(`rules function ${name} is missing`)
  const end = rulesRaw.indexOf('\n    }\n', start)
  return rulesRaw.slice(start, end)
}

describe('Firestore skills rules match the shared constants', () => {
  const skill = functionBody('validSkill')

  const alt = (values: readonly string[]): string => `(${values.join('|')})`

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
    expect(skill).toContain(
      `spec.size() == 24 && spec.pictures is string && spec.pictures.size() <= ${FX_PICTURE_LIMITS.jsonMax}`,
    )
  })

  test('palette gradient lists exactly the shared values', () => {
    expect(functionBody('fxPalette')).toContain(`${alt(FX_GRADIENTS)}$'`)
  })

  test('numeric limits match', () => {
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
    expect(power).toContain(
      `spec.cooldownMs >= ${SKILL_LIMITS.statusUptimeDivisor} * spec.status.durationMs`,
    )
    expect(skill).toContain(
      `spec.phases is string && spec.phases.size() <= ${SKILL_LIMITS.phasesJsonMax}`,
    )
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

  test('RTDB separates skill casts onto /skillFx from projectile shots on /fx', () => {
    const parsed = JSON.parse(databaseRulesRaw) as {
      rules: {
        fx: { $uid: Record<string, { '.validate'?: string }> }
        skillFx: { $uid: Record<string, { '.validate'?: string }> }
      }
    }
    const fx = parsed.rules.fx.$uid
    const skillFx = parsed.rules.skillFx.$uid
    expect(fx.k!['.validate']).toContain('fire|water|snow')
    expect(fx.k!['.validate']).not.toContain('skill')
    expect(skillFx.k!['.validate']).toContain("=== 'skill'")
    expect(skillFx.s!['.validate']).toContain('>= 1')
    expect(skillFx['.validate']).toContain("'s'")
  })
})
