import { useEffect, useRef, useState } from 'react'
import { toPartKey, type PartKey } from '@/kernel/sdk.ts'
import {
  applyFortuneDraw,
  drawCostForCount,
  drawNeedsCoins,
  drawsOnDay,
  fortuneDayText,
  fortuneIndex,
  type FortunePart,
} from './fortune.reducer.ts'
import { FARM_COINS, type FortuneRuntime } from './fortune.sync.ts'

type Phase = 'draw' | 'shaking' | 'revealing' | 'revealed'

type FortuneRoom = Pick<FortuneRuntime['room'], 'transact'>

class StaleFreeDrawError extends Error {}

const promptKey = (uid: string): string => `gather:fortune-daily:v1:${uid}`

const muteKey = 'gather:fortune-mute:v1'

const clearDailyPrompt = (uid: string): void => {
  try {
    window.localStorage.removeItem(promptKey(uid))
  } catch {
    return
  }
}

const markDailyPromptSeen = (uid: string, day: string): void => {
  try {
    window.localStorage.setItem(promptKey(uid), JSON.stringify({ utcDay: day }))
  } catch {
    return
  }
}

const readMuted = (): boolean => {
  try {
    return window.localStorage.getItem(muteKey) === '1'
  } catch {
    return false
  }
}

const writeMuted = (muted: boolean): void => {
  try {
    window.localStorage.setItem(muteKey, muted ? '1' : '0')
  } catch {
    return
  }
}

const clackAt = (ctx: AudioContext, at: number, baseFreq: number): void => {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(baseFreq, at)
  osc.frequency.exponentialRampToValueAtTime(760, at + 0.085)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.28, at + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.11)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(at)
  osc.stop(at + 0.13)
}

const playClacks = (ref: { current: AudioContext | null }): void => {
  try {
    if (!ref.current) ref.current = new AudioContext()
    const ctx = ref.current
    if (ctx.state === 'suspended') void ctx.resume()
    clackAt(ctx, ctx.currentTime + 0.05, 2550)
    clackAt(ctx, ctx.currentTime + 0.48, 2280)
    clackAt(ctx, ctx.currentTime + 0.96, 2680)
    clackAt(ctx, ctx.currentTime + 1.42, 2380)
    clackAt(ctx, ctx.currentTime + 1.85, 2520)
  } catch {
    return
  }
}

const runDrawTransaction = async (
  room: FortuneRoom,
  myPartKey: PartKey,
  uid: string,
  fallbackIndex: number,
  withTokens: boolean,
): Promise<number> => {
  let drawnIndex = fallbackIndex
  await room.transact(
    [myPartKey],
    (view, turn) => {
      const current = view.part(myPartKey)
      if (!withTokens && drawNeedsCoins(current, turn.now)) throw new StaleFreeDrawError()
      const currentCoins = withTokens ? view.balance(uid, FARM_COINS) : null
      const outcome = applyFortuneDraw(current, { uid, now: turn.now, coins: currentCoins })
      drawnIndex = outcome.stickIndex
      return {
        parts: new Map([[myPartKey, outcome.part]]),
        tokens:
          outcome.cost > 0
            ? [{ ownerUid: uid, tokenId: FARM_COINS, delta: -outcome.cost, reason: 'fortune draw' }]
            : undefined,
      }
    },
    withTokens ? { tokens: [{ ownerUid: uid, tokenId: FARM_COINS }] } : undefined,
  )
  return drawnIndex
}

const commitFortuneDraw = async (
  room: FortuneRoom,
  myPartKey: PartKey,
  uid: string,
  fallbackIndex: number,
  requireTokens: boolean,
): Promise<number> => {
  try {
    return await runDrawTransaction(room, myPartKey, uid, fallbackIndex, requireTokens)
  } catch (failure) {
    if (failure instanceof StaleFreeDrawError)
      return runDrawTransaction(room, myPartKey, uid, fallbackIndex, true)
    throw failure
  }
}

const resetFortunePart = async (
  room: FortuneRuntime['room'],
  myPartKey: PartKey,
  stickIndex: number,
): Promise<void> => {
  await room.transact([myPartKey], (view) => ({
    parts: new Map([
      [
        myPartKey,
        { utcDay: '', drawsToday: 0, stickIndex: view.part(myPartKey)?.stickIndex ?? stickIndex },
      ],
    ]),
  }))
}

const failureMessage = (failure: unknown, fallback: string): string =>
  failure instanceof Error ? failure.message : fallback

interface FortuneRealtimeState {
  part: FortunePart | null | undefined
  coins: number | null | undefined
}

