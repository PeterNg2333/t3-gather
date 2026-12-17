import type { Facing, GridPosition, KernelContext, PositionSample } from '@/kernel/sdk.ts'
import type { LobbyEntity, MotionState, WorldMap } from '@/engine/types.ts'
import type { World } from '@/engine/world.ts'
import { LobbyLayoutSchema, type LobbyLayout } from '@/shared/lobby/layout.dto.ts'
import type { FloorContactReaction, LobbyEnvironment } from '@/shared/lobby/theme.dto.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { officeMap } from './office.map.ts'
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

const OPEN_PORTAL_LABELS: Readonly<Record<string, string>> = {
  'scene-artwork': 'Art workshop',
}

const ENTER_PORTAL_LABELS: Readonly<Record<string, string>> = {
  'personal-base': 'My base',
  'qq-farm': 'Farm',
  'tomato-kingdom': 'Tomato Kingdom',
}

const describeLobby = (state: LobbySnapshot): string => {
  if (state.arena.active && state.arena.hp === 0) {
    const frame = state.entities.find((entity) => entity.isSelf)?.arenaFrame
    const seconds = frame?.phase === 'down' ? frame.seconds : ARENA.respawnMs / 1000
    return seconds ? `Knocked out · Respawn in ${seconds}s` : 'Knocked out · Respawning…'
  }
  if (state.frozen) return 'Frozen for a moment!'
  if (state.interaction) return state.interaction
  if (state.portal) {
    const openLabel = OPEN_PORTAL_LABELS[state.portal]
    if (openLabel) return `Press E to open ${openLabel}`
    const enterLabel = state.portalLabel ?? ENTER_PORTAL_LABELS[state.portal] ?? state.portal
    return `Press E to enter ${enterLabel}`
  }
  if (state.arena.active)
    return `Arena · ${state.arena.hp}/${state.arena.maxHp} HP · 1/2/3 to aim · Space to shoot`
  if (!state.motion) return 'Loading office…'
  return `Office · ${state.entities.length} here · ${Math.round(state.motion.px)}, ${Math.round(state.motion.py)}`
}

const initialSnapshot = (): LobbySnapshot => ({
  motion: null,
  projectile: null,
  routeTarget: null,
  interaction: null,
  interfaceId: null,
  layoutRevision: 0,
  bindingsRevision: 0,
  portal: null,
  portalLabel: null,
  frozen: false,
  wet: false,
  lastHit: null,
  hitCount: 0,
  entities: [],
  locateUid: null,
  effects: [],
  arena: { active: false, hp: ARENA.defaultHp, maxHp: ARENA.defaultHp, respawnAt: 0 },
})

const positionSampleFor = (
  motion: MotionState,
  arena: LobbySnapshot['arena'],
  action: LobbyEntity['action'],
  now: number,
): PositionSample => ({
  x: motion.px,
  y: motion.py,
  f: motion.facing,
  m: motion.moving,
  t: now,
  ...(motion.mount ? { mount: motion.mount } : {}),
  ...(!motion.moving && action ? { action } : {}),
  ...(arena.active ? { arena: { hp: arena.hp, maxHp: arena.maxHp } } : {}),
})

const NEARSHORE_ICE_LAYOUT = officeMap({ frozenWater: true })

const floorSpeedMultiplier = (
  world: World,
  motion: MotionState,
  env?: LobbyEnvironment,
): number => {
  const effects = env?.floorEffects
  if (!effects) return 1
  const floor = world.floorAt(Math.round(motion.px), Math.round(motion.py))
  if (!floor) return 1
  return effects[floor]?.speedMultiplier ?? 1
}

const floorContactReaction = (
  world: World,
  motion: MotionState,
  env?: LobbyEnvironment,
): FloorContactReaction => {
  const floor = world.floorAt(Math.round(motion.px), Math.round(motion.py))
  if (!floor) return 'none'
  const configured = env?.floorEffects?.[floor]?.contactReaction
  if (configured) return configured
  return floor === LOBBY_CONFIG.riverFloorKey ? 'wet' : 'none'
}

const selectBaseLayout = (
  state: ReturnType<KernelContext['host']['getState']>,
  fallback: LobbyLayout,
): LobbyLayout => {
  const declared = state.skins[state.skinId]?.lobby.layout ?? state.skins.default?.lobby.layout
  return declared && LobbyLayoutSchema.safeParse(declared).success ? declared : fallback
}

export {
  NEARSHORE_ICE_LAYOUT,
  aimedAngle,
  describeLobby,
  facingAngle,
  floorContactReaction,
  floorSpeedMultiplier,
  initialSnapshot,
  nearbyPortal,
  positionSampleFor,
  selectBaseLayout,
  spawnFor,
}
