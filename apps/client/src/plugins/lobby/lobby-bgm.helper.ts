import type { GridPosition } from '@/kernel/sdk.ts'
import { browserStorage } from '@/plugins/lobby/cache/browser-storage.helper.ts'
import { LOBBY_BGM_CONFIG } from './lobby-bgm.catalog.ts'

interface LobbyBgmRangeConfig {
  readonly hallCenter: { readonly x: number; readonly y: number }
  readonly innerRadius: number
  readonly outerRadius: number
  readonly maxVolume: number
}

const calculateLobbyBgmVolume = (
  tile: GridPosition | null | undefined,
  config: LobbyBgmRangeConfig = LOBBY_BGM_CONFIG,
): number => {
  if (!tile) return 0
  const dx = tile.x - config.hallCenter.x
  const dy = tile.y - config.hallCenter.y
  const distance = Math.hypot(dx, dy)
  if (distance <= config.innerRadius) return config.maxVolume
  if (distance >= config.outerRadius) return 0
  const span = Math.max(0.001, config.outerRadius - config.innerRadius)
  const ratio = 1 - (distance - config.innerRadius) / span
  return Math.round(config.maxVolume * ratio * ratio)
}

const buildLobbyBgmEmbedUrl = (videoId: string, pageOrigin: string): string => {
  const params = new URLSearchParams({
    autoplay: '1',
    enablejsapi: '1',
    loop: '1',
    playlist: videoId,
    rel: '0',
    playsinline: '1',
  })
  if (pageOrigin.startsWith('http://') || pageOrigin.startsWith('https://')) {
    params.set('origin', pageOrigin)
  }
  return `${LOBBY_BGM_CONFIG.youtubeOrigin}/embed/${videoId}?${params.toString()}`
}

const postLobbyBgmCommand = (
  iframe: HTMLIFrameElement | null,
  func: 'playVideo' | 'pauseVideo' | 'setVolume',
  args: readonly (number | string)[] = [],
): void => {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: 'command', func, args }),
    LOBBY_BGM_CONFIG.youtubeOrigin,
  )
}

const registerLobbyBgmListener = (iframe: HTMLIFrameElement | null): void => {
  iframe?.contentWindow?.postMessage(
    JSON.stringify({ event: 'listening' }),
    LOBBY_BGM_CONFIG.youtubeOrigin,
  )
}

const readLobbyBgmMuted = (): boolean =>
  browserStorage.getItem(LOBBY_BGM_CONFIG.storageKey) === 'true'

const writeLobbyBgmMuted = (muted: boolean): void => {
  browserStorage.setItem(LOBBY_BGM_CONFIG.storageKey, String(muted))
}

export {
  buildLobbyBgmEmbedUrl,
  calculateLobbyBgmVolume,
  postLobbyBgmCommand,
  readLobbyBgmMuted,
  registerLobbyBgmListener,
  writeLobbyBgmMuted,
}
export type { LobbyBgmRangeConfig }
