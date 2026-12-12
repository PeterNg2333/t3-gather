import { get, goOffline, goOnline, ref, set } from 'firebase/database'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { PresenceAdapter } from '@/kernel/firebase/presence.adapter.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import type { ProjectileShot, SkillCast } from '@/shared/data/presence.dto.ts'
import type { PositionSample } from '@/shared/types.ts'
import type { RosterEntry } from '@/kernel/ports/presence.port.ts'
import { skillParts } from '@/shared/lobby/skill/skill-spec.dto.ts'
import { skillOf } from '@tests/shared/lobby/skill/skill.fixture.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Tab {
  client: FirebaseClient
  presence: PresenceAdapter
  uid: string
}

const activeTab: TabActivity = { isActive: () => true, onChange: () => () => {} }

const openTab = async (name: TestUserName): Promise<Tab> => {
  const client = createTestClient(`presence-${name}`)
  const uid = await signInTestUser(client, name)
  const { database } = await client.connectData()
  const presence = new PresenceAdapter(database, { uid, tab: activeTab })
  presence.start()
  return { client, presence, uid }
}

let alice: Tab
let bob: Tab

beforeAll(async () => {
  ;[alice, bob] = await Promise.all([openTab('alice'), openTab('bob')])
})

afterAll(async () => {
  await Promise.all([alice.presence.stop(), bob.presence.stop()])
  await Promise.all([alice.client.dispose(), bob.client.dispose()])
})

