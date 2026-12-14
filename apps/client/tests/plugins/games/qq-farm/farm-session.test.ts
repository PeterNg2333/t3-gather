import { afterEach, expect, test, vi } from 'vitest'
import { createEventBus, readableOf } from '@/kernel/sdk.ts'
import type {
  GameRoom,
  KernelEvents,
  User,
  RoomChange,
  RoomView,
  PartitionedRoom,
} from '@/kernel/sdk.ts'
import type { FarmRuntime } from '@/plugins/games/qq-farm/farm.sync.ts'
import type { FarmBoard, FarmPart } from '@/plugins/games/qq-farm/model/sync.dto.ts'
import {
  farmBoardFromLegacy,
  hydrateFarmPart,
  splitFarmPart,
} from '@/plugins/games/qq-farm/model/sync.helper.ts'
import { FARM_TOKEN_IDS } from '@/plugins/games/qq-farm/model/tokens.catalog.ts'
import { friendsFor } from '@/plugins/games/qq-farm/overlay/friend-rail.helper.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmSession } from '@/plugins/games/qq-farm/scene/farm-session.service.ts'
import { alice, bob, carol, seedRoomWithPlayers } from './farm.fixture.ts'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'

const player: User = { uid: 'alice', displayName: 'Alice', avatar: { presetId: 'default' } }

afterEach(() => vi.useRealTimers())

const setupSession = (
  options: {
    deferUpdates?: boolean
    initialState?: FarmRoomState
    ownerId?: string
    entryCount?: number
  } = {},
) => {
  let now = 1_700_000_000_000
  let state: FarmRoomState | null = options.initialState ?? null
  const listeners = new Set<() => void>()
  let peakListeners = 0
  const unsubscribe = vi.fn()
  const publish = () => listeners.forEach((receive) => receive())
  const replay = (
    change: RoomChange<FarmBoard, FarmPart>,
    current: FarmRoomState | null,
    at = now,
  ): FarmRoomState => {
    const view: RoomView<FarmBoard, FarmPart> = {
      board: farmBoardFromLegacy(current),
      part: (key) => (current?.players[key] ? splitFarmPart(current.players[key]).state : null),
      balance: (uid, tokenId) => {
        const farm = current?.players[uid]
        return farm ? farm[tokenId === FARM_TOKEN_IDS.coins ? 'coins' : 'vouchers'] : null
      },
    }
    const patch = change(view, { player, now: at })
    const next: FarmRoomState = structuredClone(current ?? { schemaVersion: 1, players: {} })
    for (const [uid, part] of patch.parts ?? []) {
      next.players[uid] = hydrateFarmPart(part, {
        [FARM_TOKEN_IDS.coins]: current?.players[uid]?.coins ?? 0,
        [FARM_TOKEN_IDS.vouchers]: current?.players[uid]?.vouchers ?? 0,
      })
    }
    for (const token of patch.tokens ?? []) {
      next.players[token.ownerUid][token.tokenId === FARM_TOKEN_IDS.coins ? 'coins' : 'vouchers'] +=
        token.delta
    }
    return next
  }
  const watch = (receive: () => void) => {
    listeners.add(receive)
    peakListeners = Math.max(peakListeners, listeners.size)
    if (!options.deferUpdates) receive()
    return () => {
      listeners.delete(receive)
    }
  }
  const room: PartitionedRoom<FarmBoard, FarmPart> = {
    watchBoard: vi.fn((receive) => {
      const stop = watch(() => receive(farmBoardFromLegacy(state)))
      return () => {
        stop()
        unsubscribe()
      }
    }),
    watchPart: vi.fn((key, receive) =>
      watch(() => receive(state?.players[key] ? splitFarmPart(state.players[key]).state : null)),
    ),
    watchBalance: vi.fn((uid, tokenId, receive) =>
      watch(() => {
        const farm = state?.players[uid]
        receive(farm ? farm[tokenId === FARM_TOKEN_IDS.coins ? 'coins' : 'vouchers'] : null)
      }),
    ),
    transact: vi.fn(async (_keys, change) => {
      state = replay(change, state)
      if (!options.deferUpdates) publish()
    }),
  }
  const events = createEventBus<KernelEvents>()
  const channel = createEventBus<FarmChannel>()
  const beforeDispose = new Set<() => void | Promise<void>>()
  const runtime: FarmRuntime = {
    me: player,
    teammates: readableOf([]),
    entryCount: readableOf(options.entryCount ?? 1),
    location: { gameId: 'qq-farm', roomId: 'team-farm', playerId: options.ownerId ?? 'alice' },
    now: () => now,
    openRoom: <TState>(): GameRoom<TState> => {
      throw new Error('Farm must use its declared partitioned room.')
    },
    assets: {
      open: () => {
        throw new Error('No asset editor in this fixture.')
      },
      dispose: vi.fn(),
    },
    room,
    rooms: { open: () => room, watch: () => () => {} },
    tokens: { watch: () => () => {} },
    beforeDispose: (callback) => {
      beforeDispose.add(callback)
      return () => {
        beforeDispose.delete(callback)
      }
    },
    avatarArt: () => null,
    events,
    channel,
    actions: {
      activity: vi.fn(),
      exit: vi.fn(),
      visit: vi.fn(),
      invite: vi.fn(),
      chat: vi.fn(),
      toast: vi.fn(),
    },
  }
  const changed = vi.fn()
  const feedback = vi.fn()
  const session = new FarmSession(runtime, changed, feedback)
  return {
    session,
    runtime,
    room,
    events,
    channel,
    unsubscribe,
    changed,
    feedback,
    publish,
    replay,
    liveListeners: () => listeners.size,
    peakListeners: () => peakListeners,
    closeRuntime: () => {
      for (const callback of beforeDispose) void callback()
    },
    read: () => state,
    advance: (ms: number) => {
      now += ms
    },
    now: () => now,
  }
}

