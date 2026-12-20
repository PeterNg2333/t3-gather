import { useState } from 'react'

interface GameTileArtProps {
  thumbnail?: string
  icon: string
  compact?: boolean
}

const IMAGE_COMPACT = 'h-9 w-full rounded-lg object-cover sm:h-24'
const IMAGE_CARD = 'h-24 w-full rounded-lg object-cover sm:h-28'
const FALLBACK_COMPACT =
  'grid h-9 w-full place-items-center rounded-lg bg-white/[0.06] text-lg leading-none sm:h-24 sm:text-3xl'
const FALLBACK_CARD =
  'grid h-24 w-full place-items-center rounded-lg bg-white/[0.06] text-3xl leading-none sm:h-28 sm:text-4xl'

const GameTileArt = ({ thumbnail, icon, compact = true }: GameTileArtProps) => {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const showImage = Boolean(thumbnail) && failedUrl !== thumbnail
  if (showImage && thumbnail) {
    return (
      <img
        src={thumbnail}
        alt=""
        aria-hidden
        loading="lazy"
        className={compact ? IMAGE_COMPACT : IMAGE_CARD}
        onError={() => setFailedUrl(thumbnail)}
      />
    )
  }
  return (
    <span className={compact ? FALLBACK_COMPACT : FALLBACK_CARD} aria-hidden>
      {icon}
    </span>
  )
}

export { GameTileArt }
