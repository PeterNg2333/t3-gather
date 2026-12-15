import { describe, expect, test, vi } from 'vitest'
import {
  createEventBus,
  createKernel,
  type Dispose,
  type GameAssetsPort,
  type GameRoom,
  type GameRuntimeContext,
  type OfficePort,
  type OfficeSnapshot,
  type Readable,
  type SetPomodoroInput,
  type Teammate,
  type User,
} from '@/kernel/sdk.ts'
import type { TomatoChannel, TomatoUiState } from '@/plugins/games/tomato-kingdom/channel.types.ts'
import {
  SLACK_ALERT_TTL_MS,
  STUMP_SEATS,
  TOMATO_PLUGIN_ID,
  tomatoCanvasLayout,
} from '@/plugins/games/tomato-kingdom/constants.ts'
import tomatoKingdomPlugin, {
  tomatoKingdomPlugin as namedPlugin,
} from '@/plugins/games/tomato-kingdom/plugin.ts'
import { TomatoAudioSynth } from '@/plugins/games/tomato-kingdom/tomato-audio.helper.ts'
import { TomatoSession } from '@/plugins/games/tomato-kingdom/tomato-session.service.ts'
import { EMPTY_OFFICE_SNAPSHOT, OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { formatCountdown } from '@/shared/helpers/office.helper.ts'

class MutableReadable<T> implements Readable<T> {
  private value: T
  private readonly listeners = new Set<(next: T) => void>()

  constructor(initial: T) {
    this.value = initial
  }

  get(): T {
    return this.value
  }

  set(next: T): void {
    this.value = next
    for (const listener of [...this.listeners]) {
      listener(next)
    }
  }

  subscribe(listener: (next: T) => void): Dispose {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  get listenerCount(): number {
    return this.listeners.size
  }
}

const makeUser = (uid: string, displayName: string): User => ({
  uid,
  displayName,
  avatar: { presetId: 'avatar-1' },
})

const makeTeammate = (
  uid: string,
  displayName: string,
  overrides: Partial<Teammate> = {},
): Teammate => ({
  ...makeUser(uid, displayName),
  online: true,
  isSelf: false,
  location: { area: 'game', gameId: TOMATO_PLUGIN_ID, roomId: 'fairy-grove' },
  ...overrides,
})

interface MockOfficeHarness {
  port: OfficePort
  snapshot: MutableReadable<OfficeSnapshot>
  setPomodoroSpy: ReturnType<typeof vi.fn<(input: SetPomodoroInput) => Promise<void>>>
  claimSeatSpy: ReturnType<typeof vi.fn<(seatIndex: number) => Promise<void>>>
  leaveSeatSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
}

const createMockOffice = (
  meUid: string,
  nowFn: () => number,
  initial: Partial<OfficeSnapshot> = {},
): MockOfficeHarness => {
  const snapshot = new MutableReadable<OfficeSnapshot>({
    ...EMPTY_OFFICE_SNAPSHOT,
    ...initial,
  })

  const setPomodoroSpy = vi.fn(async (input: SetPomodoroInput) => {
    const now = nowFn()
    snapshot.set({
      ...snapshot.get(),
      pomodoro: {
        status: input.status,
        durationMs: input.durationMs,
        startedAt: now,
        endsAt: input.status === 'idle' ? now : now + input.durationMs,
        starterUid: meUid,
        completedCount: input.completedCount,
      },
    })
  })

  const claimSeatSpy = vi.fn(async (seatIndex: number) => {
    const current = snapshot.get()
    snapshot.set({
      ...current,
      pomodoroSeats: {
        ...current.pomodoroSeats,
        [meUid]: { seatIndex, joinedAt: nowFn() },
      },
    })
  })

  const leaveSeatSpy = vi.fn(async () => {
    const current = snapshot.get()
    const nextSeats = { ...current.pomodoroSeats }
    delete nextSeats[meUid]
    snapshot.set({
      ...current,
      pomodoroSeats: nextSeats,
    })
  })

  const noopAsync = async (): Promise<void> => {}
  const port: OfficePort = {
    snapshot,
    start: () => {},
    stop: noopAsync,
    startPoll: noopAsync,
    clearPoll: noopAsync,
    spinRoulette: noopAsync,
    saveLunchPlace: noopAsync,
    removeLunchPlace: noopAsync,
    ringBell: async () => true,
    clapBell: noopAsync,
    setPomodoro: setPomodoroSpy,
    claimPomodoroSeat: claimSeatSpy,
    leavePomodoroSeat: leaveSeatSpy,
    setDeskSign: noopAsync,
    clearDeskSign: noopAsync,
    sendKudos: noopAsync,
  }

  return { port, snapshot, setPomodoroSpy, claimSeatSpy, leaveSeatSpy }
}

const createTestRuntime = (options: {
  me?: User
  office?: OfficePort
  teammates?: MutableReadable<readonly Teammate[]>
  now?: () => number
}) => {
  const me = options.me ?? makeUser('u-me', 'Peter')
  const teammates =
    options.teammates ??
    new MutableReadable<readonly Teammate[]>([
      makeTeammate(me.uid, me.displayName, { isSelf: true }),
    ])
  const nowFn = options.now ?? (() => 100_000)
  const channel = createEventBus<TomatoChannel>()
  const events = createEventBus<GameRuntimeContext['events'] extends never ? never : never>()
  const toastSpy = vi.fn<(message: string, opts?: { tone?: string; durationMs?: number }) => void>()

  const runtime: GameRuntimeContext<TomatoChannel> = {
    me,
    assets: {} as GameAssetsPort,
    office: options.office,
    teammates,
    entryCount: new MutableReadable(1),
    location: { gameId: TOMATO_PLUGIN_ID, roomId: 'fairy-grove' },
    now: nowFn,
    beforeDispose: () => () => {},
    openRoom: <TState>() => ({}) as GameRoom<TState>,
    avatarArt: () => null,
    events: events as unknown as GameRuntimeContext<TomatoChannel>['events'],
    actions: {
      activity: () => {},
      exit: () => {},
      visit: () => {},
      invite: async () => {},
      chat: () => {},
      toast: toastSpy,
    },
    channel,
  }

  return { runtime, channel, teammates, toastSpy }
}

describe('tomato-kingdom plugin registration and constants', () => {
  test('registers cleanly in PluginHost as a scene game with lazy overlay', () => {
    const kernel = createKernel({ initialSkinId: 'default' })
    kernel.host.boot([tomatoKingdomPlugin])

    const state = kernel.host.getState()
    expect(state.failed).toEqual([])
    expect(state.games['tomato-kingdom']).toBeDefined()
    expect(tomatoKingdomPlugin).toBe(namedPlugin)
    expect(tomatoKingdomPlugin.kind).toBe('game')
    expect(tomatoKingdomPlugin.id).toBe('tomato-kingdom')
    expect(tomatoKingdomPlugin.name).toBe('Tomato Kingdom')
    expect(tomatoKingdomPlugin.icon).toBe('🍅')
    expect(tomatoKingdomPlugin.defaultRoomId).toBe('fairy-grove')
    expect(tomatoKingdomPlugin.lobbyPortal).toEqual({ label: 'Tomato Kingdom' })
    expect(tomatoKingdomPlugin.layout).toBe('scene')
    if (tomatoKingdomPlugin.layout === 'scene') {
      expect(typeof tomatoKingdomPlugin.load).toBe('function')
      expect(tomatoKingdomPlugin.overlay).toBeDefined()
    }
    kernel.dispose()
  })

  test('defines 6 stump seats matching OFFICE_LIMITS and computes responsive 16:9 layout', () => {
    expect(STUMP_SEATS).toHaveLength(OFFICE_LIMITS.pomodoroSeatCount)
    expect(tomatoCanvasLayout(390, 320).compact).toBe(true)
    expect(tomatoCanvasLayout(1440, 900).compact).toBe(false)
    expect(tomatoCanvasLayout(0, 0).scale).toBeGreaterThan(0)
  })

  test('TomatoAudioSynth safely handles Node environment without AudioContext', () => {
    const audio = new TomatoAudioSynth()
    expect(audio.mode).toBe('off')
    expect(audio.setMode('rain')).toBe('off')
    expect(audio.setMode('forest')).toBe('off')
    expect(() => audio.playCompleteChime()).not.toThrow()
    expect(() => audio.dispose()).not.toThrow()
  })
})

describe('TomatoSession', () => {
  test('auto-claims first free stump desk and releases seat cleanly on dispose', async () => {
    const clock = 10_000
    const office = createMockOffice('u-me', () => clock, {
      pomodoroSeats: {
        'u-a': { seatIndex: 0, joinedAt: 1_000 },
        'u-b': { seatIndex: 1, joinedAt: 2_000 },
      },
    })
    const { runtime } = createTestRuntime({ office: office.port, now: () => clock })
    const session = new TomatoSession(runtime)

    session.start()
    await Promise.resolve()

    expect(office.claimSeatSpy).toHaveBeenCalledTimes(1)
    expect(office.claimSeatSpy).toHaveBeenCalledWith(2)
    expect(session.state.mySeatIndex).toBe(2)

    session.dispose()
    await Promise.resolve()

    expect(office.leaveSeatSpy).toHaveBeenCalledTimes(1)
    expect(office.snapshot.listenerCount).toBe(0)
    expect(office.snapshot.get().pomodoroSeats['u-me']).toBeUndefined()
  })

  test('does not steal a seat when all 6 stump desks are occupied', async () => {
    const clock = 10_000
    const fullSeats: OfficeSnapshot['pomodoroSeats'] = {
      'u-0': { seatIndex: 0, joinedAt: 1 },
      'u-1': { seatIndex: 1, joinedAt: 2 },
      'u-2': { seatIndex: 2, joinedAt: 3 },
      'u-3': { seatIndex: 3, joinedAt: 4 },
      'u-4': { seatIndex: 4, joinedAt: 5 },
      'u-5': { seatIndex: 5, joinedAt: 6 },
    }
    const office = createMockOffice('u-me', () => clock, { pomodoroSeats: fullSeats })
    const { runtime } = createTestRuntime({ office: office.port, now: () => clock })
    const session = new TomatoSession(runtime)

    session.start()
    await Promise.resolve()

    expect(office.claimSeatSpy).not.toHaveBeenCalled()
    expect(session.state.mySeatIndex).toBeNull()

    session.dispose()
    expect(office.leaveSeatSpy).not.toHaveBeenCalled()
  })

  test('starts focus/break, computes countdown with fake now(), stops, and celebrates completion once', async () => {
    let clock = 1_000_000
    const office = createMockOffice('u-me', () => clock)
    const { runtime, channel } = createTestRuntime({ office: office.port, now: () => clock })
    const session = new TomatoSession(runtime)
    const celebrations: number[] = []
    channel.on('tomato:celebrate', ({ completedCount }) => {
      celebrations.push(completedCount)
    })

    session.start()
    await Promise.resolve()

    channel.emit('tomato:start-focus', { minutes: 25 })
    await Promise.resolve()

    expect(office.setPomodoroSpy).toHaveBeenCalledWith({
      status: 'focus',
      durationMs: 25 * 60_000,
      completedCount: 0,
    })
    expect(session.state.status).toBe('focus')
    expect(session.state.remainingMs).toBe(25 * 60_000)
    expect(formatCountdown(session.state.remainingMs)).toBe('25:00')

    clock += 10 * 60_000
    session.tick()
    expect(session.state.remainingMs).toBe(15 * 60_000)
    expect(formatCountdown(session.state.remainingMs)).toBe('15:00')
    expect(celebrations).toEqual([])

    clock += 15 * 60_000
    session.tick()
    await Promise.resolve()

    expect(celebrations).toEqual([1])
    expect(office.setPomodoroSpy).toHaveBeenLastCalledWith({
      status: 'idle',
      durationMs: 0,
      completedCount: 1,
    })

    session.tick()
    expect(celebrations).toEqual([1])

    channel.emit('tomato:start-break', { minutes: 5 })
    await Promise.resolve()
    expect(session.state.status).toBe('break')
    expect(session.state.remainingMs).toBe(5 * 60_000)

    channel.emit('tomato:stop', {})
    await Promise.resolve()
    expect(session.state.status).toBe('idle')
    expect(session.state.remainingMs).toBe(0)

    session.dispose()
  })

  test('clamps out-of-range focus and break minutes and rejects invalid seat indexes', async () => {
    const clock = 50_000
    const office = createMockOffice('u-me', () => clock)
    const { runtime } = createTestRuntime({ office: office.port, now: () => clock })
    const session = new TomatoSession(runtime)
    session.start()
    await Promise.resolve()

    await session.startFocus(-5)
    expect(office.setPomodoroSpy).toHaveBeenLastCalledWith({
      status: 'focus',
      durationMs: 60_000,
      completedCount: 0,
    })

    await session.startFocus(999)
    expect(office.setPomodoroSpy).toHaveBeenLastCalledWith({
      status: 'focus',
      durationMs: OFFICE_LIMITS.pomodoroMaxDurationMs,
      completedCount: 0,
    })

    const callsBeforeInvalid = office.claimSeatSpy.mock.calls.length
    await session.claimSeat(-1)
    await session.claimSeat(99)
    expect(office.claimSeatSpy).toHaveBeenCalledTimes(callsBeforeInvalid)

    session.dispose()
  })

  test('detects slack-off when a seated teammate sneaks out to qq-farm or lobby mid-sprint', async () => {
    let clock = 200_000
    const alice = makeTeammate('u-alice', 'Alice')
    const bob = makeTeammate('u-bob', 'Bob')
    const me = makeTeammate('u-me', 'Peter', { isSelf: true })
    const teammates = new MutableReadable<readonly Teammate[]>([me, alice, bob])
    const office = createMockOffice('u-me', () => clock, {
      pomodoro: {
        status: 'focus',
        durationMs: 25 * 60_000,
        startedAt: clock,
        endsAt: clock + 25 * 60_000,
        starterUid: 'u-me',
        completedCount: 2,
      },
      pomodoroSeats: {
        'u-me': { seatIndex: 0, joinedAt: clock - 1_000 },
        'u-alice': { seatIndex: 1, joinedAt: clock - 1_000 },
        'u-bob': { seatIndex: 2, joinedAt: clock - 1_000 },
      },
    })
    const { runtime, channel, toastSpy } = createTestRuntime({
      office: office.port,
      teammates,
      now: () => clock,
    })
    const emittedStates: TomatoUiState[] = []
    channel.on('tomato:state', (next) => emittedStates.push(next))

    const session = new TomatoSession(runtime)
    session.start()

    clock += 5_000
    teammates.set([
      me,
      { ...alice, location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' } },
      bob,
    ])

    expect(toastSpy).toHaveBeenCalledWith('Alice snuck out mid-sprint! 👀', { tone: 'warning' })
    const latestAfterAlice = emittedStates[emittedStates.length - 1]
    expect(latestAfterAlice.slackAlerts).toHaveLength(1)
    expect(latestAfterAlice.slackAlerts[0]).toMatchObject({
      uid: 'u-alice',
      displayName: 'Alice',
      seatIndex: 1,
      message: 'Alice snuck out mid-sprint! 👀',
      destination: 'qq-farm',
    })

    clock += 2_000
    const nextSeats = { ...office.snapshot.get().pomodoroSeats }
    delete nextSeats['u-bob']
    office.snapshot.set({ ...office.snapshot.get(), pomodoroSeats: nextSeats })
    clock += 100
    teammates.set([
      me,
      { ...alice, location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' } },
      { ...bob, location: { area: 'lobby' } },
    ])

    expect(toastSpy).toHaveBeenCalledWith('Bob snuck out mid-sprint! 👀', { tone: 'warning' })
    expect(session.state.slackAlerts).toHaveLength(2)
    expect(session.state.slackAlerts[1]).toMatchObject({
      uid: 'u-bob',
      seatIndex: 2,
      destination: 'lobby',
    })

    clock += SLACK_ALERT_TTL_MS + 1_000
    session.tick()
    expect(session.state.slackAlerts).toHaveLength(0)

    session.dispose()
  })

  test('does not fire slack-off alerts when pomodoro is idle or in break', () => {
    let clock = 300_000
    const alice = makeTeammate('u-alice', 'Alice')
    const me = makeTeammate('u-me', 'Peter', { isSelf: true })
    const teammates = new MutableReadable<readonly Teammate[]>([me, alice])
    const office = createMockOffice('u-me', () => clock, {
      pomodoro: {
        status: 'break',
        durationMs: 5 * 60_000,
        startedAt: clock,
        endsAt: clock + 5 * 60_000,
        starterUid: 'u-me',
        completedCount: 1,
      },
      pomodoroSeats: {
        'u-me': { seatIndex: 0, joinedAt: clock - 500 },
        'u-alice': { seatIndex: 1, joinedAt: clock - 500 },
      },
    })
    const { runtime, toastSpy } = createTestRuntime({
      office: office.port,
      teammates,
      now: () => clock,
    })

    const session = new TomatoSession(runtime)
    session.start()

    clock += 1_000
    teammates.set([me, { ...alice, location: { area: 'lobby' } }])

    expect(toastSpy).not.toHaveBeenCalled()
    expect(session.state.slackAlerts).toEqual([])
    session.dispose()
  })

  test('works gracefully with local fallback when runtime.office is undefined', async () => {
    let clock = 500_000
    const { runtime, channel } = createTestRuntime({ now: () => clock })
    const session = new TomatoSession(runtime)
    session.start()

    expect(session.state.mySeatIndex).toBe(0)
    channel.emit('tomato:start-focus', { minutes: 15 })
    await Promise.resolve()

    expect(session.state.status).toBe('focus')
    expect(session.state.remainingMs).toBe(15 * 60_000)

    clock += 60_000
    session.tick()
    expect(session.state.remainingMs).toBe(14 * 60_000)

    session.dispose()
  })

  test('resolves simultaneous seat collision by relocating later arrival to next free seat', async () => {
    const clock = 600_000
    const bob = makeTeammate('u-bob', 'Bob')
    const me = makeTeammate('u-me', 'Peter', { isSelf: true })
    const teammates = new MutableReadable<readonly Teammate[]>([me, bob])
    const office = createMockOffice('u-me', () => clock, {
      pomodoroSeats: {
        'u-bob': { seatIndex: 0, joinedAt: 1_000 },
        'u-me': { seatIndex: 0, joinedAt: 2_000 },
      },
    })
    const { runtime } = createTestRuntime({
      office: office.port,
      teammates,
      now: () => clock,
    })

    const session = new TomatoSession(runtime)
    session.start()
    await Promise.resolve()

    expect(office.claimSeatSpy).toHaveBeenCalledWith(1)
    expect(session.state.mySeatIndex).toBe(1)
    session.dispose()
  })

  test('does not call leavePomodoroSeat on dispose if claimPomodoroSeat failed', async () => {
    const clock = 700_000
    const office = createMockOffice('u-me', () => clock)
    office.claimSeatSpy.mockRejectedValueOnce(new Error('permission denied'))
    const { runtime } = createTestRuntime({ office: office.port, now: () => clock })

    const session = new TomatoSession(runtime)
    session.start()
    await Promise.resolve()
    await Promise.resolve()

    session.dispose()
    expect(office.leaveSeatSpy).not.toHaveBeenCalled()
  })
})