test('starts admission before subscribing and keeps friend interests limited to visible rows', async () => {
  const fake = setupSession({
    initialState: seedRoomWithPlayers(alice, bob, carol),
    ownerId: 'bob',
  })
  let release: (() => void) | undefined
  const admission = vi.mocked(fake.room.transact).getMockImplementation()!
  vi.mocked(fake.room.transact).mockImplementationOnce(async (...args) => {
    await new Promise<void>((resolve) => {
      release = resolve
    })
    await admission(...args)
  })
  fake.session.start()
  expect(fake.room.watchBoard).not.toHaveBeenCalled()
  expect(fake.room.watchPart).not.toHaveBeenCalled()
  release?.()
  await vi.waitFor(() => expect(fake.session.snapshot.entryReady).toBe(true))
  expect(fake.room.watchPart).toHaveBeenCalledWith(
    'alice',
    expect.any(Function),
    expect.any(Function),
    'focus',
  )
  expect(fake.room.watchPart).toHaveBeenCalledWith(
    'bob',
    expect.any(Function),
    expect.any(Function),
    'view',
  )
  expect(fake.liveListeners()).toBe(7)
  fake.channel.emit('farm:friend-interest', { source: 'rail', uid: 'carol', visible: true })
  expect(fake.liveListeners()).toBe(10)
  expect(fake.session.snapshot.roomState?.players.carol).toBeDefined()
  fake.channel.emit('farm:friend-interest', { source: 'friends', uid: 'carol', visible: true })
  expect(fake.liveListeners()).toBe(10)
  fake.channel.emit('farm:friend-interest', { source: 'rail', uid: 'carol', visible: false })
  expect(fake.liveListeners()).toBe(10)
  expect(fake.session.snapshot.roomState?.players.carol).toBeDefined()
  fake.changed.mockClear()
  fake.channel.emit('farm:friend-interest', { source: 'friends', uid: 'carol', visible: false })
  expect(fake.liveListeners()).toBe(7)
  expect(fake.changed).toHaveBeenCalledOnce()
  expect(fake.session.snapshot.roomState?.players.carol).toBeUndefined()
  expect(fake.session.snapshot.roomState?.players.alice).toBeDefined()
  expect(fake.session.snapshot.roomState?.players.bob).toBeDefined()
  expect(
    friendsFor(
      'alice',
      [bob, carol],
      fake.session.snapshot.roomState,
      fake.now(),
      fake.session.snapshot.farmSeats,
    ).find((friend) => friend.uid === 'carol'),
  ).toMatchObject({ hasFarm: true, counts: null })
  fake.session.dispose()
  expect(fake.liveListeners()).toBe(0)
})

