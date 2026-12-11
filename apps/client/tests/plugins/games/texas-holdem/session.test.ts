import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameRoom, User } from '@/kernel/sdk.ts'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { createCardMemo } from '@/plugins/games/texas-holdem/session/card-memo.helper.ts'
import { createKeyStore } from '@/plugins/games/texas-holdem/session/key-store.helper.ts'
import {
  TableSession,
  type TableView,
} from '@/plugins/games/texas-holdem/session/table-session.service.ts'
import { REAL_CRYPTO_BUDGET, seatedTable, seededRandom } from './holdem.fixture.ts'

class SharedRoom {
  state: unknown = null
  writes = 0
  private readonly listeners = new Set<(state: unknown) => void>()
  clock = 10_000

  as(uid: string): GameRoom<unknown> {
    return {
      subscribe: (receive) => {
        this.listeners.add(receive)
        queueMicrotask(() => receive(this.state))
        return () => this.listeners.delete(receive)
      },
      transact: async (change) => {
        await Promise.resolve()
        const player: User = { uid, displayName: uid, avatar: { presetId: 'x' } }
        this.state = JSON.parse(JSON.stringify(change(this.state, { player, now: this.clock })))
        this.writes += 1
        const snapshot = this.state
        queueMicrotask(() => this.listeners.forEach((listener) => listener(snapshot)))
      },
    }
  }
}

const join = (room: SharedRoom, uid: string, seed: number) => {
  const views: TableView[] = []
  const session = new TableSession(
    room.as(uid),
    {
      tableId: 'table-1',
      uid,
      name: uid,
      now: () => room.clock,
      keys: createKeyStore(seededRandom(seed), null),
      memo: createCardMemo(null),
      random: seededRandom(seed + 100),
    },
    (view) => views.push(view),
  )
  return { session, latest: () => views[views.length - 1] }
}

const table = (room: SharedRoom) => room.state as TableState

const settle = async () => {
  for (let round = 0; round < 400; round += 1) await Promise.resolve()
}

describe('texas holdem table session', REAL_CRYPTO_BUDGET, () => {
  afterEach(() => vi.useRealTimers())

  it('locks, shuffles, and deals automatically so each player sees only their own cards', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seatedTable({ alice: 500, bob: 500, cara: 500 })
    const players = ['alice', 'bob', 'cara'].map((uid, index) => join(room, uid, index + 1))
    await settle()
    await players[0].session.deal()
    await settle()
    expect(table(room).hand?.phase).toBe('betting')
    for (const player of players) expect(player.latest().myCards).toHaveLength(2)
    const all = players.flatMap((player) => player.latest().myCards ?? [])
    expect(new Set(all).size).toBe(6)
    expect(table(room).hand?.players.every((player) => player.hole === null)).toBe(true)
    players.forEach((player) => player.session.dispose())
  })

  it('plays a hand to the end through player actions and conserves chips', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seatedTable({ alice: 500, bob: 500 })
    const players = new Map(['alice', 'bob'].map((uid, index) => [uid, join(room, uid, index + 7)]))
    await settle()
    await players.get('alice')?.session.deal()
    await settle()
    for (let turn = 0; turn < 12 && table(room).hand?.phase !== 'done'; turn += 1) {
      const hand = table(room).hand
      if (hand?.phase === 'betting' && hand.toAct !== null) {
        const actor = hand.players[hand.toAct]
        const kind = actor.bet === hand.currentBet ? 'check' : 'call'
        await players.get(actor.uid)?.session.act({ kind })
      }
      await settle()
    }
    const done = table(room)
    expect(done.hand?.phase).toBe('done')
    expect(done.hand?.board).toHaveLength(5)
    expect(done.seats.reduce((total, seat) => total + (seat?.stack ?? 0), 0)).toBe(1000)
    players.forEach((player) => player.session.dispose())
  })

  it('cancels a hand when a player never responds, then refunds the blinds', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seatedTable({ alice: 500, ghost: 500 })
    const alice = join(room, 'alice', 11)
    await settle()
    await alice.session.deal()
    await settle()
    expect(table(room).hand?.phase).toBe('shuffle')
    room.clock += 120_000
    await vi.advanceTimersByTimeAsync(130_000)
    await settle()
    const cancelled = table(room)
    expect(cancelled.hand?.phase).toBe('done')
    expect(cancelled.hand?.summary).toMatch(/GHOST did not respond/)
    expect(cancelled.seats[1]?.sittingOut).toBe(true)
    expect(cancelled.seats.map((seat) => seat?.stack)).toEqual([
      500,
      500,
      ...Array(6).fill(undefined),
    ])
    alice.session.dispose()
  })

  it('shows an error instead of acting when it is not my turn', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seatedTable({ alice: 500, bob: 500 })
    const alice = join(room, 'alice', 21)
    const bob = join(room, 'bob', 22)
    await settle()
    await alice.session.deal()
    await settle()
    const writes = room.writes
    const hand = table(room).hand
    const waiting = hand?.players.find((_, index) => index !== hand.toAct)?.uid
    await (waiting === 'alice' ? alice : bob).session.act({ kind: 'call' })
    expect(room.writes).toBe(writes)
    alice.session.dispose()
    bob.session.dispose()
  })
})
