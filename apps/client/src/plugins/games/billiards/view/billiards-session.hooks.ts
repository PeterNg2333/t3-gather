import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MatchRules, PathPoint } from '@/plugins/games/billiards/model/billiards.types.ts'
import {
  CUE,
  DEFAULT_RULES,
  DIFFICULTY_POCKET_SCALE,
} from '@/plugins/games/billiards/model/constants.ts'
import { fromCompactBalls } from '@/plugins/games/billiards/model/rack.helper.ts'
import {
  unpackGame,
  type BilliardsRoomState,
  type RecordedShot,
} from '@/plugins/games/billiards/model/room.dto.ts'
import { seatOf } from '@/plugins/games/billiards/model/room.reducer.ts'
import {
  newGame,
  nextRack,
  type GameMode,
  type GameState,
  type Seat,
} from '@/plugins/games/billiards/model/rules.reducer.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'
import type { BilliardsRuntime } from '@/plugins/games/billiards/model/sync.dto.ts'
import { useOnlineRoom } from './online-room.hooks.ts'
import type { SessionTab } from './Scoreboard.tsx'
import { playShotAudio } from './sound.helper.ts'
import type { Playback } from './table-renderer.helper.ts'

const SECOND_PLAYER = 'Player 2'

interface ActivePlayback {
  playback: Playback
  source: 'local' | 'online'
}

const projectOnlineGame = (room: BilliardsRoomState | null): GameState => {
  if (room?.game) return unpackGame(room.game)
  const rules = room?.rules ?? DEFAULT_RULES
  const first = room?.seats[0]?.name ?? 'Seat 1'
  const second = room?.seats[1]?.name ?? 'Seat 2'
  return newGame('duel', [first, second], rules)
}

const replayRecordedShot = (
  recorded: RecordedShot,
  pocketScale: number,
  muted: boolean,
): ActivePlayback => {
  const result = simulateShot(fromCompactBalls(recorded.startBalls), recorded.shot, {
    recordFrames: true,
    pocketScale,
  })
  playShotAudio(result.events, Math.min(1, recorded.shot.speed / CUE.maxSpeed), muted)
  return { playback: { result, startedAt: performance.now() }, source: 'online' }
}

const useBilliardsSession = (
  runtime: BilliardsRuntime,
  mutedRef: { readonly current: boolean },
) => {
  const playerName = runtime.me.displayName || 'Player 1'
  const [tab, setTab] = useState<SessionTab>('practice')
  const [roomId, setRoomId] = useState<string>(() => runtime.location.roomId || 'table-1')
  const [localRules, setLocalRules] = useState<MatchRules>(() => ({ ...DEFAULT_RULES }))
  const [localGame, setLocalGame] = useState<GameState>(() =>
    newGame('practice', [playerName, SECOND_PLAYER], DEFAULT_RULES),
  )
  const [activePlayback, setActivePlayback] = useState<ActivePlayback | null>(null)
  const [placement, setPlacement] = useState<(PathPoint & { ok: boolean }) | null>(null)
  const pocketScaleRef = useRef<number>(DIFFICULTY_POCKET_SCALE[DEFAULT_RULES.difficulty])

  const onRemoteShot = useCallback(
    (recorded: RecordedShot) =>
      setActivePlayback(replayRecordedShot(recorded, pocketScaleRef.current, mutedRef.current)),
    [mutedRef],
  )

  const online = useOnlineRoom(runtime, roomId, tab === 'online', onRemoteShot)
  const onlineGame = useMemo(
    () => (tab === 'online' ? projectOnlineGame(online.room) : null),
    [tab, online.room],
  )
  const game = onlineGame ?? localGame
  const activeRules = tab === 'online' ? (online.room?.rules ?? DEFAULT_RULES) : localRules
  useLayoutEffect(() => {
    pocketScaleRef.current = DIFFICULTY_POCKET_SCALE[activeRules.difficulty]
  })
  const myOnlineSeat: Seat | null =
    tab === 'online' && online.room ? seatOf(online.room, runtime.me.uid) : null

  const clearTransient = useCallback(() => {
    setActivePlayback(null)
    setPlacement(null)
  }, [])

  const resetLocal = useCallback(
    (mode: GameMode, rules: MatchRules) => {
      clearTransient()
      setLocalGame(newGame(mode, [playerName, SECOND_PLAYER], rules))
    },
    [clearTransient, playerName],
  )

  const selectTab = useCallback(
    (nextTab: SessionTab) => {
      clearTransient()
      setTab(nextTab)
      if (nextTab !== 'online') resetLocal(nextTab, localRules)
    },
    [clearTransient, localRules, resetLocal],
  )

  const newRack = useCallback(
    () => resetLocal(tab === 'duel' ? 'duel' : 'practice', localRules),
    [localRules, resetLocal, tab],
  )

  const advanceRack = useCallback(() => {
    clearTransient()
    if (tab === 'online') online.nextRack()
    else setLocalGame((current) => nextRack(current))
  }, [clearTransient, online, tab])

  const updateRules = useCallback(
    (patch: Partial<MatchRules>) => {
      if (tab === 'online') return online.updateRules(patch)
      setLocalRules((current) => {
        const merged = { ...current, ...patch }
        resetLocal(tab === 'duel' ? 'duel' : 'practice', merged)
        return merged
      })
    },
    [online, resetLocal, tab],
  )

  return {
    tab,
    roomId,
    setRoomId,
    game,
    activeRules,
    online,
    myOnlineSeat,
    activePlayback,
    setActivePlayback,
    placement,
    setPlacement,
    setLocalGame,
    selectTab,
    newRack,
    advanceRack,
    updateRules,
  }
}

type BilliardsSession = ReturnType<typeof useBilliardsSession>

export { useBilliardsSession }
export type { ActivePlayback, BilliardsSession }
