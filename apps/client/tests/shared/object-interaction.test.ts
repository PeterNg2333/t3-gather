import { describe, expect, test } from 'vitest'
import {
  ObjectPresetBindingSchema,
  validateBindingGeometry,
  validateInteractionSession,
  validateObjectPreset,
  type ObjectPreset,
} from '@/shared/lobby/object-interaction.dto.ts'
import { collisionBlocksTile } from '@/shared/lobby/object-presets.catalog.ts'

const registeredInterfaces = new Set(['computer'])
const computer: ObjectPreset = {
  schemaVersion: 1,
  presetId: 'computer',
  versionId: 'v1',
  footprint: { w: 1, h: 1 },
  hitArea: { x: 0, y: 0, w: 1, h: 1 },
  collisionArea: { x: 0, y: 0, w: 1, h: 1 },
  anchors: [
    {
      anchorId: 'chair',
      approachTile: { x: 0, y: 1 },
      posePoint: { x: 0.5, y: 0.8 },
      facing: 'up',
    },
  ],
  phases: [
    { kind: 'reach', phaseId: 'approach', actionId: 'walk' },
    { kind: 'timed', phaseId: 'sit', actionId: 'sit', durationMs: 300 },
    { kind: 'held', phaseId: 'typing', actionId: 'typing', interfaceId: 'computer' },
    { kind: 'exit', phaseId: 'exit' },
  ],
}

describe('registered object interaction contract', () => {
  test('accepts a computer with reachable, timed, and held phases', () => {
    expect(validateObjectPreset(computer, registeredInterfaces)).toEqual([])
    expect(
      ObjectPresetBindingSchema.safeParse({
        skinId: 'default',
        objectId: 'desk-01',
        presetId: 'computer',
        versionId: 'v1',
        expectedTemplate: 'computer',
        footprint: { w: 1, h: 1 },
      }).success,
    ).toBe(true)
  })

  test('rejects unregistered interfaces and script-bearing phases', () => {
    const unknownInterface = structuredClone(computer)
    const held = unknownInterface.phases[2]
    if (held?.kind !== 'held') throw new Error('missing held phase')
    held.interfaceId = 'external-url'
    expect(validateObjectPreset(unknownInterface, registeredInterfaces)).toContain(
      'objectPreset.phases.2.interfaceId: unregistered interface',
    )
    const untrusted = {
      ...computer,
      phases: computer.phases.map((phase, index) =>
        index === 2 ? { ...phase, url: 'https://example.test' } : phase,
      ),
    }
    expect(
      validateObjectPreset(untrusted, registeredInterfaces).some((problem) =>
        problem.includes('url'),
      ),
    ).toBe(true)
  })

  test('rejects duplicate anchors, outside geometry, and missing cleanup phase', () => {
    const invalid = structuredClone(computer)
    invalid.anchors.push({ ...invalid.anchors[0] })
    invalid.anchors[0].posePoint.x = 1.5
    invalid.hitArea.w = 1.5
    invalid.phases.pop()
    expect(validateObjectPreset(invalid, registeredInterfaces)).toEqual(
      expect.arrayContaining([
        'objectPreset.anchors: duplicate anchorId',
        'objectPreset.anchors.0.posePoint: outside footprint',
        'objectPreset.hitArea: outside footprint',
        'objectPreset.phases: last phase must be exit',
      ]),
    )
  })

  test('requires a session lease to outlive its confirmed phase start', () => {
    const session = {
      sessionId: 's1',
      actorUid: 'alice',
      objectId: 'desk-01',
      anchorId: 'chair',
      presetId: 'computer',
      versionId: 'v1',
      phaseId: 'typing',
      phaseRevision: 2,
      phaseStartedAt: 1000,
      leaseExpiresAt: 5000,
    }
    expect(validateInteractionSession(session)).toEqual([])
    expect(validateInteractionSession({ ...session, leaseExpiresAt: 1000 })).toEqual([
      'interactionSession.leaseExpiresAt: must follow phaseStartedAt',
    ])
  })

  test('keeps optional object geometry bounded and old bindings valid', () => {
    const oldBinding = {
      skinId: 'default',
      objectId: 'chair-1',
      presetId: 'seat',
      versionId: 'v1',
      expectedTemplate: 'seat',
      footprint: { w: 1, h: 1 },
    }
    expect(ObjectPresetBindingSchema.safeParse(oldBinding).success).toBe(true)
    const geometry = {
      hitArea: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
      collisionArea: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 },
      approachTile: { x: 0, y: 1 },
      posePoint: { x: 0.5, y: 0.8 },
      facing: 'up' as const,
    }
    expect(ObjectPresetBindingSchema.safeParse({ ...oldBinding, geometry }).success).toBe(true)
    expect(validateBindingGeometry(geometry)).toEqual([])
    expect(collisionBlocksTile(geometry.collisionArea)).toBe(true)
    expect(collisionBlocksTile({ x: 0, y: 0, w: 0, h: 0 })).toBe(false)
    expect(
      validateBindingGeometry({ ...geometry, hitArea: { x: 0.5, y: 0, w: 0.6, h: 1 } }),
    ).toContain('hitArea must stay inside the object tile.')
    expect(
      ObjectPresetBindingSchema.safeParse({
        ...oldBinding,
        geometry: { ...geometry, approachTile: { x: 2, y: 0 } },
      }).success,
    ).toBe(false)
  })
})
