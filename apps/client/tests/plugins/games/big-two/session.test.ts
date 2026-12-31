import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameRoom, User } from '@/kernel/sdk.ts'
import { DIAMOND3 } from '@/plugins/games/big-two/model/cards.catalog.ts'
import { BIG_TWO_PLUGIN_ID, TIMING } from '@/plugins/games/big-two/model/constants.ts'
import type { RandomBytes } from '@/plugins/games/big-two/model/deck-lock.helper.ts'
import { locksDone, readHand } from '@/plugins/games/big-two/model/game.reducer.ts'
import { legalPlays } from '@/plugins/games/big-two/model/rules.helper.ts'
import {
  hasOpenGame,
  isActive,
  tableReserves,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { isWeakHand } from '@/plugins/games/big-two/model/weak-hand.reducer.ts'
import { createKeyStore, type KeyStore } from '@/plugins/games/big-two/session/key-store.helper.ts'
import {
  TableSession,
  type PresenceEntry,
  type PresenceSource,
  type TableView,
} from '@/plugins/games/big-two/session/table-session.service.ts'
import { seatedTable, seededRandom } from './big-two.fixture.ts'

const UIDS = ['alice', 'bob', 'cara', 'dan']

class SharedRoom {
  state: unknown = null
  writes = 0
  clock = 10_000
  private readonly listeners = new Set<(state: unknown) => void>()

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
        this.notify()
      },
    }
  }

  notify() {
    const snapshot = this.state
    queueMicrotask(() => this.listeners.forEach((listener) => listener(snapshot)))
  }
}

class FakePresence implements PresenceSource {
  private readonly listeners = new Set<() => void>()
  entries: PresenceEntry[] = UIDS.map((uid) => ({
    uid,
    online: true,
    location: { area: 'game', gameId: BIG_TWO_PLUGIN_ID },
  }))