const useFortuneRealtime = (
  room: FortuneRuntime['room'],
  tokens: FortuneRuntime['tokens'],
  myPartKey: PartKey,
  day: string,
  setStickIndex: (next: number) => void,
  setPhase: (next: Phase) => void,
  setError: (message: string) => void,
): FortuneRealtimeState => {
  const [part, setPart] = useState<FortunePart | null | undefined>(undefined)
  const [coins, setCoins] = useState<number | null | undefined>(undefined)
  const initializedRef = useRef(false)

  useEffect(() => {
    initializedRef.current = false
    const stopPart = room.watchPart(
      myPartKey,
      (nextPart) => {
        setPart(nextPart)
        if (!initializedRef.current) {
          initializedRef.current = true
          if (nextPart && nextPart.utcDay === day && nextPart.drawsToday > 0) {
            setStickIndex(nextPart.stickIndex)
            setPhase('revealed')
          }
        }
      },
      (failure) => setError(failure.message),
    )
    const stopTokens = tokens.watch(FARM_COINS, setCoins, () => setCoins(null))
    return () => {
      stopPart()
      stopTokens()
    }
  }, [room, tokens, myPartKey, day, setStickIndex, setPhase, setError])

  return { part, coins }
}

const useStageTimers = (phase: Phase, setPhase: (next: Phase) => void): void => {
  useEffect(() => {
    if (phase === 'shaking') {
      const timer = setTimeout(() => setPhase('revealing'), 2200)
      return () => clearTimeout(timer)
    }
    if (phase === 'revealing') {
      const timer = setTimeout(() => setPhase('revealed'), 1100)
      return () => clearTimeout(timer)
    }
  }, [phase, setPhase])
}

interface FortuneHookResult {
  day: string
  coins: number | null | undefined
  stickIndex: number
  phase: Phase
  busy: boolean
  error: string
  muted: boolean
  drawsToday: number
  nextCost: number
  loading: boolean
  insufficientCoins: boolean
  canDraw: boolean
  startDraw: () => Promise<void>
  drawAgain: () => void
  resetDrawDev: () => Promise<void>
  toggleMute: () => void
}

const useFortune = (runtime: FortuneRuntime): FortuneHookResult => {
  const { me, now, room, tokens } = runtime
  const day = fortuneDayText(now())
  const myPartKey = toPartKey(me.uid)
  const [stickIndex, setStickIndex] = useState<number>(() => fortuneIndex(me.uid, day))
  const [phase, setPhase] = useState<Phase>('draw')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [muted, setMuted] = useState<boolean>(readMuted)
  const audioRef = useRef<AudioContext | null>(null)

  const { part, coins } = useFortuneRealtime(
    room,
    tokens,
    myPartKey,
    day,
    setStickIndex,
    setPhase,
    setError,
  )
  useStageTimers(phase, setPhase)

  const drawsToday = part ? drawsOnDay(part, day) : 0
  const nextCost = drawCostForCount(drawsToday)
  const loading = part === undefined
  const insufficientCoins =
    nextCost > 0 && coins !== undefined && (coins === null || coins < nextCost)
  const canDraw = phase === 'draw' && !loading && !busy && !insufficientCoins

  const startDraw = async (): Promise<void> => {
    if (!canDraw) return
    setBusy(true)
    setError('')
    try {
      const drawnIndex = await commitFortuneDraw(room, myPartKey, me.uid, stickIndex, nextCost > 0)
      markDailyPromptSeen(me.uid, day)
      setStickIndex(drawnIndex)
      setPhase('shaking')
      if (!muted) playClacks(audioRef)
    } catch (failure) {
      setError(failureMessage(failure, '求籤失敗，請稍後再試。'))
    } finally {
      setBusy(false)
    }
  }

  const drawAgain = (): void => {
    setError('')
    setPhase('draw')
  }

  const resetDrawDev = async (): Promise<void> => {
    if (!import.meta.env.DEV || busy) return
    setBusy(true)
    setError('')
    try {
      await resetFortunePart(room, myPartKey, stickIndex)
      clearDailyPrompt(me.uid)
      setPhase('draw')
    } catch (failure) {
      setError(failureMessage(failure, '重置失敗'))
    } finally {
      setBusy(false)
    }
  }

  const toggleMute = (): void => {
    setMuted((prev) => {
      const next = !prev
      writeMuted(next)
      return next
    })
  }

  return {
    day,
    coins,
    stickIndex,
    phase,
    busy,
    error,
    muted,
    drawsToday,
    nextCost,
    loading,
    insufficientCoins,
    canDraw,
    startDraw,
    drawAgain,
    resetDrawDev,
    toggleMute,
  }
}

export { commitFortuneDraw, useFortune }
export type { FortuneHookResult, Phase }