test('saves the exit cursor before runtime closure and never writes it twice during unmount', async () => {
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.entryReady).toBe(true))
  const before = vi.mocked(fake.room.transact).mock.calls.length
  fake.closeRuntime()
  expect(fake.room.transact).toHaveBeenCalledTimes(before + 1)
  fake.session.dispose()
  expect(fake.room.transact).toHaveBeenCalledTimes(before + 1)
  expect(fake.read()?.players.alice.social?.lastSeenAt).toBe(fake.now())
})

test('next actionable scans one farm at a time on request and releases its temporary watches', async () => {
  const initial = changeFarm(
    seedRoomWithPlayers(alice, bob, carol),
    {
      type: 'plant',
      cropId: 'radish',
      plotIndex: 0,
    },
    { player: bob, now: 1_700_000_000_000 },
  )
  const fake = setupSession({ initialState: initial })
  const found = vi.fn()
  fake.channel.on('farm:next-found', found)
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.entryReady).toBe(true))
  expect(fake.liveListeners()).toBe(4)
  expect(vi.mocked(fake.room.watchPart).mock.calls.map(([uid]) => uid)).toEqual(['alice'])
  fake.advance(3_600_000)
  fake.channel.emit('farm:find-next', {})
  await vi.waitFor(() => expect(found).toHaveBeenCalledWith({ ownerId: 'bob' }))
  expect(fake.liveListeners()).toBe(4)
  expect(fake.peakListeners()).toBeLessThanOrEqual(7)
  expect(vi.mocked(fake.room.watchPart).mock.calls.map(([uid]) => uid)).toEqual(['alice', 'bob'])
  expect(fake.session.snapshot.roomState?.players.carol).toBeUndefined()
  expect(fake.session.snapshot.farmSeats?.carol).toBe(2)
  fake.session.dispose()
})

test('late callbacks from a previous owner cannot publish stale farm state', async () => {
  const fake = setupSession({
    initialState: seedRoomWithPlayers(alice, bob, carol),
    ownerId: 'bob',
  })
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.entryReady).toBe(true))
  const old = vi.mocked(fake.room.watchPart).mock.calls.find(([uid]) => uid === 'bob')![1]
  fake.channel.emit('farm:set-owner', { ownerId: 'carol' })
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.changed.mockClear()
  old({ ...splitFarmPart(fake.read()!.players.bob).state, displayName: 'Stale' })
  expect(fake.changed).not.toHaveBeenCalled()
  expect(fake.session.snapshot.ownerId).toBe('carol')
  expect(fake.session.snapshot.roomState?.players.bob).toBeUndefined()
  expect(
    friendsFor(
      'alice',
      [bob, carol],
      fake.session.snapshot.roomState,
      fake.now(),
      fake.session.snapshot.farmSeats,
    ).find((friend) => friend.uid === 'bob'),
  ).toMatchObject({ hasFarm: true, counts: null })
  fake.session.dispose()
})

