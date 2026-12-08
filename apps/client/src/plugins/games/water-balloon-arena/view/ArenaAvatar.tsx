import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import type { AvatarArt } from '@/kernel/sdk.ts'

const sizes = new Map<string, { width: number; height: number }>()

/* @bypass maintainable/single-use-helper -- React hook that caches image sizes outside the render. */
const useImageSize = (url: string) => {
  const [loaded, setLoaded] = useState<{ url: string; width: number; height: number } | null>(null)
  useEffect(() => {
    if (sizes.has(url)) return
    let live = true
    const image = new Image()
    image.onload = () => {
      const size = { width: image.naturalWidth, height: image.naturalHeight }
      sizes.set(url, size)
      if (live) setLoaded({ url, ...size })
    }
    image.src = url
    return () => {
      live = false
    }
  }, [url])
  return sizes.get(url) ?? (loaded?.url === url ? loaded : null)
}

/* @bypass maintainable/single-use-helper -- Pure sprite-sheet geometry, kept apart from the component. */
const spriteStyle = (art: AvatarArt, size: { width: number; height: number } | null) => {
  const image = `url("${art.url.replaceAll('"', '%22')}")`
  if (!art.frame) {
    return {
      style: { backgroundImage: image, backgroundSize: 'contain', aspectRatio: '1' },
      mask: { maskImage: image, maskSize: 'contain' },
    }
  }
  if (!size) return null
  const { width, height, index } = art.frame
  const columns = Math.max(1, Math.floor(size.width / width))
  const rows = Math.max(1, Math.floor(size.height / height))
  const column = index % columns
  const row = Math.floor(index / columns)
  const backgroundSize = `${columns * 100}% ${rows * 100}%`
  const backgroundPosition = `${columns > 1 ? (column / (columns - 1)) * 100 : 0}% ${rows > 1 ? (row / (rows - 1)) * 100 : 0}%`
  return {
    style: {
      backgroundImage: image,
      backgroundSize,
      backgroundPosition,
      aspectRatio: `${width} / ${height}`,
    },
    mask: { maskImage: image, maskSize: backgroundSize, maskPosition: backgroundPosition },
  }
}

const ArenaAvatar = ({ art, fallback }: { art: AvatarArt; fallback: ReactNode }) => {
  const size = useImageSize(art.url)
  const sprite = spriteStyle(art, size)
  if (!sprite) return fallback
  return (
    <span
      className="water-arena-avatar"
      data-pixel={art.pixel}
      data-flip={art.flipX}
      style={sprite.style as CSSProperties}
    >
      {art.tint && (
        <span
          className="water-arena-avatar-tint"
          style={{ ...sprite.mask, backgroundColor: art.tint } as CSSProperties}
        />
      )}
    </span>
  )
}

export { ArenaAvatar }
