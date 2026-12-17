import type { LobbyEntity } from '@/engine/types.ts'
import { entityPlacement, LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { actionName, avatarPose } from '@/shared/assets/action-pattern.helper.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type { ArenaFrame } from '@/shared/lobby/arena/arena-life.helper.ts'
import { stripLegacyAvatarMedia } from '@/shared/lobby/avatar-presets.catalog.ts'
import type { AvatarSpec } from '@/shared/types.ts'

const effectiveAvatarSpec = (spec: AvatarSpec, ref: AppearanceRef | undefined): AvatarSpec => {
  if (!ref) return spec
  if (ref.source === 'default') return stripLegacyAvatarMedia(spec, spec.presetId)
  return { presetId: 'default' }
}

const chairAction = (
  event?: string,
  manifest?: Pick<AppearanceManifest, 'clips' | 'eventAliases'>,
): string => {
  if (event !== 'working' && event !== 'seated') return event ?? 'idle'
  const alias = manifest?.eventAliases?.[event]
  if (manifest?.clips[event] || (alias && alias !== 'farm')) return event
  return manifest?.clips.sit ? 'sit' : 'idle'
}

const seatLiftOf = (chair: boolean, behindChair: boolean, tileSize: number): number => {
  if (behindChair) return tileSize * 0.96
  return chair ? tileSize * 0.43 : 0
}

const lobbyPlacement = (
  { action, motion }: Pick<LobbyEntity, 'action' | 'motion'>,
  tileSize: number,
) => {
  const position = entityPlacement({ x: motion.px, y: motion.py }, tileSize)
  const chair = action === 'working' && !motion.moving
  const behindChair = chair && motion.facing === 'up'
  const seatLift = seatLiftOf(chair, behindChair, tileSize)
  const depth = position.depth - (behindChair ? LOBBY_LAYOUT.depth.entityBias * 2 : 0)
  return { ...position, depth, seatLift }
}

const knockoutPose = (frame: ArenaFrame, facing: LobbyEntity['motion']['facing'], tile: number) => {
  const falling = frame.phase === 'down'
  const duration = falling ? 310 : 360
  const t = frame.reduced ? 1 : Math.min(1, frame.elapsedMs / duration)
  const turn = falling ? t * t * (3 - 2 * t) : (1 - t) ** 3
  const side = facing === 'left' || facing === 'up' ? 1 : -1
  const angle = side * 86 * turn
  const tilt = Math.sin((angle * Math.PI) / 180)
  const lift = Math.sin(t * Math.PI) * (falling ? 0.12 : 0.26)
  return {
    x: -tile * 0.62 * tilt,
    y: -tile * (0.32 * Math.abs(tilt) + lift),
    scaleY: 1,
    angle,
  }
}

const lobbyPose = (
  { action, motion, arenaFrame }: LobbyEntity,
  sheet: boolean,
  time: number,
  tile: number,
) => {
  if (arenaFrame && !motion.moving) return knockoutPose(arenaFrame, motion.facing, tile)
  return sheet
    ? { x: 0, y: 0, scaleY: 1, angle: 0 }
    : avatarPose(actionName(chairAction(action), motion.moving && !motion.mount), time)
}

const fabricTint = (color: number): number => {
  const channel = (shift: number) => 255 - Math.round((255 - ((color >> shift) & 255)) * 0.48)
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

export { chairAction, effectiveAvatarSpec, fabricTint, lobbyPlacement, lobbyPose }
