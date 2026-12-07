import type { StoredDoc } from '@/kernel/sdk.ts'
import { SceneObjectDocSchema, type SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { LobbyInteraction, LobbyLayout, LobbyObject } from '@/shared/lobby/layout.dto.ts'
import { World } from '@/engine/world.ts'
import { hasObjectSpace } from './scene-placement.helper.ts'

const objectId = (object: LobbyObject, index: number): string =>
  object.id ?? `${object.asset}-${index}`

const applySceneObjects = (
  base: LobbyLayout,
  documents: readonly StoredDoc<SceneObjectDoc>[],
): LobbyLayout => {
  const objects = (base.objects ?? []).map((object, index) => ({
    ...object,
    id: objectId(object, index),
  }))
  const layout = { ...base, objects }
  const applyDocument = ({ id, data }: StoredDoc<SceneObjectDoc>): void => {
    if (!data.enabled || !SceneObjectDocSchema.safeParse(data).success) return
    if (data.assetId && !data.imageUrl) return
    if (data.targetId) {
      const index = objects.findIndex((object) => object.id === data.targetId)
      if (index >= 0) objects[index] = { ...objects[index], imageUrl: data.imageUrl }
      return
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
      interaction: (
        {
          computer: { kind: 'seat', label: data.name, action: 'working', facing: 'up' },
          seat: { kind: 'seat', label: data.name, action: 'seated', facing: 'down' },
          plant: {
            kind: 'reaction',
            label: data.name,
            text: `Watering ${data.name}`,
            action: 'watering',
            durationMs: 2500,
          },
          decoration: {
            kind: 'reaction',
            label: data.name,
            text: data.name,
            action: 'waving',
            durationMs: 2500,
          },
        } satisfies Record<SceneObjectDoc['template'], LobbyInteraction>
      )[data.template],
    }
    try {
      const world = new World(layout)
      if (!hasObjectSpace(world, data)) return
      new World({ ...base, objects: [...objects, candidate] })
      objects.push(candidate)
    } catch {
      return
    }
  }
  ;[...documents].sort((a, b) => a.id.localeCompare(b.id)).forEach(applyDocument)
  return layout
}

export { applySceneObjects, objectId }
