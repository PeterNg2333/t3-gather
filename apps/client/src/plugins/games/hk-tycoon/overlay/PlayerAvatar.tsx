import type { AvatarArt } from '@/kernel/sdk.ts'
import { PIECE_ASSET_URLS } from '../assets.manifest.ts'
import type { PieceId } from '../model/game.dto.ts'
import { useAvatarCanvas } from './tycoon-overlay.hooks.ts'

interface PlayerAvatarProps {
  readonly art: AvatarArt | null
  readonly piece: PieceId
  readonly color: string
  readonly name: string
  readonly size?: 'md' | 'lg'
}

const PlayerAvatar = ({ art, piece, color, name, size = 'md' }: PlayerAvatarProps) => {
  const canvasRef = useAvatarCanvas(art)
  const pxSize = size === 'lg' ? 34 : 30
  const fallbackUrl = piece !== 'avatar' ? PIECE_ASSET_URLS[piece] : null

  const renderContent = () => {
    if (art?.url) {
      return (
        <canvas
          ref={canvasRef}
          width={pxSize}
          height={pxSize}
          className={`hkt-avatar-img ${art.pixel ? 'pixel' : ''}`}
        />
      )
    }
    if (fallbackUrl) {
      return <img src={fallbackUrl} alt={name} className="hkt-avatar-img" />
    }
    return <span>{name.slice(0, 1).toUpperCase()}</span>
  }

  return (
    <span
      className={`hkt-avatar-circle ${size === 'lg' ? 'lg' : ''}`}
      style={{ borderColor: color }}
      title={name}
    >
      {renderContent()}
    </span>
  )
}

export { PlayerAvatar }
