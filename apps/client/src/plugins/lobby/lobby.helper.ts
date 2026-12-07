import type { Facing, GridPosition } from '@/kernel/sdk.ts'
import type { WorldMap } from '@/engine/types.ts'
import type { LobbySnapshot } from './types.ts'

const facingAngle = (facing: Facing): number => ({ right: 0, down: 90, left: 180, up: 270 })[facing]

const aimedAngle = (from: GridPosition, to: GridPosition): number =>
  (Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI) + 360) % 360

const spawnFor = (uid: string, world: WorldMap): GridPosition => {
  const points = world.spawnPoints ?? [world.spawn]
  const offset = Array.from(uid).reduce((sum, char) => sum + char.charCodeAt(0), 0) % points.length
  return points[offset] ?? world.spawn
}

const nearbyPortal = (world: WorldMap, tile: GridPosition) =>
  world.portals.find((portal) =>
    portal.tiles.some((point) => Math.abs(point.x - tile.x) + Math.abs(point.y - tile.y) <= 1),
  ) ?? null

const describeLobby = (state: LobbySnapshot): string => {
  if (state.frozen) return 'Frozen for a moment!'
  if (state.interaction) return state.interaction
  if (state.portal) return 'Press E to enter Farm'
  if (!state.motion) return 'Loading office…'
  return `Office · ${state.entities.length} here · ${Math.round(state.motion.px)}, ${Math.round(state.motion.py)}`
}

const initialSnapshot = (): LobbySnapshot => ({
  motion: null,
  projectile: null,
  routeTarget: null,
  interaction: null,
  layoutRevision: 0,
  portal: null,
  frozen: false,
  lastHit: null,
  hitCount: 0,
  entities: [],
  locateUid: null,
})

export { initialSnapshot, aimedAngle, describeLobby, facingAngle, nearbyPortal, spawnFor }