  get() {
    return this.entries
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setOnline(uid: string, online: boolean) {
    this.entries = this.entries.map((entry) => (entry.uid === uid ? { ...entry, online } : entry))
    this.notify()
  }

  notify() {
    this.listeners.forEach((listener) => listener())
  }
}

interface Joined {
  session: TableSession
  keys: KeyStore
  latest: () => TableView
  views: TableView[]
}

const join = (
  room: SharedRoom,
  uid: string,
  seed: number,
  presence?: PresenceSource,
  keys?: KeyStore,
  random: (seed: number) => RandomBytes = seededRandom,
): Joined => {
  const views: TableView[] = []
  const store = keys ?? createKeyStore(seededRandom(seed), null)
  const session = new TableSession(
    room.as(uid),
    {
      tableId: 'table-1',
      uid,
      name: uid,
      now: () => room.clock,
      keys: store,
      random: random(seed + 100),
      presence,
    },
    (view) => views.push(view),
  )
  return { session, keys: store, latest: () => views[views.length - 1], views }
}

const table = (room: SharedRoom) => room.state as TableState

const settle = async (rounds = 500) => {
  for (let round = 0; round < rounds; round += 1) await Promise.resolve()
}

const advanceTo = async (room: SharedRoom, target: number) => {
  const delta = Math.max(0, target - room.clock)
  room.clock = target
  await vi.advanceTimersByTimeAsync(delta)
  await settle()
}

const seated = (stacks?: Record<string, number>) =>
  seatedTable(stacks ?? Object.fromEntries(UIDS.map((uid) => [uid, 5_200])), 10_000)

const joinAll = (room: SharedRoom, presence?: PresenceSource) => {
  const joined = new Map(UIDS.map((uid, index) => [uid, join(room, uid, index + 11, presence)]))
  return joined
}

const disposeAll = (joined: Map<string, Joined>) => {
  joined.forEach((player) => player.session.dispose())
}

describe('big two table session', { timeout: 20_000 }, () => {
  afterEach(() => vi.useRealTimers())

  it('locks, shuffles, and deals automatically so each player sees only their own 13 cards', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    const live = table(room)
    expect(live.game?.phase).toBe('play')
    expect(
      locksDone(
        live.game ??
          (() => {
            throw new Error('No game')
          })(),
      ),
    ).toBe(true)
    for (const uid of UIDS) {
      const hand = joined.get(uid)?.latest().myHand
      expect(hand).toHaveLength(13)
    }
    const allCards = UIDS.flatMap(
      (uid) =>
        joined
          .get(uid)
          ?.latest()
          .myHand?.map((entry) => entry.card) ?? [],
    )
    expect(new Set(allCards).size).toBe(52)
    const leader = UIDS[live.game?.toAct ?? -1]
    expect(
      joined
        .get(leader)
        ?.latest()
        .myHand?.some((entry) => entry.card === DIAMOND3),
    ).toBe(true)
    disposeAll(joined)
  })

  it('redeals a weak hand automatically before anyone can play', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    let rigged = true
    const rig = (seed: number): RandomBytes => {
      const random = seededRandom(seed)
      return (length) => (rigged && length === 4 ? new Uint8Array(4) : random(length))
    }
    const phases: string[] = []
    room.as('watcher').subscribe(
      (value) => {
        const game = (value as TableState | null)?.game
        if (!game) return
        phases.push(`${game.no}:${game.phase}`)
        if (game.redealOf) rigged = false
      },
      () => undefined,
    )
    const joined = new Map(
      UIDS.map((uid, index) => [uid, join(room, uid, index + 11, undefined, undefined, rig)]),
    )
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(3_000)
    const live = table(room)
    expect(live.game?.phase).toBe('play')
    expect(live.gameNo).toBeGreaterThan(1)
    expect(phases).not.toContain('1:play')
    expect(live.log.some((line) => line.includes('雙公無煙Dee'))).toBe(true)
    expect(live.seats.map((seat) => seat?.stack)).toEqual([5_200, 5_200, 5_200, 5_200])
    for (const player of joined.values()) {
      const cards = player.latest().myHand?.map((entry) => entry.card) ?? []
      expect(cards).toHaveLength(13)
      expect(isWeakHand(cards)).toBe(false)
      expect(player.latest().error).toBe('')
    }
    disposeAll(joined)
  })

