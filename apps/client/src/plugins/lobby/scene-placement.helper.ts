import type { StoredDoc } from '@/kernel/sdk.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { World } from '@/engine/world.ts'
import type { TileRect } from '@/engine/types.ts'

const objectTiles = (rect: TileRect) =>
  Array.from({ length: rect.w * rect.h }, (_, index) => ({
    x: rect.x + (index % rect.w),
    y: rect.y + Math.floor(index / rect.w),
  }))

const hasObjectSpace = (world: World, rect: TileRect): boolean =>
  objectTiles(rect).every(
    ({ x, y }) => world.isWalkable(x, y) && !world.objectAt(x, y) && !world.portalAt(x, y),
  )

const validateObjectPlacement = (world: World, rect: TileRect): void => {
  const overlapsSpawn = objectTiles(rect).some(({ x, y }) =>
    world.spawnPoints.some((point) => point.x === x && point.y === y),
  )
  if (!hasObjectSpace(world, rect) || overlapsSpawn)
    throw new Error('Choose empty floor space away from entrances and spawn points.')
}

const validateObjectLimit = (
  objects: readonly StoredDoc<SceneObjectDoc>[],
  targetId: string,
): void => {
  if (objects.length >= 64 && !objects.some(({ data }) => data.targetId === targetId))
    throw new Error('This office supports up to 64 custom objects. Remove an object first.')
}

export { hasObjectSpace, validateObjectPlacement, validateObjectLimit }
