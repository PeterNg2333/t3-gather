import * as z from 'zod/mini'
import {
  CARD_MEMO_PREFIX,
  DECK_SIZE,
  HISTORY_LIMITS,
  HOLE_SIZE,
} from '@/plugins/games/texas-holdem/model/constants.ts'
import type { StorageLike } from './key-store.helper.ts'

type MyCards = Record<string, number[]>

interface CardMemo {
  read(tableId: string, openedAt: number): MyCards
  remember(tableId: string, openedAt: number, handNo: number, cards: number[]): MyCards
}

const memoSchema = z.object({
  openedAt: z.int(),
  hands: z.record(
    z.string(),
    z.array(z.int().check(z.gte(0), z.lt(DECK_SIZE))).check(z.length(HOLE_SIZE)),
  ),
})

const createCardMemo = (storage: StorageLike | null): CardMemo => {
  const memory = new Map<string, { openedAt: number; hands: MyCards }>()
  const load = (tableId: string, openedAt: number): MyCards => {
    const cached = memory.get(tableId)
    if (cached) return cached.openedAt === openedAt ? cached.hands : {}
    try {
      const parsed = z.safeParse(
        memoSchema,
        JSON.parse(storage?.getItem(CARD_MEMO_PREFIX + tableId) ?? 'null'),
      )
      if (parsed.success) memory.set(tableId, parsed.data)
      return parsed.success && parsed.data.openedAt === openedAt ? parsed.data.hands : {}
    } catch {
      return {}
    }
  }
  const remember = (tableId: string, openedAt: number, handNo: number, cards: number[]) => {
    const current = load(tableId, openedAt)
    if (current[handNo]) return current
    const kept = Object.keys(current)
      .map(Number)
      .filter((no) => no > handNo - HISTORY_LIMITS.hands)
    const hands: MyCards = Object.fromEntries(kept.map((no) => [no, current[no]]))
    hands[handNo] = [...cards]
    memory.set(tableId, { openedAt, hands })
    try {
      storage?.setItem(CARD_MEMO_PREFIX + tableId, JSON.stringify({ openedAt, hands }))
    } catch {
      return hands
    }
    return hands
  }
  return { read: load, remember }
}

export { createCardMemo }
export type { CardMemo, MyCards }
