import * as z from 'zod/mini'
import {
  LOTTERY_MAX_HISTORY,
  LOTTERY_SEED_MONEY,
  LUNAR_MAX_NAME_CHARS,
  LUNAR_STORED_MAX_COUNT,
  LUNAR_STORED_MAX_POOL,
  RED_PACKET_MAX_BOARD_PACKETS,
  RED_PACKET_MAX_COUNT,
  RED_PACKET_MAX_GREETING_CHARS,
} from '../constants.ts'
import {
  PRIZE_TIER_IDS,
  RED_PACKET_MODE_IDS,
  type PrizeTierId,
  type RedPacketMode,
} from './festival.catalog.ts'

interface LotteryDrawRecord {
  id: string
  uid: string
  name: string
  tierId: PrizeTierId
  payout: number
  createdAt: number
}

interface RedPacketClaim {
  uid: string
  name: string
  amount: number
  claimedAt: number
}

interface RedPacket {
  id: string
  senderUid: string
  senderName: string
  mode: RedPacketMode
  totalAmount: number
  totalCount: number
  remainingAmount: number
  remainingCount: number
  greeting: string
  createdAt: number
  claims: RedPacketClaim[]
  reclaimed: boolean
}

interface FestivalBoard {
  lotteryPool: number
  totalDraws: number
  nextPacketSeq: number
  recentDraws: LotteryDrawRecord[]
  redPackets: RedPacket[]
}

interface FestivalPart {
  draws: number
  totalSpent: number
  totalWon: number
  bestWin: number
  packetsSent: number
  packetsClaimed: number
  coinsSent: number
  coinsReceived: number
}

const SafeNonNegativeInt = z.int().check(z.gte(0), z.lte(LUNAR_STORED_MAX_POOL))
const SafeCounterInt = z.int().check(z.gte(0), z.lte(LUNAR_STORED_MAX_COUNT))
const ShortText = z.string().check(z.minLength(1), z.maxLength(LUNAR_MAX_NAME_CHARS))
const TimestampInt = z.int().check(z.gte(0), z.lte(Number.MAX_SAFE_INTEGER))

const LotteryDrawRecordSchema: z.ZodMiniType<LotteryDrawRecord> = z.strictObject({
  id: ShortText,
  uid: ShortText,
  name: ShortText,
  tierId: z.enum(PRIZE_TIER_IDS),
  payout: SafeNonNegativeInt,
  createdAt: TimestampInt,
})

const RedPacketClaimSchema: z.ZodMiniType<RedPacketClaim> = z.strictObject({
  uid: ShortText,
  name: ShortText,
  amount: SafeNonNegativeInt,
  claimedAt: TimestampInt,
})

const RedPacketSchema: z.ZodMiniType<RedPacket> = z.strictObject({
  id: ShortText,
  senderUid: ShortText,
  senderName: ShortText,
  mode: z.enum(RED_PACKET_MODE_IDS),
  totalAmount: SafeNonNegativeInt,
  totalCount: z.int().check(z.gte(1), z.lte(RED_PACKET_MAX_COUNT)),
  remainingAmount: SafeNonNegativeInt,
  remainingCount: z.int().check(z.gte(0), z.lte(RED_PACKET_MAX_COUNT)),
  greeting: z.string().check(z.minLength(1), z.maxLength(RED_PACKET_MAX_GREETING_CHARS)),
  createdAt: TimestampInt,
  claims: z.array(RedPacketClaimSchema).check(z.maxLength(RED_PACKET_MAX_COUNT)),
  reclaimed: z.boolean(),
})

const FestivalBoardSchema: z.ZodMiniType<FestivalBoard> = z.strictObject({
  lotteryPool: SafeNonNegativeInt,
  totalDraws: SafeCounterInt,
  nextPacketSeq: SafeCounterInt,
  recentDraws: z.array(LotteryDrawRecordSchema).check(z.maxLength(LOTTERY_MAX_HISTORY)),
  redPackets: z.array(RedPacketSchema).check(z.maxLength(RED_PACKET_MAX_BOARD_PACKETS)),
})

const FestivalPartSchema: z.ZodMiniType<FestivalPart> = z.strictObject({
  draws: SafeCounterInt,
  totalSpent: SafeNonNegativeInt,
  totalWon: SafeNonNegativeInt,
  bestWin: SafeNonNegativeInt,
  packetsSent: SafeCounterInt,
  packetsClaimed: SafeCounterInt,
  coinsSent: SafeNonNegativeInt,
  coinsReceived: SafeNonNegativeInt,
})

const createEmptyFestivalBoard = (): FestivalBoard => ({
  lotteryPool: LOTTERY_SEED_MONEY,
  totalDraws: 0,
  nextPacketSeq: 1,
  recentDraws: [],
  redPackets: [],
})

const createEmptyFestivalPart = (): FestivalPart => ({
  draws: 0,
  totalSpent: 0,
  totalWon: 0,
  bestWin: 0,
  packetsSent: 0,
  packetsClaimed: 0,
  coinsSent: 0,
  coinsReceived: 0,
})

export {
  FestivalBoardSchema,
  FestivalPartSchema,
  createEmptyFestivalBoard,
  createEmptyFestivalPart,
}
export type { FestivalBoard, FestivalPart, LotteryDrawRecord, RedPacket, RedPacketClaim }
