import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { LOBBY_BGM_CONFIG } from './lobby-bgm.catalog.ts'
import {
  buildLobbyBgmEmbedUrl,
  calculateLobbyBgmVolume,
  postLobbyBgmCommand,
  readLobbyBgmMuted,
  registerLobbyBgmListener,
  writeLobbyBgmMuted,
} from './lobby-bgm.helper.ts'

const useDocumentHidden = (): boolean => {
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden)
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  return hidden
}

const useFirstGestureUnlock = (enabled: boolean): [boolean, () => void] => {
  const [unlocked, setUnlocked] = useState(false)
  useEffect(() => {
    if (!enabled || unlocked) return
    const unlock = () => setUnlocked(true)
    window.addEventListener('pointerdown', unlock, { once: true })
    window.addEventListener('keydown', unlock, { once: true })
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [enabled, unlocked])
  return [unlocked, () => setUnlocked(true)]
}

const useLobbyBgm = (
  ctx: KernelContext,
  lobby: LobbyService,
  iframeRef: RefObject<HTMLIFrameElement | null>,
) => {
  const skinId = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().skinId)
  const inGame = useSyncExternalStore(ctx.host.subscribe, () =>
    Boolean(ctx.host.getState().activeGame),
  )
  const rawProximityVolume = useSyncExternalStore(lobby.subscribe, () => {
    const motion = lobby.get().motion
    return motion ? calculateLobbyBgmVolume({ x: motion.px, y: motion.py }) : 0
  })
  const hidden = useDocumentHidden()
  const active = skinId === LOBBY_BGM_CONFIG.skinId && !inGame
  const [muted, setMuted] = useState<boolean>(readLobbyBgmMuted)
  const [unlocked, unlock] = useFirstGestureUnlock(active)
  const loadedRef = useRef(false)

  const proximityVolume = active && !hidden ? rawProximityVolume : 0
  const shouldPlay = active && !hidden && unlocked && !muted && proximityVolume > 0
  const effectiveVolume = shouldPlay ? proximityVolume : 0

  useEffect(() => {
    if (!loadedRef.current) return
    const iframe = iframeRef.current
    if (!iframe) return
    if (shouldPlay) {
      postLobbyBgmCommand(iframe, 'setVolume', [effectiveVolume])
      postLobbyBgmCommand(iframe, 'playVideo')
    } else {
      postLobbyBgmCommand(iframe, 'pauseVideo')
    }
  }, [iframeRef, shouldPlay, effectiveVolume])

  const pageOrigin = typeof window === 'undefined' ? '' : window.location.origin
  const embedUrl =
    unlocked && !muted ? buildLobbyBgmEmbedUrl(LOBBY_BGM_CONFIG.videoId, pageOrigin) : ''
  const levelPercent = Math.round((proximityVolume / LOBBY_BGM_CONFIG.maxVolume) * 100)

  const onIframeLoad = () => {
    loadedRef.current = true
    registerLobbyBgmListener(iframeRef.current)
    postLobbyBgmCommand(iframeRef.current, 'setVolume', [effectiveVolume])
    if (shouldPlay) postLobbyBgmCommand(iframeRef.current, 'playVideo')
    else postLobbyBgmCommand(iframeRef.current, 'pauseVideo')
  }

  const toggleMute = () => {
    unlock()
    setMuted((prev) => {
      const next = !prev
      writeLobbyBgmMuted(next)
      return next
    })
  }

  return {
    active,
    embedUrl,
    levelPercent,
    muted,
    nearHall: proximityVolume > 0,
    onIframeLoad,
    toggleMute,
    unlocked,
  }
}

export { useLobbyBgm }
