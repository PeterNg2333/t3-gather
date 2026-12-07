import { describe, expect, test } from 'vitest'
import { applySceneObjects } from '@/plugins/lobby/scene-objects.helper.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import { INTERACTIVE_LAYOUT } from './lobby.fixture.ts'

const art: SceneObjectDoc = {
  skinId: 'default',
  name: 'My tree',
  targetId: null,
  imageUrl: 'data:image/png;base64,aGVsbG8=',
  x: 3,
  y: 3,
  w: 1,
  h: 1,
  template: 'plant',
  enabled: true,
  updatedBy: 'alice',
  updatedAt: 1,
}

describe('shared scene artwork', () => {
  test('replacements retain the original geometry and declared interaction', () => {
    const layout = applySceneObjects(INTERACTIVE_LAYOUT, [
      { id: 'replacement', data: { ...art, targetId: 'seat' } },
    ])
    expect(layout.objects?.[0]).toEqual({
      ...INTERACTIVE_LAYOUT.objects![0],
      imageUrl: art.imageUrl,
    })
    expect(INTERACTIVE_LAYOUT.objects![0].imageUrl).toBeUndefined()
    expect(
      applySceneObjects(INTERACTIVE_LAYOUT, [
        { id: 'replacement', data: { ...art, targetId: 'seat', enabled: false } },
      ]).objects?.[0].imageUrl,
    ).toBeUndefined()
  })
  test('adds declared plant interactions and rejects overlaps, spawn blocking, and invalid artwork', () => {
    const added = applySceneObjects(INTERACTIVE_LAYOUT, [{ id: 'plant', data: art }])
    expect(added.objects?.at(-1)?.interaction).toMatchObject({
      kind: 'reaction',
      action: 'watering',
    })
    for (const data of [
      { ...art, x: 5, y: 2 },
      { ...art, x: 1, y: 1 },
      { ...art, imageUrl: 'javascript:alert(1)' },
      { ...art, x: 255 },
    ])
      expect(applySceneObjects(INTERACTIVE_LAYOUT, [{ id: 'bad', data }]).objects).toHaveLength(3)
  })
})
