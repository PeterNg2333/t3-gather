import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import {
  createKernel,
  type DataPort,
  type OfficePort,
  type OfficeSnapshot,
  type PresencePort,
  type Readable,
  type SessionPort,
} from '@/kernel/sdk.ts'
import { tomatoKingdomPlugin } from '@/plugins/games/tomato-kingdom/plugin.ts'
import { KudosWallPanel } from '@/plugins/office-hub/KudosWallPanel.tsx'
import { OfficeHubPanel } from '@/plugins/office-hub/OfficeHubPanel.tsx'
import { OfficeHubService } from '@/plugins/office-hub/office-hub.service.ts'
import { EMPTY_OFFICE_SNAPSHOT, OFFICE_LIMITS, type KudosEntry } from '@/shared/data/office.dto.ts'
import {
  buildGoogleMapsUrl,
  buildOpenRiceUrl,
  computeRouletteStopAngle,
  computeRouletteWinner,
  isSafeExternalUrl,
  parseRestaurantFromUrl,
  tallyFootVotes,
  weeklyKudosLeaderboard,
} from '@/shared/helpers/office.helper.ts'
import { OFFICE_HUB_CONFIG } from '@/plugins/office-hub/constants.ts'
import {
  getMuted,
  playBellChime,
  playRouletteFanfare,
  playRouletteTick,
  setMuted,
} from '@/plugins/office-hub/office-audio.helper.ts'
import {
  computeBellClapTotal,
  formatRelativeTime,
  isBellBannerActive,
} from '@/plugins/office-hub/office-hub.helper.ts'
import { officeHubPlugin } from '@/plugins/office-hub/plugin.ts'

const createMockOfficeSession = (
  initialSnapshot: OfficeSnapshot = EMPTY_OFFICE_SNAPSHOT,
  nowFn: () => number = () => Date.now(),
) => {
  const snapshotStore = createStore<OfficeSnapshot>()(() => initialSnapshot)
  const snapshotReadable: Readable<OfficeSnapshot> = {
    get: snapshotStore.getState,
    subscribe: (listener) => snapshotStore.subscribe((next) => listener(next)),
  }

  const officePort: OfficePort = {
    snapshot: snapshotReadable,
    start: vi.fn(),
    stop: vi.fn(async () => {}),
    startPoll: vi.fn(async () => {}),
    clearPoll: vi.fn(async () => {}),
    spinRoulette: vi.fn(async () => {}),
    saveLunchPlace: vi.fn(async () => {}),
    removeLunchPlace: vi.fn(async () => {}),
    ringBell: vi.fn(async () => true),
    clapBell: vi.fn(async () => {}),
    setPomodoro: vi.fn(async () => {}),
    claimPomodoroSeat: vi.fn(async () => {}),
    leavePomodoroSeat: vi.fn(async () => {}),
    setDeskSign: vi.fn(async () => {}),
    clearDeskSign: vi.fn(async () => {}),
    sendKudos: vi.fn(async () => {}),
  }

  const dataPort = {
    remove: vi.fn(async () => {}),
    update: vi.fn(async () => {}),
    watchDoc: vi.fn(() => () => {}),
    watchQuery: vi.fn(() => () => {}),
    set: vi.fn(async () => {}),
    merge: vi.fn(async () => {}),
    add: vi.fn(async () => 'doc-1'),
    newId: vi.fn(() => 'id-1'),
    batch: vi.fn(async () => {}),
    transact: vi.fn(
      async (run: (tx: { get(): Promise<null>; set(): void; merge(): void }) => Promise<unknown>) =>
        run({
          get: async () => null,
          set: () => {},
          merge: () => {},
        }),
    ),
    openGameRoom: vi.fn(() => ({
      subscribe: () => () => {},
      transact: async () => {},
    })),
  } as unknown as DataPort

  const presencePort = {
    roster: {
      get: () => ({}),
      subscribe: () => () => {},
    },
    setRosterMembers: vi.fn(),
    watchStatus: vi.fn(() => () => {}),
    now: nowFn,
    setLocation: vi.fn(async () => {}),
    setT3Activity: vi.fn(async () => {}),
    publishPosition: vi.fn(),
    watchPositions: vi.fn(() => () => {}),
    throwProjectile: vi.fn(() => true),
    watchProjectiles: vi.fn(() => () => {}),
    setInGame: vi.fn(),
    watchInteractions: vi.fn(() => () => {}),
    claimInteraction: vi.fn(async () => null),
    advanceInteraction: vi.fn(async () => null),
    releaseInteraction: vi.fn(async () => {}),
  } as unknown as PresencePort

  const session: SessionPort = {
    me: {
      uid: 'user-1',
      displayName: 'Alice',
      avatar: { presetId: 'avatar-1' },
    },
    data: dataPort,
    presence: presencePort,
    office: officePort,
  }

  const sessionStore = createStore<SessionPort | null>()(() => session)
  const sessionReadable: Readable<SessionPort | null> = {
    get: sessionStore.getState,
    subscribe: (listener) => sessionStore.subscribe((next) => listener(next)),
  }

  return {
    sessionReadable,
    setSnapshot: (next: OfficeSnapshot) => snapshotStore.setState(next, true),
  }
}