describe('PresenceAdapter between two teammates', () => {
  test('Bob sees Alice online in the lobby, then in a game', async () => {
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.online === true)
    expect(bob.presence.roster.get()[alice.uid]?.location).toEqual({ area: 'lobby' })

    await alice.presence.setLocation({ area: 'game', gameId: 'gomoku', roomId: 'main' })
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.location?.area === 'game')
  })

  test('a dropped connection removes the session and records lastSeen', async () => {
    const { database } = await alice.client.connectData()
    goOffline(database)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.online === false)
    expect(bob.presence.roster.get()[alice.uid]?.lastSeen).toBeGreaterThan(0)
    goOnline(database)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.online === true)
  })

  test('T3 activity reaches teammates and survives location changes and reconnects', async () => {
    await alice.presence.setT3Activity(true)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.t3Active === true)
    await alice.presence.setLocation({ area: 'lobby' })
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.location?.area === 'lobby')
    expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(true)

    const { database } = await alice.client.connectData()
    goOffline(database)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.online === false)
    expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(false)
    goOnline(database)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.t3Active === true)
    await alice.presence.setT3Activity(false)
  })

  test('any active tab marks the teammate active until that tab stops', async () => {
    const other = await openTab('alice')
    try {
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.sessionCount === 2)
      await alice.presence.setT3Activity(true)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.t3Active === true)
      await other.presence.setT3Activity(false)
      expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(true)
      await alice.presence.setT3Activity(false)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.t3Active === false)
      await other.presence.setT3Activity(true)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.t3Active === true)
      await other.presence.stop()
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.sessionCount === 1)
      expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(false)
    } finally {
      await other.presence.stop()
      await other.client.dispose()
    }
  })

  test('disconnecting either tab keeps the other online and reconnect restores its T3 flag', async () => {
    const other = await openTab('alice')
    const firstData = await alice.client.connectData()
    const otherData = await other.client.connectData()
    try {
      await alice.presence.setT3Activity(false)
      await other.presence.setT3Activity(true)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.sessionCount === 2)
      goOffline(firstData.database)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.sessionCount === 1)
      expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(true)
      goOnline(firstData.database)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.sessionCount === 2)
      goOffline(otherData.database)
      await waitFor(() => bob.presence.roster.get()[alice.uid]?.sessionCount === 1)
      expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(false)
      goOnline(otherData.database)
      await waitFor(
        () =>
          bob.presence.roster.get()[alice.uid]?.sessionCount === 2 &&
          bob.presence.roster.get()[alice.uid]?.t3Active === true,
      )
    } finally {
      goOnline(firstData.database)
      goOnline(otherData.database)
      await other.presence.stop()
      await other.client.dispose()
    }
  })

  test('activity-only updates reach visible detail without rewriting or expanding the compact roster', async () => {
    const { database } = await alice.client.connectData()
    const location = { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' } as const
    await alice.presence.setLocation(location)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.location?.area === 'game')
    const rosterRef = ref(database, `roster/${alice.uid}/sessions/${alice.presence.tabId}`)
    const before: unknown = (await get(rosterRef)).val()
    let detail: RosterEntry | null = null
    const stop = bob.presence.watchStatus(alice.uid, (entry) => {
      detail = entry
    })
    try {
      const activity = { action: 'plant', until: Math.round(alice.presence.now()) + 5000 } as const
      await alice.presence.setLocation({ ...location, activity })
      await waitFor(
        () => detail?.location?.area === 'game' && detail.location.activity?.action === 'plant',
      )
      expect((await get(rosterRef)).val()).toEqual(before)
      expect(bob.presence.roster.get()[alice.uid]?.location).not.toHaveProperty('activity')
      await expect(
        set(rosterRef, {
          location: { ...location, activity },
          lastSeen: alice.presence.now(),
        }),
      ).rejects.toThrow(/permission_denied/i)
    } finally {
      stop()
      await alice.presence.setLocation({ area: 'lobby' })
    }
  })

  test('positions reach Bob with server time, and pause while Bob is in a game', async () => {
    const received: PositionSample[] = []
    const stop = bob.presence.watchPositions((uid, sample) => {
      if (uid === alice.uid && sample) {
        received.push(sample)
      }
    })
    alice.presence.publishPosition({ x: 4, y: 5, f: 'down', m: true, t: 0 })
    await waitFor(() => received.some((sample) => sample.x === 4))
    expect(received.at(-1)?.t).toBeGreaterThan(0)

    bob.presence.setInGame(true)
    alice.presence.publishPosition({ x: 6, y: 5, f: 'left', m: false, t: 0 })
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(received.some((sample) => sample.x === 6)).toBe(false)

    bob.presence.setInGame(false)
    await waitFor(() => received.at(-1)?.x === 6)
    stop()
  })

  test('positions stop at once when Bob hides the tab and come back when the tab is visible', async () => {
    let visible = true
    const listeners = new Set<(active: boolean) => void>()
    const hiddenTab: TabActivity = {
      isActive: () => visible,
      onChange: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    }
    const client = createTestClient('presence-bob-hidden')
    await signInTestUser(client, 'bob')
    const { database } = await client.connectData()
    const watcher = new PresenceAdapter(database, { uid: bob.uid, tab: hiddenTab })
    watcher.start()
    const received: PositionSample[] = []
    const stop = watcher.watchPositions((uid, sample) => {
      if (uid === alice.uid && sample) received.push(sample)
    })
    try {
      alice.presence.publishPosition({ x: 7, y: 5, f: 'down', m: true, t: 0 })
      await waitFor(() => received.some((sample) => sample.x === 7))
      visible = false
      listeners.forEach((listener) => listener(false))
      alice.presence.publishPosition({ x: 8, y: 5, f: 'up', m: false, t: 0 })
      await new Promise((resolve) => setTimeout(resolve, 500))
      expect(received.some((sample) => sample.x === 8)).toBe(false)
      visible = true
      listeners.forEach((listener) => listener(true))
      await waitFor(() => received.at(-1)?.x === 8)
    } finally {
      stop()
      await watcher.stop()
      await client.dispose()
    }
  })

  test('teammates receive mount changes and the rules reject unsupported and arena mounts', async () => {
    const { database } = await alice.client.connectData()
    const target = ref(database, `pos/${alice.uid}`)
    const sample = { x: 4, y: 5, f: 'down', m: true, t: alice.presence.now() } as const
    const received: PositionSample[] = []
    const stop = bob.presence.watchPositions((uid, position) => {
      if (uid === alice.uid && position) received.push(position)
    })
    try {
      await set(target, { ...sample, mount: 'horse' })
      await waitFor(() => received.at(-1)?.mount === 'horse')
      await expect(set(target, { ...sample, mount: 'dragon' })).rejects.toThrow(
        /permission_denied/i,
      )
      await expect(set(target, { ...sample, x: 16, y: 25, mount: 'horse' })).rejects.toThrow(
        /permission_denied/i,
      )
      await set(target, { ...sample, x: 16, y: 25, arena: { hp: 100, maxHp: 100 } })
      await expect(
        set(target, { ...sample, x: 15, y: 25, arena: { hp: 100, maxHp: 100 } }),
      ).rejects.toThrow(/permission_denied/i)
      await set(target, { ...sample, m: false })
      await waitFor(() => received.at(-1)?.m === false && received.at(-1)?.mount === undefined)
    } finally {
      stop()
    }
  })

  test('projectiles reach Bob with a sequence, honour the cooldown, and pause in a game', async () => {
    const received: ProjectileShot[] = []
    const stop = bob.presence.watchProjectiles((uid, shot) => {
      if (uid === alice.uid) {
        received.push(shot)
      }
    })
    expect(alice.presence.throwProjectile({ k: 'snow', x: 3.14159, y: 2, a: -90 })).toBe(true)
    expect(alice.presence.throwProjectile({ k: 'fire', x: 3, y: 2, a: 0 })).toBe(false)
    await waitFor(() => received.length === 1)
    expect(received[0]).toMatchObject({ k: 'snow', x: 3.14, y: 2, a: 270 })
    expect(received[0]?.t).toBeGreaterThan(0)

    bob.presence.setInGame(true)
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(alice.presence.throwProjectile({ k: 'water', x: 1, y: 1, a: 45 })).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(received).toHaveLength(1)

    bob.presence.setInGame(false)
    await waitFor(() => received.at(-1)?.k === 'water')
    expect(received.at(-1)?.n).toBeGreaterThan(received[0]!.n)
    stop()
  })

  test('projectile shots and skill casts use separate feeds and never overwrite each other', async () => {
    const projectiles: ProjectileShot[] = []
    const casts: SkillCast[] = []
    const stopShots = bob.presence.watchProjectiles((uid, shot) => {
      if (uid === alice.uid) projectiles.push(shot)
    })
    const stopSkills = bob.presence.watchSkillCasts((uid, cast) => {
      if (uid === alice.uid) casts.push(cast)
    })
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(alice.presence.throwProjectile({ k: 'fire', x: 14, y: 18, a: 90 })).toBe(true)
    expect(
      alice.presence.castSkill({
        x: 14,
        y: 18,
        a: 180,
        s: 2,
        cooldownMs: 4000,
        ...skillParts(skillOf()),
      }),
    ).toBe(true)
    await waitFor(() => projectiles.some((shot) => shot.k === 'fire') && casts.length === 1)
    expect(casts[0]).toMatchObject({ k: 'skill', s: 2, a: 180 })
    stopShots()
    stopSkills()
  })

  test('stopping presence takes Alice offline for Bob', async () => {
    await alice.presence.setT3Activity(true)
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.t3Active === true)
    await alice.presence.stop()
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.online === false)
    expect(bob.presence.roster.get()[alice.uid]?.t3Active).toBe(false)
  })
})