test.each([
  ['the overlay announces the same farm', 'alice'],
  ['the player switches to another farm', 'bob'],
])('keeps the opening error visible after %s', async (_label, ownerId) => {
  const fake = setupSession()
  vi.mocked(fake.room.transact).mockRejectedValueOnce(new Error('alice does not match its schema'))
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.statusTone).toBe('error'))
  const published = vi.fn()
  fake.channel.on('farm:state', published)
  fake.channel.emit('farm:set-owner', { ownerId })
  expect(published).toHaveBeenLastCalledWith(
    expect.objectContaining({
      ownerId,
      ready: false,
      statusTone: 'error',
      statusMessage: 'alice does not match its schema',
    }),
  )
  fake.session.dispose()
})

test('a delayed cloud snapshot still records the initial visit exactly once', async () => {
  const fake = setupSession({
    deferUpdates: true,
    initialState: seedRoomWithPlayers(alice, bob),
    ownerId: 'bob',
  })
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.entryReady).toBe(true))
  expect(fake.session.snapshot.entrySummary).toBeNull()
  expect(fake.read()!.players.bob.social).toBeUndefined()
  fake.publish()
  await vi.waitFor(() => expect(fake.read()!.players.bob.social?.visits).toBe(1))
  fake.publish()
  expect(fake.read()!.players.bob.social?.visits).toBe(1)
  fake.session.dispose()
})

test('a delayed leave transaction preserves visits that arrived after disposal', async () => {
  const fake = setupSession({ initialState: seedRoomWithPlayers(alice, bob) })
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.advance(1000)
  const leftAt = fake.now()
  let leave: RoomChange<FarmBoard, FarmPart> | undefined
  vi.mocked(fake.room.transact).mockImplementationOnce(async (_keys, change) => {
    leave = change
  })
  fake.session.dispose()
  const arrival = changeFarm(
    fake.read(),
    { type: 'visit-farm', ownerId: alice.uid },
    { player: bob, now: leftAt + 1000 },
  )
  const retried = fake.replay(leave!, arrival, leftAt + 5000)
  expect(retried.players.alice.social).toEqual({ visits: 1, seenVisits: 0, lastSeenAt: leftAt })
  const nextEntry = applyFarmTransition(
    retried,
    { type: 'enter-farm' },
    { player: alice, now: leftAt + 6000 },
  )
  expect(nextEntry.feedback.entrySummary?.visitors).toBe(1)
  expect(nextEntry.feedback.entrySummary?.entries[0].actorUid).toBe(bob.uid)
})

test('visiting opens the shared team room and disposes subscriptions and commands', async () => {
  const fake = setupSession({ ownerId: 'bob' })
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  expect(fake.session.snapshot.ownerId).toBe('bob')
  expect(fake.session.snapshot.selectedTool).toBe('steal')
  expect(fake.session.snapshot.roomState?.players.alice).toBeDefined()
  expect(fake.session.snapshot.statusMessage).toBe('Farm ready.')
  fake.channel.emit('farm:set-owner', { ownerId: 'alice' })
  expect(fake.session.snapshot.selectedTool).toBe('smart')
  fake.session.dispose()
  fake.session.dispose()
  expect(fake.unsubscribe).toHaveBeenCalledOnce()
  fake.changed.mockClear()
  fake.channel.emit('farm:set-owner', { ownerId: 'carol' })
  fake.channel.emit('farm:dispatch', { action: { type: 'plant', cropId: 'radish', plotIndex: 0 } })
  expect(fake.changed).not.toHaveBeenCalled()
  expect(fake.session.snapshot.ownerId).toBe('alice')
})

