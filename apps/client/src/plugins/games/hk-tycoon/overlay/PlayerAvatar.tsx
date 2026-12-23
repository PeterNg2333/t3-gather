import type { Teammate } from '@/kernel/sdk.ts'
import type { PlayerState } from '../model/game.dto.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import {
  resolveLiveAppearance,
  useAvatarCanvas,
  usePlayerPortraitArt,
} from './tycoon-overlay.hooks.ts'

interface PlayerAvatarProps {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly player: Pick<PlayerState, 'uid' | 'name' | 'isBot' | 'avatar' | 'color'>
  readonly size?: 'sm' | 'md' | 'lg'
}

const PlayerAvatar = ({ runtime, teammates, player, size = 'md' }: PlayerAvatarProps) => {
  const { avatar, appearanceRef } = resolveLiveAppearance(runtime, teammates, player)
  const art = usePlayerPortraitArt(runtime, avatar, appearanceRef)
  const canvasRef = useAvatarCanvas(art)
  const sizeClass = size === 'md' ? '' : size

  return (
    <span
      className={`hkt-avatar-frame ${sizeClass}`}
      style={{ borderColor: player.color }}
      title={player.name}
    >
      {art?.url ? (
        <canvas
          ref={canvasRef}
          width={64}
          height={64}
          className={`hkt-avatar-img ${art.pixel ? 'pixel' : ''}`}
        />
      ) : (
        <span className="hkt-avatar-initial">{player.name.slice(0, 1).toUpperCase()}</span>
      )}
    </span>
  )
}

export { PlayerAvatar }
