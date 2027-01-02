import {
  LOTTERY_DRAW_COST,
  LOTTERY_MAX_HISTORY,
  LUNAR_MAX_NAME_CHARS,
  RED_PACKET_MAX_AMOUNT,
  RED_PACKET_MAX_BOARD_PACKETS,
  RED_PACKET_MAX_COUNT,
  RED_PACKET_MAX_GREETING_CHARS,
  RED_PACKET_MIN_AMOUNT,
} from '../constants.ts'
import {
  PRIZE_TIERS,
  PRIZE_TOTAL_WEIGHT,
  RED_PACKET_GREETING_PRESETS,
  type PrizeTier,
  type RedPacketMode,
} from './festival.catalog.ts'
import {
  createEmptyFestivalPart,
  type FestivalBoard,
  type FestivalPart,
  type LotteryDrawRecord,
  type RedPacket,
  type RedPacketClaim,
} from './festival.dto.ts'

interface FestivalActor {
  uid: string
  name: string
  now: number
  coins: number | null
}

interface LotteryOutcome {
  board: FestivalBoard
  part: FestivalPart
  farmDelta: number
  record: LotteryDrawRecord
  tier: PrizeTier
}

interface SendRedPacketInput {
  mode: RedPacketMode
  totalAmount: number
  totalCount: number
  greeting: string
}

interface SendRedPacketOutcome {
  board: FestivalBoard
  part: FestivalPart
  farmDelta: number
  packet: RedPacket
}

interface ClaimRedPacketOutcome {
  board: FestivalBoard
  part: FestivalPart
  farmDelta: number
  claim: RedPacketClaim
  packet: RedPacket
}

interface ReclaimRedPacketOutcome {
  board: FestivalBoard
  part: FestivalPart
  farmDelta: number
  refund: number
}

