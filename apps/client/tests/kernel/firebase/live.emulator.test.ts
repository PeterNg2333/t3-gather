import { goOffline, goOnline, type Database } from 'firebase/database'
import * as z from 'zod/mini'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { LiveAdapter } from '@/kernel/firebase/live.adapter.ts'
import { openLiveChannel } from '@/kernel/host/live-channel.service.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Player {
  client: FirebaseClient
  database: Database
  live: LiveAdapter
  feeds: SharedFeedRegistry
  uid: string
}

const join = async (name: TestUserName): Promise<Player> => {
  const client = createTestClient(`live-${name}`)
  const uid = await signInTestUser(client, name)
  const { database } = await client.connectData()
  const feeds = new SharedFeedRegistry()
  return { client, database, live: new LiveAdapter(database, uid, feeds), feeds, uid }
}

const spec = {
  id: 'emote',
  schema: z.object({ kind: z.enum(['wave', 'cheer']) }),
  maxChars: 64,
  minIntervalMs: 200,
  scope: 'room' as const,
}

let alice: Player
let bob: Player

beforeAll(async () => {
  ;[alice, bob] = await Promise.all([join('alice'), join('bob')])
})

afterAll(async () => {
  alice.feeds.dispose()
  bob.feeds.dispose()
  await Promise.all([alice.client.dispose(), bob.client.dispose()])
})

describe('RTDB live channels', () => {
  test('delivers validated values to teammates and removes them on close', async () => {
    const address = {
      gameId: 'water-balloon-arena',
      roomId: `live-${Date.now()}`,
      channelId: 'emote',
    }
    const received: [string, unknown][] = []
    const watcher = openLiveChannel(spec, () => bob.live.open(address))
    watcher.watch((uid, value) => received.push([uid, value]), 'view')
    const sender = openLiveChannel(spec, () => alice.live.open(address))
    expect(sender.publish({ kind: 'wave' })).toBe(true)
    expect(sender.publish({ kind: 'cheer' })).toBe(false)
    await waitFor(() => received.length === 1)
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(sender.publish({ kind: 'cheer' })).toBe(true)
    await waitFor(() => received.length === 2)
    await sender.close()
    await waitFor(() => received.length === 3)
    expect(received).toEqual([
      [alice.uid, { kind: 'wave' }],
      [alice.uid, { kind: 'cheer' }],
      [alice.uid, null],
    ])
    await watcher.close()
  })

  test('removes the sender value on disconnect and after reconnecting', async () => {
    const address = {
      gameId: 'water-balloon-arena',
      roomId: `drop-${Date.now()}`,
      channelId: 'emote',
    }
    const received: unknown[] = []
    const watcher = openLiveChannel(spec, () => bob.live.open(address))
    watcher.watch((_uid, value) => received.push(value), 'view')
    const sender = openLiveChannel(spec, () => alice.live.open(address))
    sender.publish({ kind: 'wave' })
    await waitFor(() => received.length === 1)
    goOffline(alice.database)
    try {
      await waitFor(() => received.length === 2)
    } finally {
      goOnline(alice.database)
    }
    expect(received).toEqual([{ kind: 'wave' }, null])
    await new Promise((resolve) => setTimeout(resolve, 250))
    sender.publish({ kind: 'cheer' })
    await waitFor(() => received.length === 3)
    goOffline(alice.database)
    try {
      await waitFor(() => received.length === 4)
    } finally {
      goOnline(alice.database)
    }
    expect(received).toEqual([{ kind: 'wave' }, null, { kind: 'cheer' }, null])
    await sender.close()
    await watcher.close()
  })

  test('rejects addresses outside the id formats', () => {
    const valid = { gameId: 'water-balloon-arena', roomId: 'arena', channelId: 'emote' }
    for (const address of [
      { ...valid, gameId: 'Water' },
      { ...valid, roomId: 'bad_room' },
      { ...valid, channelId: 'Emote' },
      { ...valid, channelId: 'e'.repeat(33) },
    ]) {
      expect(() => alice.live.open(address)).toThrow('Invalid live channel')
    }
  })
})
