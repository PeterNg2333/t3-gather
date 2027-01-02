import { useEffect, useRef, useState } from 'react'
import { toPartKey, type PartKey } from '@/kernel/sdk.ts'
import {
  createEmptyFestivalBoard,
  type FestivalBoard,
  type FestivalPart,
  type LotteryDrawRecord,
} from '../model/festival.dto.ts'
import {
  applyClaimRedPacket,
  applyLotteryDraw,
  applyReclaimRedPacket,
  applySendRedPacket,
  type SendRedPacketInput,
} from '../model/festival.reducer.ts'
import { FARM_COINS, type FestivalRuntime } from '../model/festival.sync.ts'
import { playFestivalSfx, readFestivalMuted, writeFestivalMuted } from './sound.helper.ts'

interface FestivalBanner {
  tone: 'jackpot' | 'win' | 'packet'
  title: string
  detail: string
}

interface ActorIdentity {
  uid: string
  displayName: string
}

const errorText = (failure: unknown, fallback: string): string =>
  failure instanceof Error ? failure.message : fallback

const drawBanner = (result: {
  record: LotteryDrawRecord
  label: string
  icon: string
}): FestivalBanner => {
  const isJackpot = result.record.tierId === 'jackpot' || result.record.tierId === 'first'
  return {
    tone: isJackpot ? 'jackpot' : 'win',
    title: `${result.icon} ${result.label}`,
    detail: `恭喜獲得 ${result.record.payout.toLocaleString()} 農場金幣！`,
  }
}

const commitLotteryDraw = async (
  room: FestivalRuntime['room'],
  myPartKey: PartKey,
  me: ActorIdentity,
): Promise<{ record: LotteryDrawRecord; label: string; icon: string } | null> => {
  let result: { record: LotteryDrawRecord; label: string; icon: string } | null = null
  await room.transact(
    [myPartKey],
    (view, turn) => {
      const outcome = applyLotteryDraw(view.board, view.part(myPartKey), {
        uid: me.uid,
        name: me.displayName,
        now: turn.now,
        coins: view.balance(me.uid, FARM_COINS),
      })
      result = { record: outcome.record, label: outcome.tier.label, icon: outcome.tier.icon }
      return {
        board: outcome.board,
        parts: new Map([[myPartKey, outcome.part]]),
        tokens:
          outcome.farmDelta !== 0
            ? [
                {
                  ownerUid: me.uid,
                  tokenId: FARM_COINS,
                  delta: outcome.farmDelta,
                  reason: 'cny lottery draw',
                },
              ]
            : undefined,
      }
    },
    { tokens: [{ ownerUid: me.uid, tokenId: FARM_COINS }] },
  )
  return result
}

const commitSendRedPacket = async (
  room: FestivalRuntime['room'],
  myPartKey: PartKey,
  me: ActorIdentity,
  input: SendRedPacketInput,
): Promise<{ totalAmount: number; totalCount: number }> => {
  let summary = { totalAmount: 0, totalCount: 0 }
  await room.transact(
    [myPartKey],
    (view, turn) => {
      const outcome = applySendRedPacket(
        view.board,
        view.part(myPartKey),
        {
          uid: me.uid,
          name: me.displayName,
          now: turn.now,
          coins: view.balance(me.uid, FARM_COINS),
        },
        input,
      )
      summary = {
        totalAmount: outcome.packet.totalAmount,
        totalCount: outcome.packet.totalCount,
      }
      return {
        board: outcome.board,
        parts: new Map([[myPartKey, outcome.part]]),
        tokens: [
          {
            ownerUid: me.uid,
            tokenId: FARM_COINS,
            delta: outcome.farmDelta,
            reason: 'cny send red packet',
          },
        ],
      }
    },
    { tokens: [{ ownerUid: me.uid, tokenId: FARM_COINS }] },
  )
  return summary
}

const commitClaimRedPacket = async (
  room: FestivalRuntime['room'],
  myPartKey: PartKey,
  me: ActorIdentity,
  packetId: string,
): Promise<{ amount: number; senderName: string }> => {
  let summary = { amount: 0, senderName: '' }
  await room.transact(
    [myPartKey],
    (view, turn) => {
      const outcome = applyClaimRedPacket(
        view.board,
        view.part(myPartKey),
        {
          uid: me.uid,
          name: me.displayName,
          now: turn.now,
          coins: view.balance(me.uid, FARM_COINS),
        },
        packetId,
      )
      summary = { amount: outcome.claim.amount, senderName: outcome.packet.senderName }
      return {
        board: outcome.board,
        parts: new Map([[myPartKey, outcome.part]]),
        tokens: [
          {
            ownerUid: me.uid,
            tokenId: FARM_COINS,
            delta: outcome.farmDelta,
            reason: 'cny claim red packet',
          },
        ],
      }
    },
    { tokens: [{ ownerUid: me.uid, tokenId: FARM_COINS }] },
  )
  return summary
}