const hashSeed = (seed: string): number => {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const normalizeDisplayName = (name: string): string => {
  const cleaned = name.replace(/\s+/g, ' ').trim()
  return (cleaned || '同事').slice(0, LUNAR_MAX_NAME_CHARS)
}

const normalizeGreeting = (raw: string): string => {
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  return (cleaned || RED_PACKET_GREETING_PRESETS[0]).slice(0, RED_PACKET_MAX_GREETING_CHARS)
}

const requireFarmCoins = (coins: number | null, needed: number): number => {
  if (coins === null) {
    throw new Error('請先進入一次「QQ 農場」領取起始金幣，再返嚟參加新春活動。')
  }
  if (coins < needed) {
    throw new Error(
      `金幣不足！需要 ${needed.toLocaleString()} 金幣，目前餘額 ${coins.toLocaleString()} 金幣。`,
    )
  }
  return coins
}

const pickPrizeTier = (roll: number): PrizeTier => {
  const clamped = ((roll % PRIZE_TOTAL_WEIGHT) + PRIZE_TOTAL_WEIGHT) % PRIZE_TOTAL_WEIGHT
  let cursor = 0
  for (const tier of PRIZE_TIERS) {
    cursor += tier.weight
    if (clamped < cursor) return tier
  }
  return PRIZE_TIERS[PRIZE_TIERS.length - 1]
}

const applyLotteryDraw = (
  board: FestivalBoard,
  currentPart: FestivalPart | null,
  actor: FestivalActor,
): LotteryOutcome => {
  requireFarmCoins(actor.coins, LOTTERY_DRAW_COST)
  const poolBeforeDraw = board.lotteryPool + LOTTERY_DRAW_COST
  const seed = `lottery:${actor.uid}:${board.totalDraws}:${actor.now}:${board.lotteryPool}`
  const tier = pickPrizeTier(hashSeed(seed))
  const payout = Math.min(poolBeforeDraw, tier.payout)
  const nextPool = poolBeforeDraw - payout
  const farmDelta = payout - LOTTERY_DRAW_COST
  const nextDraws = board.totalDraws + 1
  const record: LotteryDrawRecord = {
    id: `draw-${nextDraws}-${actor.uid.slice(0, 8)}`,
    uid: actor.uid,
    name: normalizeDisplayName(actor.name),
    tierId: tier.id,
    payout,
    createdAt: Math.max(0, Math.floor(actor.now)),
  }
  const basePart = currentPart ?? createEmptyFestivalPart()
  const part: FestivalPart = {
    ...basePart,
    draws: basePart.draws + 1,
    totalSpent: basePart.totalSpent + LOTTERY_DRAW_COST,
    totalWon: basePart.totalWon + payout,
    bestWin: Math.max(basePart.bestWin, payout),
  }
  return {
    board: {
      ...board,
      lotteryPool: nextPool,
      totalDraws: nextDraws,
      recentDraws: [record, ...board.recentDraws].slice(0, LOTTERY_MAX_HISTORY),
    },
    part,
    farmDelta,
    record,
    tier,
  }
}

const pruneCompletedPackets = (packets: readonly RedPacket[]): RedPacket[] => {
  if (packets.length < RED_PACKET_MAX_BOARD_PACKETS) return [...packets]
  const next = [...packets]
  for (let index = next.length - 1; index >= 0; index -= 1) {
    const candidate = next[index]
    if (candidate && (candidate.reclaimed || candidate.remainingCount === 0)) {
      next.splice(index, 1)
      if (next.length < RED_PACKET_MAX_BOARD_PACKETS) return next
    }
  }
  throw new Error('場上未搶完嘅紅包已滿（24 封），請等同事搶完再派！')
}

const applySendRedPacket = (
  board: FestivalBoard,
  currentPart: FestivalPart | null,
  actor: FestivalActor,
  input: SendRedPacketInput,
): SendRedPacketOutcome => {
  if (
    !Number.isSafeInteger(input.totalAmount) ||
    input.totalAmount < RED_PACKET_MIN_AMOUNT ||
    input.totalAmount > RED_PACKET_MAX_AMOUNT
  ) {
    throw new Error(
      `紅包總金額須為 ${RED_PACKET_MIN_AMOUNT.toLocaleString()} 至 ${RED_PACKET_MAX_AMOUNT.toLocaleString()} 金幣。`,
    )
  }
  if (
    !Number.isSafeInteger(input.totalCount) ||
    input.totalCount < 1 ||
    input.totalCount > RED_PACKET_MAX_COUNT
  ) {
    throw new Error(`紅包數量須為 1 至 ${RED_PACKET_MAX_COUNT} 封。`)
  }
  if (input.totalAmount < input.totalCount) {
    throw new Error('總金額至少要大於或等於紅包封數，確保每封至少 1 金幣。')
  }
  requireFarmCoins(actor.coins, input.totalAmount)
  const trimmedPackets = pruneCompletedPackets(board.redPackets)
  const packet: RedPacket = {
    id: `rp-${board.nextPacketSeq}`,
    senderUid: actor.uid,
    senderName: normalizeDisplayName(actor.name),
    mode: input.mode,
    totalAmount: input.totalAmount,
    totalCount: input.totalCount,
    remainingAmount: input.totalAmount,
    remainingCount: input.totalCount,
    greeting: normalizeGreeting(input.greeting),
    createdAt: Math.max(0, Math.floor(actor.now)),
    claims: [],
    reclaimed: false,
  }
  const basePart = currentPart ?? createEmptyFestivalPart()
  const part: FestivalPart = {
    ...basePart,
    packetsSent: basePart.packetsSent + 1,
    coinsSent: basePart.coinsSent + input.totalAmount,
  }
  return {
    board: {
      ...board,
      nextPacketSeq: board.nextPacketSeq + 1,
      redPackets: [packet, ...trimmedPackets],
    },
    part,
    farmDelta: -input.totalAmount,
    packet,
  }
}

const computePacketShare = (packet: RedPacket, actor: FestivalActor): number => {
  if (packet.remainingCount <= 1) return packet.remainingAmount
  if (packet.mode === 'equal') {
    return Math.max(1, Math.floor(packet.remainingAmount / packet.remainingCount))
  }
  const maxSafe = packet.remainingAmount - (packet.remainingCount - 1)
  const doubleAvg = Math.max(1, Math.floor((packet.remainingAmount / packet.remainingCount) * 2))
  const upper = Math.min(maxSafe, doubleAvg)
  const seed = `claim:${packet.id}:${packet.claims.length}:${actor.uid}:${actor.now}`
  return 1 + (hashSeed(seed) % upper)
}

const applyClaimRedPacket = (
  board: FestivalBoard,
  currentPart: FestivalPart | null,
  actor: FestivalActor,
  packetId: string,
): ClaimRedPacketOutcome => {
  if (actor.coins === null) {
    throw new Error('請先進入一次「QQ 農場」啟用金幣錢包，先可以搶紅包！')
  }
  const index = board.redPackets.findIndex((item) => item.id === packetId)
  if (index < 0) throw new Error('搵唔到呢封紅包。')
  const packet = board.redPackets[index]
  if (packet.reclaimed) throw new Error('呢封紅包已經被發包人收回。')
  if (packet.remainingCount <= 0 || packet.remainingAmount <= 0) {
    throw new Error('慢咗一步，呢封紅包已經被搶光喇！')
  }
  if (packet.claims.some((entry) => entry.uid === actor.uid)) {
    throw new Error('你已經搶過呢封紅包喇！')
  }
  const amount = computePacketShare(packet, actor)
  const claim: RedPacketClaim = {
    uid: actor.uid,
    name: normalizeDisplayName(actor.name),
    amount,
    claimedAt: Math.max(0, Math.floor(actor.now)),
  }
  const updated: RedPacket = {
    ...packet,
    remainingAmount: packet.remainingAmount - amount,
    remainingCount: packet.remainingCount - 1,
    claims: [...packet.claims, claim],
  }
  const redPackets = board.redPackets.map((item, idx) => (idx === index ? updated : item))
  const basePart = currentPart ?? createEmptyFestivalPart()
  const part: FestivalPart = {
    ...basePart,
    packetsClaimed: basePart.packetsClaimed + 1,
    coinsReceived: basePart.coinsReceived + amount,
  }
  return {
    board: { ...board, redPackets },
    part,
    farmDelta: amount,
    claim,
    packet: updated,
  }
}

const applyReclaimRedPacket = (
  board: FestivalBoard,
  currentPart: FestivalPart | null,
  actor: FestivalActor,
  packetId: string,
): ReclaimRedPacketOutcome => {
  if (actor.coins === null) {
    throw new Error('請先進入一次「QQ 農場」啟用金幣錢包。')
  }
  const index = board.redPackets.findIndex((item) => item.id === packetId)
  if (index < 0) throw new Error('搵唔到呢封紅包。')
  const packet = board.redPackets[index]
  if (packet.senderUid !== actor.uid) throw new Error('只有發紅包嘅人先可以收回餘額。')
  if (packet.reclaimed || packet.remainingAmount <= 0) {
    throw new Error('呢封紅包冇未領取嘅餘額。')
  }
  const refund = packet.remainingAmount
  const updated: RedPacket = {
    ...packet,
    remainingAmount: 0,
    remainingCount: 0,
    reclaimed: true,
  }
  const redPackets = board.redPackets.map((item, idx) => (idx === index ? updated : item))
  return {
    board: { ...board, redPackets },
    part: currentPart ?? createEmptyFestivalPart(),
    farmDelta: refund,
    refund,
  }
}

const luckiestClaimUid = (packet: RedPacket): string | null => {
  if (packet.reclaimed || packet.remainingCount > 0 || packet.claims.length < 2) return null
  let best = packet.claims[0]
  for (const claim of packet.claims) {
    if (claim.amount > best.amount) best = claim
  }
  return best.uid
}

export {
  applyClaimRedPacket,
  applyLotteryDraw,
  applyReclaimRedPacket,
  applySendRedPacket,
  hashSeed,
  luckiestClaimUid,
  pickPrizeTier,
}
export type {
  ClaimRedPacketOutcome,
  FestivalActor,
  LotteryOutcome,
  ReclaimRedPacketOutcome,
  SendRedPacketInput,
  SendRedPacketOutcome,
}