describe('office hub URL validation and parsing', () => {
  test('parses valid OpenRice, Google Maps place, and maps.app.goo.gl URLs', () => {
    const openRiceUrl = 'https://www.openrice.com/en/hongkong/r-tamjai-samgor-causeway-bay-r123456'
    expect(isSafeExternalUrl(openRiceUrl, 'openrice')).toBe(true)
    expect(parseRestaurantFromUrl(openRiceUrl)).toEqual({
      openRiceUrl,
      name: 'tamjai samgor causeway bay',
    })

    const mapsPlaceUrl = 'https://www.google.com/maps/place/Sushiro+Mong+Kok/@22.319,114.169,17z'
    expect(isSafeExternalUrl(mapsPlaceUrl, 'maps')).toBe(true)
    expect(parseRestaurantFromUrl(mapsPlaceUrl)).toEqual({
      mapsUrl: mapsPlaceUrl,
      name: 'Sushiro Mong Kok',
    })

    const shortMapsUrl = 'https://maps.app.goo.gl/XyZ987654'
    expect(isSafeExternalUrl(shortMapsUrl, 'maps')).toBe(true)
    expect(parseRestaurantFromUrl(shortMapsUrl)).toEqual({
      mapsUrl: shortMapsUrl,
    })
  })

  test('rejects non-HTTPS, untrusted domains, and oversized URLs', () => {
    const badUrls = [
      'http://evil.com',
      'https://evil.com',
      'ftp://openrice.com/en/hongkong/r-test-r1',
      'http://www.openrice.com/en/hongkong/r-test-r1',
      'https://www.google.com/search?q=ramen',
      'https://openrice.com.evil.com/r-test',
      `https://www.openrice.com/${'a'.repeat(OFFICE_LIMITS.urlMax)}`,
    ]

    for (const url of badUrls) {
      expect(isSafeExternalUrl(url, 'openrice')).toBe(false)
      expect(isSafeExternalUrl(url, 'maps')).toBe(false)
      expect(parseRestaurantFromUrl(url)).toEqual({})
    }
  })

  test('builds safe OpenRice and Google Maps fallback URLs and keeps valid direct links', () => {
    const directOpenRice = 'https://www.openrice.com/en/hongkong/r-bakehouse-r99'
    expect(buildOpenRiceUrl('Bakehouse', directOpenRice)).toBe(directOpenRice)
    expect(buildOpenRiceUrl('Bakehouse', 'https://evil.com')).toBe(
      'https://www.openrice.com/en/hongkong/restaurants?what=Bakehouse',
    )

    const directMaps = 'https://maps.app.goo.gl/abc123'
    expect(buildGoogleMapsUrl('Bakehouse', 'Wan Chai', directMaps)).toBe(directMaps)
    expect(buildGoogleMapsUrl('Bakehouse', 'Wan Chai', 'http://evil.com')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Bakehouse%20Wan%20Chai',
    )
    expect(buildGoogleMapsUrl('Bakehouse', '   ')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Bakehouse%20Hong%20Kong',
    )
  })
})

