import { afterEach, expect, test, vi } from 'vitest'
import { createEventBus, readableOf } from '@/kernel/sdk.ts'
import type { GameRoom, GameRuntimeContext, KernelEvents, User } from '@/kernel/sdk.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmSession } from '@/plugins/games/qq-farm/scene/farm-session.service.ts'
import { createFakeSession } from '@tests/kernel/host/session.fixture.ts'
import { alice, bob, seedRoomWithPlayers } from './farm.fixture.ts'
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
  let receive: ((state: FarmRoomState | null) => void) | undefined
  const unsubscribe = vi.fn(() => {
    receive = undefined
  })
  const room: GameRoom<FarmRoomState> = {
    subscribe: (listener) => {
      receive = listener
      listener(options.deferUpdates ? null : state)
      return unsubscribe
    },
    transact: vi.fn(async (change) => {
      state = change(state, { player, now })
      if (!options.deferUpdates) receive?.(state)
    }),
  }
  const events = createEventBus<KernelEvents>()
  const channel = createEventBus<FarmChannel>()
  const runtime: GameRuntimeContext<FarmChannel> = {
    data: createFakeSession().session.data,
    me: player,
    teammates: readableOf([]),
    entryCount: readableOf(options.entryCount ?? 1),
    location: { gameId: 'qq-farm', roomId: 'team-farm', playerId: options.ownerId ?? 'alice' },
    now: () => now,
    openRoom: <TState>() => room as unknown as GameRoom<TState>,
    openRelay: () => null,
    openPeer: () => null,
    openLive: () => null,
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
    publish: () => receive?.(state),
    read: () => state,
    advance: (ms: number) => {
      now += ms
    },
    now: () => now,
  }
}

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
  let leave: Parameters<GameRoom<FarmRoomState>['transact']>[0] | undefined
  vi.mocked(fake.room.transact).mockImplementationOnce(async (change) => {
    leave = change
  })
  fake.session.dispose()
  const arrival = changeFarm(
    fake.read(),
    { type: 'visit-farm', ownerId: alice.uid },
    { player: bob, now: leftAt + 1000 },
  )
  const retried = leave!(arrival, { player: alice, now: leftAt + 5000 })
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