test('only the first own entry exposes a summary and visiting never consumes its cursor', async () => {
  const state = seedRoomWithPlayers(alice, bob)
  state.players.alice.social = { visits: 3, seenVisits: 1, lastSeenAt: 1000 }
  const visit = setupSession({ initialState: state, ownerId: 'bob' })
  visit.session.start()
  await vi.waitFor(() => expect(visit.session.snapshot.entryReady).toBe(true))
  expect(visit.session.snapshot.entrySummary).toBeNull()
  expect(visit.read()!.players.alice.social).toEqual(state.players.alice.social)
  visit.session.dispose()
  expect(visit.read()!.players.alice.social).toEqual(state.players.alice.social)

  const first = setupSession({ initialState: visit.read()!, ownerId: 'alice', entryCount: 1 })
  first.session.start()
  await vi.waitFor(() => expect(first.session.snapshot.entryReady).toBe(true))
  expect(first.session.snapshot.entrySummary?.visitors).toBe(2)
  first.session.dispose()

  const second = setupSession({ initialState: first.read()!, ownerId: 'alice', entryCount: 2 })
  second.session.start()
  await vi.waitFor(() => expect(second.session.snapshot.entryReady).toBe(true))
  expect(second.session.snapshot.entrySummary).toBeNull()
  expect(second.read()!.players.alice.social?.seenVisits).toBe(3)
  second.session.dispose()
})

test('only consecutive fresh linked activity samples earn vouchers; idle and stale gaps do not', async () => {
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  const original = fake.session.snapshot.roomState!.players.alice.vouchers
  fake.advance(3_600_000)
  await fake.session.dispatch({ type: 'claim-t3-vouchers' })
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(original)
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  fake.advance(36_000)
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(original)
  await fake.session.dispatch({ type: 'claim-t3-vouchers' })
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(original + 1)
  fake.advance(120_000)
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  fake.events.emit('t3:activity', { active: false, at: fake.now() })
  fake.advance(36_000)
  fake.events.emit('t3:activity', { active: true, at: fake.now() - 120_000 })
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(original + 1)
  fake.session.dispose()
})

test('an action resolving after scene disposal never publishes UI feedback', async () => {
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  let finish: (() => void) | undefined
  vi.mocked(fake.room.transact).mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  const pending = fake.session.dispatch({ type: 'buy-seed', cropId: 'radish', quantity: 1 })
  fake.session.dispose()
  fake.changed.mockClear()
  finish!()
  await pending
  expect(fake.changed).not.toHaveBeenCalled()
  expect(fake.runtime.actions.toast).not.toHaveBeenCalled()
  expect(fake.runtime.actions.activity).not.toHaveBeenCalled()
})

test('fertilizing returns to contextual interaction and rejected actions never play effects', async () => {
  const fake = setupSession()
  const notices = vi.fn()
  fake.channel.on('farm:notice', notices)
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.channel.emit('farm:set-owner', { ownerId: 'alice' })
  await fake.session.dispatch({ type: 'plant', cropId: 'radish', plotIndex: 0 })
  fake.channel.emit('farm:set-tool', { tool: 'fertilize-normal' })
  await fake.session.dispatch({ type: 'fertilize', kind: 'normal', plotIndex: 0 })
  expect(fake.session.snapshot.selectedTool).toBe('smart')
  expect(fake.session.snapshot.roomState?.players.alice.items.fertilizerNormal).toBe(0)
  fake.feedback.mockClear()
  await fake.session.dispatch({ type: 'fertilize', kind: 'normal', plotIndex: 0 })
  expect(fake.feedback).not.toHaveBeenCalled()
  expect(notices).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }))
  expect(fake.session.snapshot.busy).toBe(false)
  fake.session.dispose()
})

test('only confirmed actions publish their operation; background sync and failed commands stay quiet', async () => {
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.channel.emit('farm:set-owner', { ownerId: 'alice' })
  expect(fake.runtime.actions.activity).not.toHaveBeenCalled()
  await fake.session.dispatch({ type: 'plant', cropId: 'radish', plotIndex: 0 })
  expect(fake.runtime.actions.activity).toHaveBeenLastCalledWith('plant')
  vi.mocked(fake.runtime.actions.activity).mockClear()
  await fake.session.dispatch({ type: 'plant', cropId: 'radish', plotIndex: 0 })
  expect(fake.runtime.actions.activity).not.toHaveBeenCalled()
  await fake.session.dispatch({ type: 'fertilize', kind: 'normal', plotIndex: 0 })
  expect(fake.runtime.actions.activity).toHaveBeenLastCalledWith('care')
  await fake.session.dispatch({ type: 'fish' })
  expect(fake.runtime.actions.activity).toHaveBeenLastCalledWith('fish')
  vi.mocked(fake.runtime.actions.activity).mockClear()
  await fake.session.dispatch({ type: 'buy-seed', cropId: 'radish', quantity: 1 })
  await fake.session.dispatch({ type: 't3-heartbeat', intervals: [] })
  fake.publish()
  expect(fake.runtime.actions.activity).not.toHaveBeenCalled()
  fake.session.dispose()
})