describe('office hub roulette determinism', () => {
  test('computeRouletteWinner and computeRouletteStopAngle are deterministic and land in slice', () => {
    const seeds = [0, 42, 1337, 987654321]
    const counts = [2, 4, 6, 9, 12]

    for (const seed of seeds) {
      for (const count of counts) {
        const winner = computeRouletteWinner(seed, count)
        expect(winner).toBe(computeRouletteWinner(seed, count))
        expect(winner).toBeGreaterThanOrEqual(0)
        expect(winner).toBeLessThan(count)

        const stopAngle = computeRouletteStopAngle(seed, count, winner)
        expect(stopAngle).toBe(computeRouletteStopAngle(seed, count, winner))
        expect(stopAngle).toBeGreaterThanOrEqual(5 * 360)

        const sliceDeg = 360 / count
        const pointerAngleOnWheel = (360 - (stopAngle % 360)) % 360
        const sliceStart = winner * sliceDeg
        const sliceEnd = (winner + 1) * sliceDeg
        expect(pointerAngleOnWheel).toBeGreaterThanOrEqual(sliceStart)
        expect(pointerAngleOnWheel).toBeLessThanOrEqual(sliceEnd)
      }
    }

    expect(computeRouletteWinner(123, 1)).toBe(0)
    expect(computeRouletteStopAngle(123, 0, 0)).toBe(0)
  })
})

describe('office hub foot votes and weekly kudos leaderboard', () => {
  test('tallyFootVotes counts Zone A and Zone B while excluding inGame players and outsiders', () => {
    const tally = tallyFootVotes([
      { id: 'a1', x: 20, y: 17 },
      { id: 'a2', x: 22, y: 19, inGame: false },
      { id: 'a-ingame', x: 21, y: 18, inGame: true },
      { id: 'b1', x: 25, y: 17 },
      { id: 'b2', x: 27, y: 19 },
      { id: 'b-ingame', x: 26, y: 18, inGame: true },
      { id: 'outside', x: 23, y: 18 },
    ])

    expect(tally.countA).toBe(2)
    expect(tally.votersA).toEqual(['a1', 'a2'])
    expect(tally.countB).toBe(2)
    expect(tally.votersB).toEqual(['b1', 'b2'])
  })

  test('weeklyKudosLeaderboard filters entries older than 7 days and orders descending', () => {
    const now = 1_750_000_000_000
    const dayMs = 24 * 60 * 60 * 1000
    const entries: KudosEntry[] = [
      {
        id: 'k1',
        fromUid: 'u1',
        toUid: 'bob',
        badge: 'clutch',
        message: 'Nice',
        createdAt: now - dayMs,
      },
      {
        id: 'k2',
        fromUid: 'u2',
        toUid: 'bob',
        badge: 'shipped',
        message: 'Fast',
        createdAt: now - 2 * dayMs,
      },
      {
        id: 'k3',
        fromUid: 'u1',
        toUid: 'carol',
        badge: 'coffee',
        message: 'Thanks',
        createdAt: now - 3 * dayMs,
      },
      {
        id: 'k4',
        fromUid: 'u3',
        toUid: 'alice',
        badge: 'firefighter',
        message: 'Saved prod',
        createdAt: now - 4 * dayMs,
      },
      {
        id: 'k5',
        fromUid: 'u4',
        toUid: 'alice',
        badge: 'clutch',
        message: 'Old',
        createdAt: now - 8 * dayMs,
      },
      {
        id: 'k6',
        fromUid: 'u5',
        toUid: 'dave',
        badge: 'shipped',
        message: 'Ancient',
        createdAt: now - 10 * dayMs,
      },
    ]

    const leaders = weeklyKudosLeaderboard(entries, now)
    expect(leaders).toEqual([
      { uid: 'bob', count: 2 },
      { uid: 'alice', count: 1 },
      { uid: 'carol', count: 1 },
    ])
  })

  test('helper utilities compute bell claps, banner window, relative time, and mute safely', () => {
    const now = 1_750_000_050_000
    const bell = { id: 'b1', ringerUid: 'u1', message: 'Shipped!', rungAt: now - 10_000 }
    expect(isBellBannerActive(bell, now)).toBe(true)
    expect(isBellBannerActive({ ...bell, rungAt: now - 30_000 }, now)).toBe(false)
    expect(
      computeBellClapTotal(bell, {
        u1: { bellId: 'b1', count: 3, updatedAt: now },
        u2: { bellId: 'b1', count: 5, updatedAt: now },
        u3: { bellId: 'old-bell', count: 9, updatedAt: now },
      }),
    ).toBe(8)
    expect(formatRelativeTime(now - 4_000, now)).toBe('just now')
    expect(formatRelativeTime(now - 90_000, now)).toBe('1m ago')
    expect(formatRelativeTime(now - 7_200_000, now)).toBe('2h ago')

    setMuted(true)
    expect(getMuted()).toBe(true)
    expect(() => playBellChime()).not.toThrow()
    expect(() => playRouletteTick()).not.toThrow()
    expect(() => playRouletteFanfare()).not.toThrow()
    setMuted(false)
    expect(getMuted()).toBe(false)
  })
})

