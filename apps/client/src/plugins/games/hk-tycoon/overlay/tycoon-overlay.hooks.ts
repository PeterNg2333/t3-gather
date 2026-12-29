import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { AvatarArt, Teammate } from '@/kernel/sdk.ts'
import type { AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import type { AvatarSpec } from '@/shared/types.ts'
import type { HkTycoonCommand, RoomSlotSummary } from '../channel.types.ts'
import { describeTransition, type ActivityEntry } from '../model/activity.helper.ts'
import { HK_TYCOON_DEFAULT_ROOM_ID, MAX_ACTIVITY_ENTRIES } from '../model/constants.ts'
import type { GameState, PlayerState } from '../model/game.dto.ts'
import { readHkLocale, writeHkLocale, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'

interface StateSnapshotPair {
  readonly prev: GameState | null
  readonly next: GameState
}

interface LivePlayerAppearance {
  readonly avatar: AvatarSpec
  readonly appearanceRef: AppearanceRef | undefined
}

const appearanceRefKey = (ref: AppearanceRef | undefined): string => {
  if (!ref) return 'none'
  if (ref.source === 'personal') {
    return `personal:${ref.ownerUid}:${ref.packageId}:${ref.versionId}`
  }
  if (ref.source === 'official') return `official:${ref.packageId}:${ref.versionId}`
  return 'default'
}

const resolveLiveAppearance = (
  runtime: Pick<HkTycoonRuntime, 'me'>,
  teammates: readonly Teammate[],
  player: Pick<PlayerState, 'uid' | 'isBot' | 'avatar'>,
): LivePlayerAppearance => {
  if (player.isBot) return { avatar: player.avatar, appearanceRef: undefined }
  const member = teammates.find((candidate) => candidate.uid === player.uid)
  if (player.uid === runtime.me.uid) {
    return {
      avatar: member?.avatar ?? runtime.me.avatar,
      appearanceRef: member?.appearanceRef ?? runtime.me.appearanceRef,
    }
  }
  return {
    avatar: member?.avatar ?? player.avatar,
    appearanceRef: member?.appearanceRef,
  }
}

const useLiveTeammates = (runtime: HkTycoonRuntime): readonly Teammate[] => {
  const subscribe = useCallback(
    (notify: () => void) => runtime.teammates.subscribe(() => notify()),
    [runtime],
  )
  return useSyncExternalStore(subscribe, () => runtime.teammates.get())
}

const usePlayerPortraitArt = (
  runtime: HkTycoonRuntime,
  avatar: AvatarSpec,
  appearanceRef: AppearanceRef | undefined,
): AvatarArt | null => {
  const refKey = appearanceRefKey(appearanceRef)
  const isPersonal = appearanceRef?.source === 'personal'
  const ownerUid = isPersonal ? appearanceRef.ownerUid : ''
  const packageId = isPersonal ? appearanceRef.packageId : ''
  const versionId = isPersonal ? appearanceRef.versionId : ''
  const [personalArt, setPersonalArt] = useState<{
    readonly key: string
    readonly art: AvatarArt
  } | null>(null)
  const personalReader = runtime.personalAppearance

  useEffect(() => {
    if (!isPersonal || !personalReader) return
    const personalRef: AppearanceRef = { source: 'personal', ownerUid, packageId, versionId }
    let disposed = false
    let objectUrl: string | null = null
    void (async () => {
      const manifest = await personalReader.manifest(personalRef)
      if (!manifest || disposed) return
      const blob = await personalReader.payload(personalRef, manifest.thumbnailId, 'gallery')
      if (!blob || disposed) return
      objectUrl = URL.createObjectURL(blob)
      setPersonalArt({
        key: refKey,
        art: {
          url: objectUrl,
          frame: null,
          flipX: false,
          pixel: manifest.style === 'pixel',
          tint: null,
        },
      })
    })().catch(() => undefined)
    return () => {
      disposed = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [personalReader, isPersonal, ownerUid, packageId, versionId, refKey])

  if (isPersonal && personalArt?.key === refKey) {
    return personalArt.art
  }
  return runtime.avatarArt(avatar, 'down', appearanceRef)
}

const useHkTycoonState = (runtime: HkTycoonRuntime) => {
  const [state, setState] = useState<GameState | null>(null)
  const [activeRoomId, setActiveRoomId] = useState<string>(HK_TYCOON_DEFAULT_ROOM_ID)
  const [roomSlots, setRoomSlots] = useState<readonly RoomSlotSummary[]>([])
  const [syncError, setSyncError] = useState<string | null>(null)
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null)
  const [locale, setLocale] = useState<HkTycoonLocale>(readHkLocale)
  const [transitions, setTransitions] = useState<readonly StateSnapshotPair[]>([])
  const prevRef = useRef<GameState | null>(null)

  useEffect(() => {
    const offState = runtime.channel.on('state:changed', (next) => {
      const prev = prevRef.current
      prevRef.current = next
      setState(next)
      if (!next || next.status === 'lobby') {
        setTransitions([])
        return
      }
      if (prev && prev.revision !== next.revision) {
        setTransitions((list) => [{ prev, next }, ...list].slice(0, MAX_ACTIVITY_ENTRIES))
      }
    })
    const offRooms = runtime.channel.on(
      'rooms:changed',
      ({ activeRoomId: roomId, slots, error }) => {
        setActiveRoomId(roomId)
        setRoomSlots(slots)
        setSyncError(error)
      },
    )
    const offTile = runtime.channel.on('tile:selected', ({ tileId }) => setSelectedTileId(tileId))
    runtime.channel.emit('state:request-sync', {})
    return () => {
      offState()
      offRooms()
      offTile()
    }
  }, [runtime])

  const activityLog = useMemo<readonly ActivityEntry[]>(() => {
    const entries: ActivityEntry[] = []
    for (const pair of transitions) {
      const batch = describeTransition(pair.prev, pair.next, locale)
      for (const item of batch) entries.push(item)
    }
    return entries.slice(0, MAX_ACTIVITY_ENTRIES)
  }, [transitions, locale])

  const dispatch = useCallback(
    (command: HkTycoonCommand) => {
      runtime.channel.emit('cmd:dispatch', command)
    },
    [runtime],
  )

  const selectTile = useCallback(
    (tileId: number | null) => {
      setSelectedTileId(tileId)
      runtime.channel.emit('tile:selected', { tileId })
    },
    [runtime],
  )

  const toggleLocale = useCallback(() => {
    setLocale((prev) => {
      const next: HkTycoonLocale = prev === 'en' ? 'tc' : 'en'
      writeHkLocale(next)
      runtime.channel.emit('locale:changed', { locale: next })
      return next
    })
  }, [runtime])

  return {
    state,
    activeRoomId,
    roomSlots,
    syncError,
    selectedTileId,
    locale,
    activityLog,
    dispatch,
    selectTile,
    toggleLocale,
  }
}

const useEscapeDismiss = (onEscape: () => void): void => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onEscape])
}

