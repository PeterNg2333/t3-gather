import { goOffline, goOnline } from 'firebase/database'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { PresenceAdapter } from '@/kernel/firebase/presence.adapter.ts'
import type { TabActivity } from '@/kernel/firebase/types.ts'
import type { PositionSample } from '@/shared/types.ts'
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

  test('stopping presence takes Alice offline for Bob', async () => {
    await alice.presence.stop()
    await waitFor(() => bob.presence.roster.get()[alice.uid]?.online === false)
  })
})
