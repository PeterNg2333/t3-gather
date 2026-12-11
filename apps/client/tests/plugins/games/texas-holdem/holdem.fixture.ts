import {
  createKey,
  createPermutation,
  type RandomBytes,
} from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'
import {
  pendingStep,
  revealHole,
  shuffleDeck,
  unlockCards,
} from '@/plugins/games/texas-holdem/model/crypto.reducer.ts'
import {
  openTable,
  sitDown,
  startHand,
  type Actor,
} from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'

const seededRandom = (seed: number): RandomBytes => {
  let state = seed >>> 0 || 1
  return (length) => {
    const bytes = new Uint8Array(length)
    for (let index = 0; index < length; index += 1) {
      state ^= state << 13
      state ^= state >>> 17
      state ^= state << 5
      bytes[index] = state & 0xff
    }
    return bytes
  }
}

const REAL_CRYPTO_BUDGET = { timeout: 30_000 }

const actor = (uid: string, now = 1_000): Actor => ({ uid, name: uid.toUpperCase(), now })

const seatedTable = (stacks: Record<string, number>, now = 1_000): TableState => {
  const uids = Object.keys(stacks)
  let table = openTable(null, { name: 'Test', blinds: { small: 5, big: 10 } }, actor(uids[0], now))
  uids.forEach((uid, seat) => {
    table = sitDown(table, { seat, buyIn: 1_000 }, actor(uid, now))
  })
  return {
    ...table,
    seats: table.seats.map((seat) => (seat ? { ...seat, stack: stacks[seat.uid] } : seat)),
  }
}

class KeyRing {
  private readonly keys = new Map<string, bigint>()
  constructor(private readonly random: RandomBytes) {}
  key(uid: string, handNo: number) {
    const id = `${uid}:${handNo}`
    const existing = this.keys.get(id)
    if (existing) return existing
    const created = createKey(this.random)
    this.keys.set(id, created)
    return created
  }
}

const runCrypto = (start: TableState, ring: KeyRing, random: RandomBytes, now = 2_000) => {
  let table = start
  for (let guard = 0; guard < 200; guard += 1) {
    const hand = table.hand
    if (!hand) return table
    const next = hand.players.find((player) => pendingStep(table, player.uid))
    if (!next) return table
    const step = pendingStep(table, next.uid)
    const key = ring.key(next.uid, hand.no)
    const who = actor(next.uid, now)
    if (step === 'shuffle') table = shuffleDeck(table, who, key, createPermutation(52, random))
    else if (step === 'unlock') table = unlockCards(table, who, key)
    else table = revealHole(table, who, key)
  }
  throw new Error('Crypto steps did not settle.')
}

const dealHand = (table: TableState, ring: KeyRing, random: RandomBytes, now = 2_000) =>
  runCrypto(startHand(table, actor(table.hostUid ?? '', now), true), ring, random, now)

const totalChips = (table: TableState) =>
  table.seats.reduce((total, seat) => total + (seat?.stack ?? 0), 0) +
  (table.hand && table.hand.phase !== 'done'
    ? table.hand.players.reduce((total, player) => total + player.committed, 0)
    : 0)

export {
  KeyRing,
  REAL_CRYPTO_BUDGET,
  actor,
  dealHand,
  runCrypto,
  seatedTable,
  seededRandom,
  totalChips,
}