const drawFramedAvatar = (
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  art: AvatarArt,
): void => {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = !art.pixel
  ctx.save()
  if (art.flipX) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }
  if (art.frame) {
    const cols = Math.max(1, Math.floor((img.naturalWidth || art.frame.width) / art.frame.width))
    const col = art.frame.index % cols
    const row = Math.floor(art.frame.index / cols)
    const srcW = art.frame.width
    const srcH = art.frame.height > art.frame.width ? art.frame.width : art.frame.height
    ctx.drawImage(
      img,
      col * art.frame.width,
      row * art.frame.height,
      srcW,
      srcH,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  } else {
    const natW = Math.max(1, img.naturalWidth || canvas.width)
    const natH = Math.max(1, img.naturalHeight || canvas.height)
    const scale = Math.min(canvas.width / natW, canvas.height / natH)
    const drawW = natW * scale
    const drawH = natH * scale
    ctx.drawImage(img, (canvas.width - drawW) / 2, (canvas.height - drawH) / 2, drawW, drawH)
  }
  ctx.restore()
  if (art.tint) {
    ctx.globalCompositeOperation = 'source-atop'
    ctx.fillStyle = art.tint
    ctx.globalAlpha = 0.24
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }
}

const readAvatarDrawSpec = (art: AvatarArt | null) => ({
  url: art?.url ?? '',
  hasFrame: Boolean(art?.frame),
  frameW: art?.frame?.width ?? 0,
  frameH: art?.frame?.height ?? 0,
  frameIdx: art?.frame?.index ?? 0,
  flipX: Boolean(art?.flipX),
  pixel: Boolean(art?.pixel),
  tint: art?.tint ?? null,
})

const useAvatarCanvas = (art: AvatarArt | null) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const { url, hasFrame, frameW, frameH, frameIdx, flipX, pixel, tint } = readAvatarDrawSpec(art)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !url) return
    const snapshot: AvatarArt = {
      url,
      frame: hasFrame ? { width: frameW, height: frameH, index: frameIdx } : null,
      flipX,
      pixel,
      tint,
    }
    let active = true
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (active) drawFramedAvatar(canvas, img, snapshot)
    }
    img.onerror = () => {
      if (!active) return
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    }
    img.src = url
    return () => {
      active = false
    }
  }, [url, hasFrame, frameW, frameH, frameIdx, flipX, pixel, tint])
  return canvasRef
}

export {
  appearanceRefKey,
  resolveLiveAppearance,
  useAvatarCanvas,
  useEscapeDismiss,
  useHkTycoonState,
  useLiveTeammates,
  usePlayerPortraitArt,
}
export type { LivePlayerAppearance }