const commitReclaimRedPacket = async (
  room: FestivalRuntime['room'],
  myPartKey: PartKey,
  me: ActorIdentity,
  packetId: string,
): Promise<number> => {
  let refund = 0
  await room.transact(
    [myPartKey],
    (view, turn) => {
      const outcome = applyReclaimRedPacket(
        view.board,
        view.part(myPartKey),
        {
          uid: me.uid,
          name: me.displayName,
          now: turn.now,
          coins: view.balance(me.uid, FARM_COINS),
        },
        packetId,
      )
      refund = outcome.refund
      return {
        board: outcome.board,
        parts: new Map([[myPartKey, outcome.part]]),
        tokens: [
          {
            ownerUid: me.uid,
            tokenId: FARM_COINS,
            delta: outcome.farmDelta,
            reason: 'cny reclaim red packet',
          },
        ],
      }
    },
    { tokens: [{ ownerUid: me.uid, tokenId: FARM_COINS }] },
  )
  return refund
}

const useFestivalRealtime = (
  room: FestivalRuntime['room'],
  tokens: FestivalRuntime['tokens'],
  myPartKey: PartKey,
  setError: (message: string) => void,
) => {
  const [board, setBoard] = useState<FestivalBoard>(createEmptyFestivalBoard)
  const [part, setPart] = useState<FestivalPart | null>(null)
  const [coins, setCoins] = useState<number | null | undefined>(undefined)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const stopBoard = room.watchBoard(
      (nextBoard) => {
        setBoard(nextBoard)
        setLoaded(true)
      },
      (failure) => setError(failure.message),
    )
    const stopPart = room.watchPart(
      myPartKey,
      (nextPart) => setPart(nextPart),
      (failure) => setError(failure.message),
    )
    const stopCoins = tokens.watch(FARM_COINS, setCoins, () => setCoins(null))
    return () => {
      stopBoard()
      stopPart()
      stopCoins()
    }
  }, [room, tokens, myPartKey, setError])

  return { board, part, coins, loaded }
}

const useFestival = (runtime: FestivalRuntime) => {
  const { me, room, tokens } = runtime
  const myPartKey = toPartKey(me.uid)
  const [busy, setBusy] = useState(false)
  const [spinning, setSpinning] = useState(false)
  const [error, setError] = useState('')
  const [banner, setBanner] = useState<FestivalBanner | null>(null)
  const [muted, setMuted] = useState<boolean>(readFestivalMuted)
  const audioRef = useRef<AudioContext | null>(null)
  const { board, part, coins, loaded } = useFestivalRealtime(room, tokens, myPartKey, setError)

  const runAction = async (task: () => Promise<void>, fallback: string): Promise<boolean> => {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      await task()
      return true
    } catch (failure) {
      setError(errorText(failure, fallback))
      return false
    } finally {
      setBusy(false)
    }
  }

  const drawLottery = async (): Promise<void> => {
    setSpinning(true)
    try {
      await runAction(async () => {
        const result = await commitLotteryDraw(room, myPartKey, me)
        if (!result) return
        const nextBanner = drawBanner(result)
        setBanner(nextBanner)
        if (!muted) playFestivalSfx(audioRef, nextBanner.tone === 'jackpot' ? 'jackpot' : 'win')
      }, '抽獎失敗，請稍後再試。')
    } finally {
      setSpinning(false)
    }
  }

  const sendRedPacket = (input: SendRedPacketInput): Promise<boolean> =>
    runAction(async () => {
      const sent = await commitSendRedPacket(room, myPartKey, me, input)
      setBanner({
        tone: 'packet',
        title: '🧧 紅包已派出！',
        detail: `成功派出 ${sent.totalAmount.toLocaleString()} 金幣（共 ${sent.totalCount} 封），同事快嚟搶！`,
      })
      if (!muted) playFestivalSfx(audioRef, 'packet')
    }, '派紅包失敗，請稍後再試。')

  const claimRedPacket = (packetId: string): Promise<boolean> =>
    runAction(async () => {
      const claimed = await commitClaimRedPacket(room, myPartKey, me, packetId)
      setBanner({
        tone: 'packet',
        title: '🎉 搶到紅包！',
        detail: `收到 ${claimed.senderName} 嘅 ${claimed.amount.toLocaleString()} 農場金幣利是！`,
      })
      if (!muted) playFestivalSfx(audioRef, 'packet')
    }, '搶紅包失敗，請稍後再試。')

  const reclaimRedPacket = (packetId: string): Promise<boolean> =>
    runAction(async () => {
      const refund = await commitReclaimRedPacket(room, myPartKey, me, packetId)
      setBanner({
        tone: 'win',
        title: '💰 已收回紅包餘額',
        detail: `已退回 ${refund.toLocaleString()} 農場金幣至你嘅錢包。`,
      })
    }, '收回紅包失敗，請稍後再試。')

  const toggleMute = (): void => {
    setMuted((prev) => {
      writeFestivalMuted(!prev)
      return !prev
    })
  }

  return {
    board,
    part,
    coins,
    loaded,
    busy,
    spinning,
    error,
    banner,
    muted,
    clearBanner: () => setBanner(null),
    drawLottery,
    sendRedPacket,
    claimRedPacket,
    reclaimRedPacket,
    toggleMute,
  }
}

export { useFestival }
export type { FestivalBanner }
