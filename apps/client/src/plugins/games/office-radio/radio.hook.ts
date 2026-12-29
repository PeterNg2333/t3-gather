import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'
import type { Teammate } from '@/kernel/sdk.ts'
import {
  OFFICE_RADIO_AUTO_HOST_KEY,
  OFFICE_RADIO_DEFAULT_VOLUME,
  OFFICE_RADIO_GAME_ID,
  OFFICE_RADIO_SKY_KEY,
} from './constants.ts'
import { findPreset } from './radio.catalog.ts'
import type { RadioBoard, TrackSource } from './radio.dto.ts'
import {
  applyAdvanceTrack,
  applyClaimHost,
  applyQueueTrack,
  applyReleaseHost,
  applyShout,
  applyTogglePause,
  emptyRadioBoard,
  normalizeRadioBoard,
} from './radio.reducer.ts'
import type { OfficeRadioRuntime } from './radio.sync.ts'
import { createPresetAudioPlayer, type PresetPlayerHandle } from './radio-audio.helper.ts'
import { cleanTrackTitle, parseYouTubeTrackUrl } from './radio-url.helper.ts'

type RadioSky = 'night' | 'day'

const readStoredFlag = (key: string): boolean => {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

const writeStoredFlag = (key: string, value: boolean): void => {
  try {
    window.localStorage.setItem(key, value ? '1' : '0')
  } catch {
    return
  }
}

const readStoredSky = (): RadioSky => {
  try {
    return window.localStorage.getItem(OFFICE_RADIO_SKY_KEY) === 'day' ? 'day' : 'night'
  } catch {
    return 'night'
  }
}

const writeStoredSky = (sky: RadioSky): void => {
  try {
    window.localStorage.setItem(OFFICE_RADIO_SKY_KEY, sky)
  } catch {
    return
  }
}

const isTeammateInRadio = (member: Teammate): boolean =>
  member.online &&
  member.location?.area === 'game' &&
  member.location.gameId === OFFICE_RADIO_GAME_ID

const isHostLive = (board: RadioBoard, teammates: readonly Teammate[], myUid: string): boolean => {
  if (!board.host) return false
  if (board.host.uid === myUid) return true
  return teammates.some((member) => member.uid === board.host?.uid && isTeammateInRadio(member))
}

const errorText = (failure: unknown, fallback: string): string =>
  failure instanceof Error ? failure.message : fallback

interface BoardSyncState {
  board: RadioBoard
  hopping: boolean
  playerRef: RefObject<PresetPlayerHandle | null>
}

const useRadioBoardSync = (
  room: OfficeRadioRuntime['room'],
  tvMode: boolean,
  volume: number,
  setError: (message: string) => void,
): BoardSyncState => {
  const [board, setBoard] = useState<RadioBoard>(emptyRadioBoard)
  const [hopping, setHopping] = useState(false)
  const playerRef = useRef<PresetPlayerHandle | null>(null)
  const lastShoutIdRef = useRef<string | null>(null)
  const hopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tvModeRef = useRef(tvMode)
  const volumeRef = useRef(volume)

  useEffect(() => {
    tvModeRef.current = tvMode
  }, [tvMode])

  useEffect(() => {
    volumeRef.current = volume
  }, [volume])

  useEffect(() => {
    const player = createPresetAudioPlayer()
    playerRef.current = player
    return () => {
      player.dispose()
      playerRef.current = null
    }
  }, [])

  useEffect(() => {
    const stop = room.watchBoard(
      (nextBoard) => {
        const normalized = normalizeRadioBoard(nextBoard)
        setBoard(normalized)
        const nextShoutId = normalized.shout?.id ?? null
        if (
          nextShoutId &&
          lastShoutIdRef.current !== null &&
          nextShoutId !== lastShoutIdRef.current
        ) {
          setHopping(true)
          if (hopTimerRef.current !== null) clearTimeout(hopTimerRef.current)
          hopTimerRef.current = setTimeout(() => setHopping(false), 440)
          if (tvModeRef.current) playerRef.current?.playShoutChime(volumeRef.current)
        }
        lastShoutIdRef.current = nextShoutId
      },
      (failure) => setError(failure.message),
    )
    return () => {
      stop()
      if (hopTimerRef.current !== null) {
        clearTimeout(hopTimerRef.current)
        hopTimerRef.current = null
      }
    }
  }, [room, setError])

  return { board, hopping, playerRef }
}

const useRadioPresetAudio = (
  playerRef: RefObject<PresetPlayerHandle | null>,
  board: RadioBoard,
  shouldPlayAudio: boolean,
  volume: number,
): void => {
  const activePreset =
    board.nowPlaying?.source === 'preset' ? findPreset(board.nowPlaying.ref) : null
  const playPreset = shouldPlayAudio && !board.paused && board.nowPlaying?.source === 'preset'

  useEffect(() => {
    playerRef.current?.update(activePreset, playPreset, volume)
  }, [playerRef, activePreset, playPreset, volume])
}

const useAutoClaimHost = (
  tvMode: boolean,
  room: OfficeRadioRuntime['room'],
  uid: string,
  displayName: string,
): void => {
  useEffect(() => {
    if (!tvMode) return
    void room
      .transact([], (view, turn) => ({
        board: applyClaimHost(normalizeRadioBoard(view.board), {
          uid,
          displayName,
          now: turn.now,
        }),
      }))
      .catch(() => undefined)
  }, [tvMode, room, uid, displayName])
}

type CommitBoardFn = (
  transform: (current: RadioBoard, now: number) => RadioBoard,
  fallbackError: string,
) => Promise<boolean>

const useBoardCommit = (
  room: OfficeRadioRuntime['room'],
  setBusy: (busy: boolean) => void,
  setError: (message: string) => void,
): CommitBoardFn =>
  useCallback(
    async (transform, fallbackError) => {
      setBusy(true)
      setError('')
      try {
        await room.transact([], (view, turn) => ({
          board: transform(normalizeRadioBoard(view.board), turn.now),
        }))
        return true
      } catch (failure) {
        setError(errorText(failure, fallbackError))
        return false
      } finally {
        setBusy(false)
      }
    },
    [room, setBusy, setError],
  )

interface RadioActionDeps {
  runtime: OfficeRadioRuntime
  tvMode: boolean
  setTvMode: (next: boolean) => void
  setBusy: (busy: boolean) => void
  setError: (message: string) => void
}

const useQueueActions = (
  runtime: OfficeRadioRuntime,
  commitBoard: CommitBoardFn,
  setError: (message: string) => void,
) => {
  const { me, actions } = runtime

  const queueTrack = useCallback(
    async (source: TrackSource, ref: string, title: string): Promise<boolean> => {
      const ok = await commitBoard(
        (current, now) =>
          applyQueueTrack(current, {
            uid: me.uid,
            displayName: me.displayName,
            now,
            source,
            ref,
            title,
          }),
        'Could not add song.',
      )
      if (ok) actions.toast(`Added "${title}" to Office Radio!`, { tone: 'success' })
      return ok
    },
    [commitBoard, me.uid, me.displayName, actions],
  )

  const queuePreset = useCallback(
    (presetId: string): Promise<boolean> => {
      const preset = findPreset(presetId)
      return queueTrack('preset', preset.id, preset.title)
    },
    [queueTrack],
  )

  const queueYouTubeLink = useCallback(
    async (rawUrl: string, customTitle = ''): Promise<boolean> => {
      const parsed = parseYouTubeTrackUrl(rawUrl)
      if (!parsed.ok) {
        setError(parsed.error)
        return false
      }
      return queueTrack(
        'youtube',
        parsed.videoId,
        cleanTrackTitle(customTitle, parsed.defaultTitle),
      )
    },
    [queueTrack, setError],
  )

  return { queuePreset, queueYouTubeLink }
}

const useRadioActions = ({ runtime, tvMode, setTvMode, setBusy, setError }: RadioActionDeps) => {
  const { me, room, actions } = runtime
  const commitBoard = useBoardCommit(room, setBusy, setError)
  const queueActions = useQueueActions(runtime, commitBoard, setError)

  const toggleTvMode = useCallback(
    async (next: boolean): Promise<void> => {
      writeStoredFlag(OFFICE_RADIO_AUTO_HOST_KEY, next)
      setTvMode(next)
      if (next) {
        await commitBoard(
          (current, now) =>
            applyClaimHost(current, { uid: me.uid, displayName: me.displayName, now }),
          'Could not switch to TV mode.',
        )
        actions.toast('This screen is now hosting Office Radio TV.', { tone: 'success' })
        return
      }
      await commitBoard((current) => applyReleaseHost(current, me.uid), 'Could not leave TV mode.')
    },
    [commitBoard, me.uid, me.displayName, actions, setTvMode],
  )

  const sendShout = useCallback(
    async (text: string): Promise<boolean> => {
      const ok = await commitBoard(
        (current, now) =>
          applyShout(current, text, { uid: me.uid, displayName: me.displayName, now }),
        'Could not send shout.',
      )
      if (ok) actions.toast('Shout sent to Office Radio TV!', { tone: 'success' })
      return ok
    },
    [commitBoard, me.uid, me.displayName, actions],
  )

  const skipTrack = useCallback(async (): Promise<void> => {
    await commitBoard((current, now) => applyAdvanceTrack(current, now), 'Could not skip track.')
  }, [commitBoard])

  const togglePause = useCallback(async (): Promise<void> => {
    await commitBoard((current) => applyTogglePause(current), 'Could not toggle playback.')
  }, [commitBoard])

  const handleTrackEnded = useCallback(async (): Promise<void> => {
    if (!tvMode) return
    await commitBoard((current, now) => applyAdvanceTrack(current, now), 'Could not advance queue.')
  }, [commitBoard, tvMode])

  return {
    toggleTvMode,
    sendShout,
    ...queueActions,
    skipTrack,
    togglePause,
    handleTrackEnded,
  }
}

interface OfficeRadioController {
  board: RadioBoard
  tvMode: boolean
  sky: RadioSky
  listenLocal: boolean
  shouldPlayAudio: boolean
  volume: number
  busy: boolean
  error: string
  hostLive: boolean
  onlineCount: number
  hopping: boolean
  toggleTvMode: (next: boolean) => Promise<void>
  toggleSky: () => void
  toggleListenLocal: () => void
  setVolume: (next: number) => void
  sendShout: (text: string) => Promise<boolean>
  queuePreset: (presetId: string) => Promise<boolean>
  queueYouTubeLink: (rawUrl: string, customTitle?: string) => Promise<boolean>
  skipTrack: () => Promise<void>
  togglePause: () => Promise<void>
  handleTrackEnded: () => Promise<void>
  clearError: () => void
}

const useOfficeRadio = (runtime: OfficeRadioRuntime): OfficeRadioController => {
  const { me, room, teammates: teammatesStore } = runtime
  const teammates = useSyncExternalStore(teammatesStore.subscribe, teammatesStore.get)
  const [tvMode, setTvMode] = useState<boolean>(() => readStoredFlag(OFFICE_RADIO_AUTO_HOST_KEY))
  const [sky, setSky] = useState<RadioSky>(readStoredSky)
  const [listenLocal, setListenLocal] = useState(false)
  const [volume, setVolume] = useState(OFFICE_RADIO_DEFAULT_VOLUME)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const { board, hopping, playerRef } = useRadioBoardSync(room, tvMode, volume, setError)
  const shouldPlayAudio = tvMode || listenLocal
  useAutoClaimHost(tvMode, room, me.uid, me.displayName)
  useRadioPresetAudio(playerRef, board, shouldPlayAudio, volume)
  const radioActions = useRadioActions({ runtime, tvMode, setTvMode, setBusy, setError })

  const toggleSky = useCallback((): void => {
    setSky((prev) => {
      const next: RadioSky = prev === 'night' ? 'day' : 'night'
      writeStoredSky(next)
      return next
    })
  }, [])
  const toggleListenLocal = useCallback((): void => setListenLocal((prev) => !prev), [])
  const clearError = useCallback((): void => setError(''), [])

  return {
    board,
    tvMode,
    sky,
    listenLocal,
    shouldPlayAudio,
    volume,
    busy,
    error,
    hostLive: isHostLive(board, teammates, me.uid),
    onlineCount: teammates.filter((member) => member.online).length,
    hopping,
    ...radioActions,
    toggleSky,
    toggleListenLocal,
    setVolume,
    clearError,
  }
}

export { useOfficeRadio }
export type { OfficeRadioController, RadioSky }
