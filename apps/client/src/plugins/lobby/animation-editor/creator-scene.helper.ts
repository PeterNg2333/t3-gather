import type { WorldMap } from '@/engine/types.ts'

interface CreatorScenePlacement {
  actor: { x: number; y: number }
  camera: { x: number; y: number }
  targetAsset: string | null
}

const creatorScenePlacement = (world: WorldMap, behindObject: boolean): CreatorScenePlacement => {
  const target =
    world.objects.find((object) => object.asset === 'desk-pc' && object.solid) ??
    world.objects.find((object) => object.solid && object.layer !== 'floor')
  if (!target) {
    return {
      actor: world.spawn,
      camera: { x: (world.spawn.x + 0.5) * 32, y: (world.spawn.y + 0.5) * 32 },
      targetAsset: null,
    }
  }
  const centerX = target.x + target.w / 2
  const footY = target.y + target.h + (behindObject ? -0.3 : 0.25)
  const actorX = behindObject ? target.x + target.w - 0.25 : centerX - 0.5
  return {
    actor: {
      x: Math.max(0, Math.min(world.width - 1, actorX)),
      y: Math.max(0, Math.min(world.height - 1, footY - 1)),
    },
    camera: { x: centerX * 32, y: (target.y + target.h - 0.4) * 32 },
    targetAsset: target.asset,
  }
}

export { creatorScenePlacement, type CreatorScenePlacement }
