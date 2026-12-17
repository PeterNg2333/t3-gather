import { useMemo, type CSSProperties } from 'react'
import { resolveAvatarArt } from '@/shared/lobby/avatar-art.helper.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type { Facing } from '@/shared/types.ts'

const DEFAULT_SHEET_COLUMNS = 3

interface AvatarSpriteProps {
  presetId: string
  themes: readonly (LobbyTheme | undefined)[]
  facing?: Facing
  className?: string
  fallbackLabel?: string
}

const frameMetrics = (columns: number, index: number) => ({
  width: `${columns * 100}%`,
  left: `${-(index % columns) * 100}%`,
  top: `${-Math.floor(index / columns) * 100}%`,
})

const AvatarSprite = ({
  presetId,
  themes,
  facing = 'down',
  className = 'h-12 w-8',
  fallbackLabel = '?',
}: AvatarSpriteProps) => {
  const art = useMemo(
    () => resolveAvatarArt({ presetId }, facing, themes),
    [presetId, facing, themes],
  )

  if (!art) {
    return (
      <span
        aria-hidden
        className={`grid place-items-center rounded-md bg-white/10 text-xs font-semibold opacity-70 ${className}`}
      >
        {fallbackLabel.slice(0, 1).toUpperCase()}
      </span>
    )
  }

  if (!art.frame) {
    return (
      <span aria-hidden className={`relative block overflow-hidden ${className}`}>
        <img
          src={art.url}
          alt=""
          draggable={false}
          className={`size-full object-contain ${art.pixel ? '[image-rendering:pixelated]' : ''}`}
          style={art.flipX ? { transform: 'scaleX(-1)' } : undefined}
        />
      </span>
    )
  }

  const { frame } = art
  const initialStyle: CSSProperties = {
    ...frameMetrics(DEFAULT_SHEET_COLUMNS, frame.index),
    transform: art.flipX ? 'scaleX(-1)' : undefined,
  }

  return (
    <span
      aria-hidden
      className={`relative block overflow-hidden ${className}`}
      style={{ aspectRatio: `${frame.width} / ${frame.height}` }}
    >
      <img
        src={art.url}
        alt=""
        draggable={false}
        className={`absolute max-w-none ${art.pixel ? '[image-rendering:pixelated]' : ''}`}
        style={initialStyle}
        onLoad={({ currentTarget: image }) => {
          const columns = Math.max(1, Math.round(image.naturalWidth / frame.width))
          const metrics = frameMetrics(columns, frame.index)
          image.style.width = metrics.width
          image.style.left = metrics.left
          image.style.top = metrics.top
        }}
      />
    </span>
  )
}

export { AvatarSprite }
export type { AvatarSpriteProps }
