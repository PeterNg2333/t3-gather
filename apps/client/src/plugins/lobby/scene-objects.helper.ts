import type { StoredDoc } from '@/kernel/sdk.ts'
import { SceneObjectDocSchema, type SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { LobbyInteraction, LobbyLayout, LobbyObject } from '@/shared/lobby/layout.dto.ts'
import { World } from '@/engine/world.ts'

const objectId = (object: LobbyObject, index: number): string =>
  object.id ?? `${object.asset}-${index}`

const objectInteraction = (
  template: SceneObjectDoc['template'],
  name: string,
): LobbyInteraction => {
  if (template === 'computer') return { kind: 'seat', label: name, action: 'working', facing: 'up' }
  if (template === 'seat') return { kind: 'seat', label: name, action: 'seated', facing: 'down' }
  return {
    kind: 'reaction',
    label: name,
    text: template === 'plant' ? `Watering ${name}` : name,
    action: template === 'plant' ? 'watering' : 'waving',
    durationMs: 2500,
  }
}

const applySceneObjects = (
  base: LobbyLayout,
  documents: readonly StoredDoc<SceneObjectDoc>[],
): LobbyLayout => {
  const objects = (base.objects ?? []).map((object, index) => ({
    ...object,
    id: objectId(object, index),
  }))
  const layout = { ...base, objects }
  for (const { id, data } of [...documents].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!data.enabled || !SceneObjectDocSchema.safeParse(data).success) continue
    if (data.targetId) {
      const index = objects.findIndex((object) => object.id === data.targetId)
      if (index >= 0) objects[index] = { ...objects[index], imageUrl: data.imageUrl }
      continue
    }
    const candidate = {
      id: `custom-${id}`,
      asset: data.template,
      imageUrl: data.imageUrl,
      x: data.x,
      y: data.y,
      w: data.w,
      h: data.h,
      solid: data.template !== 'decoration',
      interaction: objectInteraction(data.template, data.name),
    }
    try {
      const world = new World(layout)
      const tiles = Array.from({ length: data.w * data.h }, (_, i) => ({
        x: data.x + (i % data.w),
        y: data.y + Math.floor(i / data.w),
      }))
      if (
        tiles.some(
          ({ x, y }) => !world.isWalkable(x, y) || world.portalAt(x, y) || world.objectAt(x, y),
        )
      )
        continue
      new World({ ...base, objects: [...objects, candidate] })
      objects.push(candidate)
    } catch {
      continue
    }
  }
  return layout
}

export { applySceneObjects, objectId }
