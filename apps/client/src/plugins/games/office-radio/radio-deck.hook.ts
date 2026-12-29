import { useEffect, useState, type RefObject } from 'react'
import { isYouTubeEndedMessage, postYouTubeCommand } from './radio-audio.helper.ts'

const formatClock = (): string => {
  const now = new Date()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

const useRadioClock = (): string => {
  const [clock, setClock] = useState(formatClock)
  useEffect(() => {
    const timer = setInterval(() => setClock(formatClock()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return clock
}

const useYouTubeDeckSync = (
  iframeRef: RefObject<HTMLIFrameElement | null>,
  videoId: string,
  paused: boolean,
  volume: number,
  onEnded: () => void,
): void => {
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (isYouTubeEndedMessage(event)) onEnded()
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onEnded])

  useEffect(() => {
    postYouTubeCommand(iframeRef.current, paused ? 'pauseVideo' : 'playVideo')
  }, [iframeRef, paused, videoId])

  useEffect(() => {
    postYouTubeCommand(iframeRef.current, 'setVolume', [volume])
  }, [iframeRef, volume, videoId])
}

export { useRadioClock, useYouTubeDeckSync }
