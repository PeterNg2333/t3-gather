import type { LobbyEntity } from '@/engine/types.ts'
import { entityPlacement, LOBBY_LAYOUT } from './lobby-layout.helper.ts'
import { actionName, avatarPose } from '@/shared/assets/action-pattern.helper.ts'
import type { AppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'

const chairAction = (
  event?: string,
  manifest?: Pick<AppearanceManifest, 'clips' | 'eventAliases'>,
): string => {
  if (event !== 'working' && event !== 'seated') return event ?? 'idle'
  const alias = manifest?.eventAliases?.[event]
  if (manifest?.clips[event] || (alias && alias !== 'farm')) return event
  return manifest?.clips.sit ? 'sit' : 'idle'
}

const lobbyPlacement = (
  { action, motion }: Pick<LobbyEntity, 'action' | 'motion'>,
  tileSize: number,
) => {
  const position = entityPlacement({ x: motion.px, y: motion.py }, tileSize)
  const chair = action === 'working' && !motion.moving
  const behindChair = chair && motion.facing === 'up'
  const seatLift = behindChair ? tileSize * 0.96 : chair ? tileSize * 0.43 : 0
  const depth = position.depth - (behindChair ? LOBBY_LAYOUT.depth.entityBias * 2 : 0)
  return { ...position, depth, seatLift }
}

const lobbyPose = ({ action, motion }: LobbyEntity, sheet: boolean, time: number) =>
  sheet
    ? { x: 0, y: 0, scaleY: 1, angle: 0 }
    : avatarPose(actionName(chairAction(action), motion.moving && !motion.mount), time)

const fabricTint = (color: number): number => {
  const channel = (shift: number) => 255 - Math.round((255 - ((color >> shift) & 255)) * 0.48)
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

export { chairAction, fabricTint, lobbyPlacement, lobbyPose }
