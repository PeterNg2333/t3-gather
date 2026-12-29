import { useRef } from 'react'
import { useYouTubeDeckSync } from './radio-deck.hook.ts'
import { postYouTubeCommand, registerYouTubeListener } from './radio-audio.helper.ts'
import { buildYouTubeEmbedUrl } from './radio-url.helper.ts'

interface RadioYouTubeDeckProps {
  videoId: string
  title: string
  paused: boolean
  volume: number
  compact?: boolean
  onEnded: () => void
}

const RadioYouTubeDeck = ({
  videoId,
  title,
  paused,
  volume,
  compact = false,
  onEnded,
}: RadioYouTubeDeckProps) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const pageOrigin = typeof window === 'undefined' ? '' : window.location.origin
  const embedUrl = buildYouTubeEmbedUrl(videoId, pageOrigin)

  useYouTubeDeckSync(iframeRef, videoId, paused, volume, onEnded)

  if (!embedUrl) return null

  return (
    <div className={compact ? 'radio-yt-deck is-compact' : 'radio-yt-deck'}>
      <iframe
        ref={iframeRef}
        src={embedUrl}
        title={title}
        className="radio-yt-frame"
        allow="autoplay; encrypted-media"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => {
          registerYouTubeListener(iframeRef.current)
          postYouTubeCommand(iframeRef.current, 'setVolume', [volume])
          if (paused) postYouTubeCommand(iframeRef.current, 'pauseVideo')
        }}
      />
    </div>
  )
}

export { RadioYouTubeDeck }