describe('office hub plugin kernel integration', () => {
  test('boots cleanly, registers slots, reacts to events, and filters stale vs fresh notifications', () => {
    const now = Date.now()
    const staleBell = {
      id: 'bell-stale',
      ringerUid: 'user-2',
      message: 'Old release',
      rungAt: now - 60_000,
    }
    const { sessionReadable, setSnapshot } = createMockOfficeSession({
      ...EMPTY_OFFICE_SNAPSHOT,
      bell: staleBell,
    })

    const kernel = createKernel({
      initialSkinId: 'default',
      session: sessionReadable,
    })

    const bellEvents: string[] = []
    const kudosEvents: string[] = []
    kernel.events.on('office:bell-rung', ({ id }) => bellEvents.push(id))
    kernel.events.on('office:kudos-received', ({ id }) => kudosEvents.push(id))

    try {
      kernel.host.boot([officeHubPlugin])
      const state = kernel.host.getState()
      expect(state.failed).toEqual([])
      expect(state.features).toContain(OFFICE_HUB_CONFIG.pluginId)

      const hubSlot = state.slots.sidebar.find((slot) => slot.id === OFFICE_HUB_CONFIG.pluginId)
      const kudosSlot = state.slots.sidebar.find(
        (slot) => slot.id === OFFICE_HUB_CONFIG.kudosSidebarId,
      )
      const topbarSlot = state.slots.topbar.find((slot) => slot.id === OFFICE_HUB_CONFIG.topbarId)

      expect(hubSlot).toBeDefined()
      expect(kudosSlot).toBeDefined()
      expect(topbarSlot).toBeDefined()
      expect(bellEvents).toEqual([])

      kernel.events.emit('office:open-kudos', { toUid: 'user-2' })
      expect(kernel.host.getState().sidebar).toBe(OFFICE_HUB_CONFIG.kudosSidebarId)

      kernel.events.emit('office:open-hub', { tab: 'roulette' })
      expect(kernel.host.getState().sidebar).toBe(OFFICE_HUB_CONFIG.pluginId)

      const freshNow = Date.now()
      setSnapshot({
        ...EMPTY_OFFICE_SNAPSHOT,
        bell: {
          id: 'bell-fresh',
          ringerUid: 'user-2',
          message: 'Deployed v3!',
          rungAt: freshNow,
        },
        kudos: [
          {
            id: 'kudos-stale',
            fromUid: 'user-2',
            toUid: 'user-1',
            badge: 'coffee',
            message: 'Old thanks',
            createdAt: freshNow - 60_000,
          },
          {
            id: 'kudos-fresh',
            fromUid: 'user-2',
            toUid: 'user-1',
            badge: 'shipped',
            message: 'Great PR!',
            createdAt: freshNow,
          },
        ],
      })

      expect(bellEvents).toEqual(['bell-fresh'])
      expect(kudosEvents).toEqual(['kudos-fresh'])
    } finally {
      kernel.dispose()
    }

    setSnapshot({
      ...EMPTY_OFFICE_SNAPSHOT,
      bell: {
        id: 'bell-after-dispose',
        ringerUid: 'user-2',
        message: 'Should not fire',
        rungAt: Date.now(),
      },
    })
    expect(bellEvents).toEqual(['bell-fresh'])
  })

  test('respects server clock offset from session.presence.now() when evaluating fresh bell events', () => {
    const serverNow = Date.now() - 30_000
    const { sessionReadable, setSnapshot } = createMockOfficeSession(
      EMPTY_OFFICE_SNAPSHOT,
      () => serverNow,
    )
    const kernel = createKernel({ initialSkinId: 'default', session: sessionReadable })
    const bellEvents: string[] = []
    kernel.events.on('office:bell-rung', ({ id }) => bellEvents.push(id))

    try {
      kernel.host.boot([officeHubPlugin])
      setSnapshot({
        ...EMPTY_OFFICE_SNAPSHOT,
        bell: {
          id: 'bell-skewed',
          ringerUid: 'user-2',
          message: 'Clock skew proof',
          rungAt: serverNow,
        },
      })
      expect(bellEvents).toEqual(['bell-skewed'])
    } finally {
      kernel.dispose()
    }
  })

  test('OfficeHubPanel Tomato Kingdom shortcut launches defaultRoomId and panels render cleanly', () => {
    const { sessionReadable } = createMockOfficeSession()
    const kernel = createKernel({ initialSkinId: 'default', session: sessionReadable })
    const launchSpy = vi.spyOn(kernel.host, 'launchGame')

    try {
      kernel.host.boot([tomatoKingdomPlugin, officeHubPlugin])
      const ctx = {
        pluginId: OFFICE_HUB_CONFIG.pluginId,
        events: kernel.events,
        host: {
          getState: () => kernel.host.getState(),
          getInitialState: () => kernel.host.getInitialState(),
          subscribe: kernel.host.subscribe,
          setSkin: (skinId: string) => kernel.host.setSkin(skinId),
          openModal: (entry: Parameters<typeof kernel.host.openModal>[0]) =>
            kernel.host.openModal(entry),
          closeModal: () => kernel.host.closeModal(),
          toggleSidebar: (sidebarId: string) => kernel.host.toggleSidebar(sidebarId),
          launchGame: (...args: Parameters<typeof kernel.host.launchGame>) =>
            kernel.host.launchGame(...args),
          exitGame: () => kernel.host.exitGame(),
          toast: (message: string, options?: Parameters<typeof kernel.host.toast>[2]) =>
            kernel.host.toast(OFFICE_HUB_CONFIG.pluginId, message, options),
        },
        slots: { register: () => () => {} },
        session: sessionReadable,
        team: kernel.team,
      }
      const service = new OfficeHubService(ctx)

      const hubHtml = renderToStaticMarkup(createElement(OfficeHubPanel, { ctx, service }))
      expect(hubHtml).toContain('Tomato Kingdom')
      expect(hubHtml).toContain('Enter')

      const kudosHtml = renderToStaticMarkup(createElement(KudosWallPanel, { ctx, service }))
      expect(kudosHtml).toContain('No notes pinned yet.')

      expect(service.enterTomatoKingdom()).toBe(true)
      expect(launchSpy).toHaveBeenCalledWith('tomato-kingdom', 'fairy-grove')
      service.dispose()
    } finally {
      kernel.dispose()
    }
  })
})