test('language selection persists across farm sessions without changing the shared room', async () => {
  let saved: string | null = null
  vi.stubGlobal('localStorage', {
    getItem: () => saved,
    setItem: (_key: string, value: string) => {
      saved = value
    },
  })
  const fake = setupSession()
  try {
    fake.session.start()
    await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
    const calls = vi.mocked(fake.room.transact).mock.calls.length
    fake.channel.emit('farm:set-locale', { locale: 'tc' })
    expect(fake.session.snapshot.locale).toBe('tc')
    expect(vi.mocked(fake.room.transact).mock.calls).toHaveLength(calls)
    expect(setupSession().session.snapshot.locale).toBe('tc')
  } finally {
    fake.session.dispose()
    vi.unstubAllGlobals()
  }
})

test('30-second observations stay local until a single 120-second cloud batch', async () => {
  vi.useFakeTimers()
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  for (let index = 1; index <= 4; index++) {
    fake.advance(30_000)
    fake.events.emit('t3:activity', { active: true, at: fake.now() })
    if (index < 4) expect(fake.room.transact).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(30_000)
  }
  expect(fake.room.transact).toHaveBeenCalledTimes(3)
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(53)
  expect(fake.session.snapshot.roomState!.players.alice.t3Time.accruedMs).toBe(12_000)
  fake.session.dispose()
  await vi.advanceTimersByTimeAsync(240_000)
  expect(fake.room.transact).toHaveBeenCalledTimes(4)
})

test('a batch preserves idle gaps instead of bridging them into work time', async () => {
  vi.useFakeTimers()
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  for (const active of [true, false, true, true]) {
    fake.advance(30_000)
    fake.events.emit('t3:activity', { active, at: fake.now() })
    await vi.advanceTimersByTimeAsync(30_000)
  }
  const farm = fake.session.snapshot.roomState!.players.alice
  expect(farm.vouchers).toBe(51)
  expect(farm.t3Time.accruedMs).toBe(24_000)
  fake.session.dispose()
})

test('a failed activity batch is retried at the next write interval without losing or duplicating time', async () => {
  vi.useFakeTimers()
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  vi.mocked(fake.room.transact).mockRejectedValueOnce(new Error('Temporary network failure.'))
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  for (let index = 1; index <= 8; index++) {
    fake.advance(30_000)
    fake.events.emit('t3:activity', { active: true, at: fake.now() })
    await vi.advanceTimersByTimeAsync(30_000)
    if (index === 4) expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(50)
  }
  expect(fake.room.transact).toHaveBeenCalledTimes(4)
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(56)
  expect(fake.session.snapshot.roomState!.players.alice.t3Time.accruedMs).toBe(24_000)
  fake.session.dispose()
})

test('Claim settles pending observations in the same write before the automatic batch is due', async () => {
  const fake = setupSession()
  fake.session.start()
  await vi.waitFor(() => expect(fake.session.snapshot.busy).toBe(false))
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  fake.advance(30_000)
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  fake.advance(30_000)
  fake.events.emit('t3:activity', { active: true, at: fake.now() })
  await fake.session.dispatch({ type: 'claim-t3-vouchers' })
  expect(fake.room.transact).toHaveBeenCalledTimes(3)
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(51)
  await fake.session.dispatch({ type: 'claim-t3-vouchers' })
  expect(fake.session.snapshot.roomState!.players.alice.vouchers).toBe(51)
  fake.session.dispose()
})