  it('shows no card key error to a spectator while cards are dealt and checked', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const joined = joinAll(room)
    const watcher = join(room, 'erin', 99)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(3_000)
    expect(table(room).game?.phase).toBe('play')
    expect(watcher.views.every((view) => view.error === '')).toBe(true)
    watcher.session.dispose()
    disposeAll(joined)
  })

  it('does not pause at 9 seconds of absence and pauses after 11 seconds, resuming with the stored turn time', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    expect(table(room).game?.phase).toBe('play')
    const deadline = table(room).game?.deadline ?? 0
    const bob = joined.get('bob')
    if (!bob) throw new Error('No bob')
    bob.session.dispose()
    joined.delete('bob')
    const dropAt = room.clock
    presence.setOnline('bob', false)
    await settle()
    await advanceTo(room, dropAt + 9_000)
    expect(table(room).pause).toBeNull()
    await advanceTo(room, dropAt + 11_000)
    const paused = table(room)
    expect(paused.pause?.dropped).toEqual(['bob'])
    expect(paused.pause?.cause).toBe('presence')
    expect(paused.pause?.turnLeftMs).toBe(deadline - (paused.pause?.since ?? 0))
    const pause = paused.pause
    if (!pause) throw new Error('No pause')
    await advanceTo(room, pause.since + TIMING.reconnectMs - 1_000)
    expect(table(room).pause).not.toBeNull()
    presence.setOnline('bob', true)
    const back = join(room, 'bob', 12, presence, bob.keys)
    joined.set('bob', back)
    await settle(800)
    const resumed = table(room)
    expect(resumed.pause).toBeNull()
    expect(resumed.game?.deadline).toBe(pause.since + TIMING.reconnectMs - 1_000 + pause.turnLeftMs)
    disposeAll(joined)
  })

  it('restores stacksBefore and ends the room with unclaimed stacks when the dropped player does not return', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    table(room).seats.forEach((seat) => {
      if (seat) seat.stack = 9_000
    })
    room.notify()
    await settle()
    const bob = joined.get('bob')
    if (!bob) throw new Error('No bob')
    bob.session.dispose()
    joined.delete('bob')
    presence.setOnline('bob', false)
    await settle()
    const dropAt = room.clock
    await advanceTo(room, dropAt + TIMING.graceMs + 1_000)
    const pause = table(room).pause
    if (!pause) throw new Error('No pause')
    expect(pause.resumeBy).toBe(pause.since + TIMING.reconnectMs)
    await advanceTo(room, pause.resumeBy - 1_000)
    expect(table(room).pause).not.toBeNull()
    await advanceTo(room, pause.resumeBy)
    const ended = table(room)
    expect(ended.hostUid).toBeNull()
    expect(ended.seats.every((seat) => seat === null)).toBe(true)
    expect(ended.game).toBeNull()
    expect(ended.pause).toBeNull()
    expect(ended.unclaimed).toEqual(
      UIDS.map((uid) => ({ uid, name: uid.toUpperCase(), amount: 5_200 })),
    )
    expect(tableReserves(ended)).toBe(20_800)
    disposeAll(joined)
  })

  it('keeps the earliest resumeBy when two players drop and requires both to return', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    const bob = joined.get('bob')
    const cara = joined.get('cara')
    if (!bob || !cara) throw new Error('Missing player')
    bob.session.dispose()
    joined.delete('bob')
    presence.setOnline('bob', false)
    await settle()
    await advanceTo(room, room.clock + TIMING.graceMs + 1_000)
    const first = table(room).pause
    if (!first) throw new Error('No pause')
    await advanceTo(room, room.clock + 9_000)
    cara.session.dispose()
    joined.delete('cara')
    presence.setOnline('cara', false)
    await settle()
    await advanceTo(room, room.clock + TIMING.graceMs + 1_000)
    const merged = table(room).pause
    expect(merged?.dropped).toEqual(['bob', 'cara'])
    expect(merged?.resumeBy).toBe(first.resumeBy)
    await advanceTo(room, first.since + 70_000)
    presence.setOnline('bob', true)
    const back = join(room, 'bob', 12, presence, bob.keys)
    await settle(800)
    const oneBack = table(room).pause
    expect(oneBack?.dropped).toEqual(['cara'])
    expect(oneBack?.resumeBy).toBe(first.resumeBy)
    await advanceTo(room, first.resumeBy)
    expect(table(room).hostUid).toBeNull()
    expect(table(room).unclaimed).toHaveLength(4)
    back.session.dispose()
    disposeAll(joined)
  })

  it('pauses with cause idle after the idle condition is set and only resumes manually', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    const game = table(room).game
    if (!game || game.toAct === null) throw new Error('No turn')
    const uid = game.players[game.toAct].uid
    game.players[game.toAct].autoMoves = 3
    room.notify()
    await settle()
    const paused = table(room)
    expect(paused.pause?.cause).toBe('idle')
    expect(paused.pause?.dropped).toEqual([uid])
    presence.notify()
    await settle()
    expect(table(room).pause?.cause).toBe('idle')
    await joined.get(uid)?.session.resume()
    await settle()
    const resumed = table(room)
    expect(resumed.pause).toBeNull()
    expect(resumed.game?.players.find((player) => player.uid === uid)?.autoMoves).toBe(0)
    disposeAll(joined)
  })

  it('makes an automatic move at the turn deadline and passes on later turns', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    const live = table(room).game
    if (!live || live.toAct === null) throw new Error('No game')
    const leaderUid = live.players[live.toAct].uid
    const nextUid = live.players[(live.toAct + 1) % 4].uid
    await advanceTo(room, live.deadline)
    const played = table(room).game
    expect(played?.plays).toHaveLength(1)
    expect(played?.plays[0]).toMatchObject({ uid: leaderUid, cards: [DIAMOND3] })
    expect(played?.players.find((player) => player.uid === leaderUid)?.cardCount).toBe(12)
    expect(played?.players[played.toAct ?? 0].uid).toBe(nextUid)
    if (!played) throw new Error('No game')
    await advanceTo(room, played.deadline)
    const passed = table(room).game
    expect(passed?.plays).toHaveLength(2)
    expect(passed?.plays[1]).toMatchObject({ uid: nextUid, cards: null })
    expect(passed?.passesInRow).toBe(1)
    disposeAll(joined)
  })

  it('lets players play and pass through the room with their own key', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    const game = table(room).game
    if (!game || game.toAct === null) throw new Error('No game')
    const leader = game.players[game.toAct].uid
    const leaderJoin = joined.get(leader)
    const otherUid = game.players[(game.toAct + 1) % 4].uid
    const otherJoin = joined.get(otherUid)
    if (!leaderJoin || !otherJoin) throw new Error('Missing session')
    const writes = room.writes
    const otherCard = otherJoin.latest().myHand?.[0].card
    if (otherCard === undefined) throw new Error('No card')
    await otherJoin.session.play([otherCard])
    await settle()
    expect(room.writes).toBe(writes)
    expect(otherJoin.latest().error ?? '').toBe('')
    const held = new Set(leaderJoin.latest().myHand?.map((entry) => entry.card) ?? [])
    const missing = Array.from({ length: 52 }, (_, card) => card).find((card) => !held.has(card))
    if (missing === undefined) throw new Error('No missing card')
    await leaderJoin.session.play([missing])
    await settle()
    expect(room.writes).toBe(writes)
    expect(leaderJoin.latest().error).toMatch(/手上冇呢啲牌/)
    await leaderJoin.session.play([DIAMOND3])
    await settle()
    expect(table(room).game?.plays).toHaveLength(1)
    expect(table(room).game?.plays[0].cards).toEqual([DIAMOND3])
    expect(leaderJoin.latest().myHand).toHaveLength(12)
    await otherJoin.session.pass()
    await settle()
    expect(table(room).game?.plays).toHaveLength(2)
    expect(table(room).game?.passesInRow).toBe(1)
    disposeAll(joined)
  })

  it(
    'finishes a full game through four sessions with legal plays and keeps the total stack',
    { timeout: 60_000 },
    async () => {
      vi.useFakeTimers()
      const room = new SharedRoom()
      room.state = seated()
      const presence = new FakePresence()
      const joined = joinAll(room, presence)
      await settle()
      await joined.get('alice')?.session.startGame()
      await settle(800)
      const initialTotal = tableReserves(table(room))
      for (let step = 0; step < 800; step += 1) {
        const current = table(room)
        const game = current.game
        if (!game || game.phase === 'done') break
        if (game.phase !== 'play' || game.toAct === null) {
          await settle(100)
          continue
        }
        const uid = game.players[game.toAct].uid
        const turn = joined.get(uid)
        if (!turn) throw new Error(`Missing session for ${uid}`)
        const hand = turn.latest().myHand?.map((entry) => entry.card) ?? []
        const chosen = legalPlays(game, current.options, uid, hand)[0]
        const before = game.plays.length
        if (chosen) await turn.session.play(chosen)
        else await turn.session.pass()
        await settle(200)
        const after = table(room).game
        if (after && after.phase === 'play' && after.no === game.no) {
          expect(after.plays.length).toBe(before + 1)
        }
      }
      const done = table(room)
      expect(done.game?.phase).toBe('done')
      expect(done.game?.results).toHaveLength(4)
      expect(done.game?.results.filter((result) => result.uid === done.game?.winner)).toHaveLength(
        1,
      )
      expect(done.game?.results.reduce((sum, result) => sum + result.coins, 0)).toBe(0)
      expect(done.history).toHaveLength(1)
      expect(done.history[0].winnerUid).toBe(done.game?.winner)
      expect(tableReserves(done)).toBe(initialTotal)
      disposeAll(joined)
    },
  )

  it('cancels the game when the crypto deadline passes and can auto-start the next game after results', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const alice = join(room, 'alice', 31)
    await settle()
    await alice.session.startGame()
    await settle(800)
    const shuffled = table(room).game
    expect(shuffled?.phase).toBe('shuffle')
    expect(shuffled?.shuffleTurn).toBe(1)
    if (!shuffled) throw new Error('No game')
    await advanceTo(room, shuffled.deadline)
    const voided = table(room)
    expect(voided.game?.phase).toBe('done')
    expect(voided.game?.summary).toMatch(/派牌超時/)
    expect(voided.seats.map((seat) => seat?.stack)).toEqual([5_200, 5_200, 5_200, 5_200])
    const endedAt = voided.game?.endedAt ?? 0
    await advanceTo(room, endedAt + TIMING.resultsMs - 1_000)
    expect(table(room).game?.no).toBe(1)
    await advanceTo(room, endedAt + TIMING.resultsMs)
    const restarted = table(room).game
    expect(restarted?.no).toBe(2)
    expect(restarted?.phase).toBe('shuffle')
    expect(restarted?.shuffleTurn).toBe(1)
    expect(table(room).history).toEqual([])
    alice.session.dispose()
  })

  it('lets the host end the room between games and moves all stacks to unclaimed', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const alice = join(room, 'alice', 41)
    const bob = join(room, 'bob', 42)
    await settle()
    await bob.session.endRoom()
    await settle()
    expect(isActive(table(room))).toBe(true)
    expect(bob.latest().error).toMatch(/枱主/)
    await alice.session.endRoom()
    await settle()
    const ended = table(room)
    expect(ended.hostUid).toBeNull()
    expect(ended.seats.every((seat) => seat === null)).toBe(true)
    expect(ended.unclaimed).toEqual(
      UIDS.map((uid) => ({ uid, name: uid.toUpperCase(), amount: 5_200 })),
    )
    expect(tableReserves(ended)).toBe(20_800)
    alice.session.dispose()
    bob.session.dispose()
  })

  it('pauses and then ends the room when a player drops between games', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    const bob = joined.get('bob')
    if (!bob) throw new Error('No bob')
    bob.session.dispose()
    joined.delete('bob')
    presence.setOnline('bob', false)
    await settle()
    const dropAt = room.clock
    await advanceTo(room, dropAt + TIMING.graceMs + 1_000)
    const paused = table(room)
    expect(paused.game).toBeNull()
    expect(paused.pause?.dropped).toEqual(['bob'])
    expect(paused.pause?.turnLeftMs).toBe(0)
    expect(hasOpenGame(paused)).toBe(false)
    const resumeBy = paused.pause?.resumeBy ?? 0
    await advanceTo(room, resumeBy)
    const ended = table(room)
    expect(ended.hostUid).toBeNull()
    expect(ended.unclaimed).toHaveLength(4)
    expect(ended.unclaimed.every((entry) => entry.amount === 5_200)).toBe(true)
    disposeAll(joined)
  })

  it('keeps the private hand decode after reload when the stored key matches the deal', async () => {
    vi.useFakeTimers()
    const room = new SharedRoom()
    room.state = seated()
    const presence = new FakePresence()
    const joined = joinAll(room, presence)
    await settle()
    await joined.get('alice')?.session.startGame()
    await settle(800)
    const game = table(room).game
    if (!game) throw new Error('No game')
    for (const uid of UIDS) {
      const original = joined.get(uid)
      if (!original) throw new Error('Missing player')
      const key = original.keys.get('table-1', game.no)
      expect(key).not.toBeNull()
      const hand = readHand(table(room), uid, key ?? 0n)
      expect(hand).toHaveLength(13)
      expect(hand?.map((entry) => entry.card)).toEqual(
        original.latest().myHand?.map((entry) => entry.card),
      )
    }
    disposeAll(joined)
  })
})
