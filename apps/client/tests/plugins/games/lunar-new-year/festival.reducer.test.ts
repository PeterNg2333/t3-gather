import { describe, expect, test } from 'vitest'
import {
  LOTTERY_DRAW_COST,
  LOTTERY_MAX_HISTORY,
  LOTTERY_SEED_MONEY,
  RED_PACKET_MAX_BOARD_PACKETS,
} from '@/plugins/games/lunar-new-year/constants.ts'
import {
  FestivalBoardSchema,
  FestivalPartSchema,
  createEmptyFestivalBoard,
} from '@/plugins/games/lunar-new-year/model/festival.dto.ts'
import {
  applyClaimRedPacket,
  applyLotteryDraw,
  applyReclaimRedPacket,
  applySendRedPacket,
  luckiestClaimUid,
  pickPrizeTier,
} from '@/plugins/games/lunar-new-year/model/festival.reducer.ts'

const actor = (uid: string, coins: number | null, now = 1_700_000_000_000) => ({
  uid,
  name: uid.toUpperCase(),
  now,
  coins,
})

describe('lunar-new-year festival reducer', () => {
  test('initializes the lottery board with 888,888 seed money and validates schemas', () => {
    const board = createEmptyFestivalBoard()
    expect(board.lotteryPool).toBe(LOTTERY_SEED_MONEY)
    expect(FestivalBoardSchema.safeParse(board).success).toBe(true)
  })

  test('lottery draw is deterministic, updates pool and wallet delta, and caps history at 20', () => {
    const start = createEmptyFestivalBoard()
    const first = applyLotteryDraw(start, null, actor('alice', 500, 123_456))
    const replay = applyLotteryDraw(start, null, actor('alice', 500, 123_456))
    expect(first).toEqual(replay)
    expect(first.farmDelta).toBe(first.record.payout - LOTTERY_DRAW_COST)
    expect(first.board.lotteryPool).toBe(
      LOTTERY_SEED_MONEY + LOTTERY_DRAW_COST - first.record.payout,
    )
    expect(FestivalBoardSchema.safeParse(first.board).success).toBe(true)
    expect(FestivalPartSchema.safeParse(first.part).success).toBe(true)

    let board = start
    let part = null
    for (let index = 0; index < LOTTERY_MAX_HISTORY + 5; index += 1) {
      const next = applyLotteryDraw(board, part, actor('alice', 10_000, 1_000 + index))
      board = next.board
      part = next.part
    }
    expect(board.recentDraws).toHaveLength(LOTTERY_MAX_HISTORY)
    expect(board.totalDraws).toBe(LOTTERY_MAX_HISTORY + 5)
  })

  test('lottery rejects missing farm wallet or insufficient coins and clamps payout to available pool', () => {
    const board = createEmptyFestivalBoard()
    expect(() => applyLotteryDraw(board, null, actor('alice', null))).toThrow(/QQ 農場/)
    expect(() => applyLotteryDraw(board, null, actor('alice', 99))).toThrow(/金幣不足/)

    const tinyBoard = { ...board, lotteryPool: 10 }
    const outcome = applyLotteryDraw(tinyBoard, null, actor('alice', 500, 5000))
    expect(outcome.record.payout).toBeLessThanOrEqual(110)
    expect(outcome.board.lotteryPool).toBe(110 - outcome.record.payout)
    expect(pickPrizeTier(0).id).toBe('jackpot')
    expect(pickPrizeTier(999).id).toBe('lucky')
  })

  test('lucky red packet splits strictly sum to totalAmount and identifies the luckiest draw', () => {
    const start = createEmptyFestivalBoard()
    const sent = applySendRedPacket(start, null, actor('alice', 2000, 1000), {
      mode: 'lucky',
      totalAmount: 888,
      totalCount: 4,
      greeting: '恭喜發財！',
    })
    expect(sent.farmDelta).toBe(-888)
    expect(sent.packet.remainingAmount).toBe(888)
    expect(sent.packet.remainingCount).toBe(4)

    let board = sent.board
    const amounts: number[] = []
    for (const [idx, uid] of ['bob', 'carol', 'dave', 'erin'].entries()) {
      const claimed = applyClaimRedPacket(board, null, actor(uid, 100, 2000 + idx), sent.packet.id)
      board = claimed.board
      amounts.push(claimed.claim.amount)
      expect(claimed.claim.amount).toBeGreaterThanOrEqual(1)
    }
    expect(amounts.reduce((sum, n) => sum + n, 0)).toBe(888)
    const finished = board.redPackets[0]
    expect(finished.remainingAmount).toBe(0)
    expect(finished.remainingCount).toBe(0)
    expect(luckiestClaimUid(finished)).toBeTruthy()

    expect(() =>
      applyClaimRedPacket(board, null, actor('frank', 100, 3000), sent.packet.id),
    ).toThrow(/搶光/)
  })

  test('equal red packet divides evenly, blocks duplicate claims, and lets only sender reclaim', () => {
    const sent = applySendRedPacket(createEmptyFestivalBoard(), null, actor('alice', 1000, 1000), {
      mode: 'equal',
      totalAmount: 300,
      totalCount: 3,
      greeting: '',
    })
    expect(sent.packet.greeting).toBe('恭喜發財，利是逗來！')

    const bobClaim = applyClaimRedPacket(sent.board, null, actor('bob', 10, 2000), sent.packet.id)
    expect(bobClaim.claim.amount).toBe(100)
    expect(() =>
      applyClaimRedPacket(bobClaim.board, null, actor('bob', 110, 2001), sent.packet.id),
    ).toThrow(/已經搶過/)
    expect(() =>
      applyReclaimRedPacket(bobClaim.board, null, actor('bob', 110, 2002), sent.packet.id),
    ).toThrow(/只有發紅包/)

    const reclaimed = applyReclaimRedPacket(
      bobClaim.board,
      null,
      actor('alice', 700, 2003),
      sent.packet.id,
    )
    expect(reclaimed.refund).toBe(200)
    expect(reclaimed.farmDelta).toBe(200)
    expect(reclaimed.board.redPackets[0].reclaimed).toBe(true)
    expect(() =>
      applyClaimRedPacket(reclaimed.board, null, actor('carol', 50, 2004), sent.packet.id),
    ).toThrow(/收回/)
  })

  test('red packet enforces bounds and prunes completed packets at board cap', () => {
    const start = createEmptyFestivalBoard()
    expect(() =>
      applySendRedPacket(start, null, actor('alice', 1000, 1000), {
        mode: 'lucky',
        totalAmount: 5,
        totalCount: 1,
        greeting: 'hi',
      }),
    ).toThrow(/總金額/)
    expect(() =>
      applySendRedPacket(start, null, actor('alice', 1000, 1000), {
        mode: 'lucky',
        totalAmount: 10,
        totalCount: 11,
        greeting: 'hi',
      }),
    ).toThrow(/封數/)

    let board = start
    for (let index = 0; index < RED_PACKET_MAX_BOARD_PACKETS; index += 1) {
      const sent = applySendRedPacket(board, null, actor('alice', 10_000, 1000 + index), {
        mode: 'equal',
        totalAmount: 10,
        totalCount: 1,
        greeting: `p${index}`,
      })
      board = sent.board
    }
    expect(() =>
      applySendRedPacket(board, null, actor('alice', 10_000, 5000), {
        mode: 'equal',
        totalAmount: 10,
        totalCount: 1,
        greeting: 'overflow',
      }),
    ).toThrow(/已滿/)

    const cleared = applyClaimRedPacket(
      board,
      null,
      actor('bob', 10, 6000),
      board.redPackets[23].id,
    )
    const afterPrune = applySendRedPacket(cleared.board, null, actor('alice', 10_000, 7000), {
      mode: 'equal',
      totalAmount: 10,
      totalCount: 1,
      greeting: 'fits',
    })
    expect(afterPrune.board.redPackets).toHaveLength(RED_PACKET_MAX_BOARD_PACKETS)
    expect(FestivalBoardSchema.safeParse(afterPrune.board).success).toBe(true)
  })
})
