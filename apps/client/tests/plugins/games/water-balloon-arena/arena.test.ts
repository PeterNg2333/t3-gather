import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  readFrame,
  readInput,
  readRoom,
  type Controls,
  type RoomState,
} from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { advance, createFrame } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'
import {
  BALLOON_MS,
  CONNECT_MS,
  CRATES,
  FRAME_MS,
  MATCH_MS,
  MAX_POWER,
  MOVE_MS,
  SPEED_STEP_MS,
  STARTER_CRATES,
  TRAP_MS,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'
import {
  createIdentity,
  seal,
  sharedKey,
  unseal,
} from '@/plugins/games/water-balloon-arena/session/peer.helper.ts'
import {
  changeRoom,
  type RoomAction,
} from '@/plugins/games/water-balloon-arena/model/room.reducer.ts'
import { COMPUTER_UID, planBot } from '@/plugins/games/water-balloon-arena/model/bot.helper.ts'
import { InputBuffer } from '@/plugins/games/water-balloon-arena/session/input.helper.ts'
import { PracticeSession } from '@/plugins/games/water-balloon-arena/session/practice-session.service.ts'
import type { ArenaFrame } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import { mirror, placeDrops } from '@/plugins/games/water-balloon-arena/model/drops.helper.ts'

const seats = ['a', 'b', 'c', 'd'].map((uid) => ({ uid, name: uid }))
const frame = () => createFrame(seats.slice(0, 2))
const act = (room: RoomState | null, uid: string, action: RoomAction, now = 1000) =>
  changeRoom(room, action, { uid, displayName: uid, now })

describe('real-time Water Balloon Arena', () => {
  it('lets both players move on the same frame and throttles held movement', () => {
    const state = frame()
    const held = new Map<string, Controls>([
      ['a', { direction: 'right', place: false }],
      ['b', { direction: 'left', place: false }],
    ])
    const moved = advance(state, 0, held)
    expect(moved.players.map(({ cell }) => cell)).toEqual([1, 61])
    expect(state.players.map(({ cell }) => cell)).toEqual([0, 62])
    expect(advance(moved, MOVE_MS - 1, held).players).toEqual(moved.players)
    expect(advance(moved, MOVE_MS, held).players).toEqual(moved.players)
    expect(advance(moved, -1, held).elapsed).toBe(0)
  })

  it('uses a timed fuse and expires traps even while nobody sends input', () => {
    const initial = advance(frame(), 0, new Map([['a', { direction: null, place: true }]]))
    expect(initial.balloons).toHaveLength(1)
    expect(advance(initial, BALLOON_MS - 1, new Map()).balloons).toHaveLength(1)
    const burst = advance(initial, BALLOON_MS, new Map())
    expect(burst.splashes).toEqual(expect.arrayContaining([0, 1, 2, 9, 18]))
    expect(burst.splashes).not.toContain(3)
    expect(burst.crates).not.toContain(2)
    expect(burst.pickups.map(({ cell }) => cell)).toContain(2)
    expect(burst.pickups).toEqual(burst.drops.filter(({ cell }) => cell === 2 || cell === 18))
    expect(advance(burst, BALLOON_MS + 1, new Map()).pickups).toEqual(burst.pickups)
    expect(burst.players[0].status).toBe('trapped')
    expect(advance(burst, BALLOON_MS + TRAP_MS, new Map()).result).toEqual({ winner: 1 })
  })

  it('supports rescues, opposing touches, chain bursts, and simultaneous knockouts', () => {
    const state = createFrame(seats)
    state.players[0] = { ...state.players[0], cell: 0, status: 'trapped', trappedUntil: TRAP_MS }
    state.players[1] = { ...state.players[1], cell: 2, status: 'trapped', trappedUntil: TRAP_MS }
    state.players[2] = { ...state.players[2], cell: 1 }
    const touched = advance(state, 10, new Map())
    expect(touched.players[0].status).toBe('ready')
    expect(touched.players[1].status).toBe('out')

    const duel = frame()
    duel.crates = []
    duel.balloons = [
      { uid: 'a', cell: 1, burstsAt: 1, range: 2 },
      { uid: 'b', cell: 3, burstsAt: 9, range: 3 },
    ]
    const chain = advance(duel, 1, new Map())
    expect(chain.balloons).toEqual([])
    expect(chain.splashes).toEqual(expect.arrayContaining([1, 3, 6]))
    expect(chain.splashes).not.toContain(10)
    expect(advance(duel, 1, new Map(), new Set(['a', 'b'])).result).toEqual({ winner: null })
  })

  it('picks up capacity on contact, lets players place more balloons, and leaves capped pickups on the map', () => {
    const state = frame()
    state.pickups = [{ cell: 1, kind: 'capacity' }]
    const first = advance(state, 0, new Map([['a', { direction: 'right', place: true }]]))
    expect(state.pickups).toHaveLength(1)
    expect(first.pickups).toEqual([])
    expect(first.players[0].power.capacity).toBe(2)
    const second = advance(first, MOVE_MS, new Map([['a', { direction: 'left', place: true }]]))
    expect(second.balloons.map(({ cell }) => cell)).toEqual([1, 0])
    expect(
      advance(second, MOVE_MS + 1, new Map([['a', { direction: null, place: true }]])).balloons,
    ).toHaveLength(2)

    const capped = frame()
    capped.players[0].power.capacity = MAX_POWER.capacity
    capped.pickups = [{ cell: 0, kind: 'capacity' }]
    expect(advance(capped, 0, new Map())).toMatchObject({ pickups: capped.pickups })
  })

  it('speeds up movement and fixes a balloon’s blast range when it is placed', () => {
    const state = frame()
    state.crates = []
    state.pickups = [
      { cell: 0, kind: 'range' },
      { cell: 1, kind: 'speed' },
    ]
    const placed = advance(state, 0, new Map([['a', { direction: null, place: true }]]))
    expect(placed.balloons[0].range).toBe(3)
    const right = new Map<string, Controls>([['a', { direction: 'right', place: false }]])
    const spedUp = advance(placed, 1, right)
    expect(spedUp.players[0].power.speed).toBe(2)
    const moved = advance(spedUp, 1 + MOVE_MS, right)
    expect(moved.players[0]).toMatchObject({ cell: 2, nextMoveAt: 1 + MOVE_MS * 2 - SPEED_STEP_MS })
    const burst = advance(moved, BALLOON_MS, new Map())
    expect(burst.splashes).toContain(3)
    expect(burst.splashes).not.toContain(4)
  })

  it('bounds match time, movement signals, and network snapshots', () => {
    const ended = advance(frame(), MATCH_MS + 1, new Map())
    expect(ended.elapsed).toBe(MATCH_MS)
    expect(ended.result).toEqual({ winner: null })
    expect(readFrame(JSON.stringify(ended))).toEqual(ended)
    expect(
      readFrame(
        JSON.stringify({
          ...ended,
          pickups: undefined,
          players: ended.players.map((player) => ({ ...player, power: undefined })),
        }),
      ),
    ).toEqual(ended)
    expect(readFrame(JSON.stringify({ ...ended, elapsed: -1 }))).toBeNull()
    expect(readFrame('x'.repeat(10_001))).toBeNull()
    expect(readInput('{"kind":"move","direction":"up"}')).toEqual({ kind: 'move', direction: 'up' })
    expect(readInput('{"kind":"move","direction":"diagonal"}')).toBeNull()
  })

  it('migrates the local turn-based room and restricts who can establish a match', () => {
    expect(readRoom({ version: 1 })).toBeNull()
    expect(() => readRoom({ version: 99 })).toThrow()
    const a = act(null, 'a', { kind: 'join' })
    const publicKey = 'x'.repeat(88)
    expect(() => act(a, 'a', { kind: 'prepare', round: 0, publicKey })).toThrow('two or four')
    const both = act(a, 'b', { kind: 'join' })
    const connecting = act(both, 'a', { kind: 'prepare', round: 0, publicKey })
    expect(() => act(connecting, 'b', { kind: 'play', round: 1 })).toThrow()
    expect(() =>
      act(connecting, 'b', { kind: 'cancel', round: 1 }, 1000 + CONNECT_MS - 1),
    ).toThrow()
    expect(
      act(connecting, 'b', { kind: 'cancel', round: 1 }, 1000 + CONNECT_MS).result?.aborted,
    ).toBe(true)
    const offered = act(connecting, 'b', {
      kind: 'offer',
      round: 1,
      publicKey,
      offer: 'x'.repeat(40),
    })
    const answered = act(offered, 'a', {
      kind: 'answer',
      round: 1,
      guest: 'b',
      answer: 'x'.repeat(40),
    })
    const playing = act(answered, 'a', { kind: 'play', round: 1 })
    expect(playing).toMatchObject({ phase: 'playing', publicKey: null, signals: [] })
    expect(readRoom(JSON.parse(JSON.stringify(playing)))).toEqual(playing)
    expect(act(playing, 'a', { kind: 'leave', round: 1 }).result?.aborted).toBe(true)
  })

  it('encrypts signaling so other team members cannot read connection descriptions', async () => {
    const [a, b, outsider] = await Promise.all([
      createIdentity(),
      createIdentity(),
      createIdentity(),
    ])
    const encrypted = await seal('test description', await sharedKey(a.secret, b.publicKey))
    await expect(unseal(encrypted, await sharedKey(b.secret, a.publicKey))).resolves.toBe(
      'test description',
    )
    await expect(unseal(encrypted, await sharedKey(outsider.secret, a.publicKey))).rejects.toThrow()
  })
})

describe('Water Balloon Arena computer opponent', () => {
  const practice = () =>
    createFrame([
      { uid: 'me', name: 'Me' },
      { uid: COMPUTER_UID, name: 'Computer' },
    ])

  it('runs away from a balloon that is about to burst', () => {
    const state = practice()
    const bot = state.players[1]
    const threatened = {
      ...state,
      balloons: [{ uid: 'me', cell: bot.cell, burstsAt: 500, range: 2 }],
    }
    expect(planBot(threatened).direction).not.toBeNull()
  })

  it('beats an idle player without trapping itself', () => {
    let state = practice()
    const input = new InputBuffer()
    for (let time = 0; time <= MATCH_MS && !state.result; time += 50) {
      const plan = time % 150 === 0 ? planBot(state) : null
      if (plan) input.record(COMPUTER_UID, { kind: 'move', direction: plan.direction })
      if (plan?.place) input.record(COMPUTER_UID, { kind: 'place' })
      state = advance(state, time, input.consume(state.players, time))
    }
    expect(state.result).toEqual({ winner: 1 })
    expect(state.players[1].status).toBe('ready')
  })
})

describe('Water Balloon Arena practice loop', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('ticks every frame, records input, and stops once the match has a result', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    const frames: ArenaFrame[] = []
    const session = new PracticeSession({ uid: 'me', name: 'Me' }, (next) => frames.push(next))
    session.start()
    expect(frames).toHaveLength(1)
    session.send({ kind: 'move', direction: 'right' })
    vi.advanceTimersByTime(FRAME_MS)
    expect(frames.at(-1)?.players[0].cell).toBe(1)
    vi.advanceTimersByTime(MATCH_MS)
    const finished = frames.length
    expect(frames.at(-1)?.result).not.toBeNull()
    session.send({ kind: 'place' })
    vi.advanceTimersByTime(FRAME_MS * 10)
    expect(frames).toHaveLength(finished)
  })

  it('stops sending frames after the player quits', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    const frames: ArenaFrame[] = []
    const session = new PracticeSession({ uid: 'me', name: 'Me' }, (next) => frames.push(next))
    session.start()
    session.stop()
    vi.advanceTimersByTime(FRAME_MS * 10)
    expect(frames).toHaveLength(1)
  })
})

describe('Water Balloon Arena power-up drops', () => {
  it('hides power-ups in random crates that mirror each side of the map', () => {
    const layouts = Array.from({ length: 20 }, (_, seed) => placeDrops(seed))
    for (const drops of layouts) {
      expect(drops).toHaveLength(10)
      const kinds = new Map(drops.map(({ cell, kind }) => [cell, kind]))
      for (const { cell, kind } of drops) {
        expect(CRATES).toContain(cell)
        expect(kinds.get(mirror(cell))).toBe(kind)
      }
      for (const cell of STARTER_CRATES) expect(kinds.has(cell)).toBe(true)
    }
    expect(placeDrops(7)).toEqual(placeDrops(7))
    expect(new Set(layouts.map((drops) => JSON.stringify(drops))).size).toBeGreaterThan(10)
  })
})
