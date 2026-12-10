import { goOffline, goOnline, type Database } from 'firebase/database'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { RelayAdapter } from '@/kernel/firebase/relay.adapter.ts'
import { createTestClient, signInTestUser, waitFor, type TestUserName } from './emulator.helper.ts'

interface Player {
  client: FirebaseClient
  database: Database
  relay: RelayAdapter
  uid: string
}

const join = async (name: TestUserName): Promise<Player> => {
  const client = createTestClient(`relay-${name}`)
  const uid = await signInTestUser(client, name)
  const { database } = await client.connectData()
  return { client, database, relay: new RelayAdapter(database, uid), uid }
}

let alice: Player
let bob: Player

beforeAll(async () => {
  ;[alice, bob] = await Promise.all([join('alice'), join('bob')])
})

afterAll(async () => {
  await Promise.all([alice.client.dispose(), bob.client.dispose()])
})

describe('RTDB arena relay', () => {
  test('delivers new and changed messages to the recipient and reports removal', async () => {
    const channelId = `water-balloon-arena~arena~${Date.now()}`
    const received: [string, string | null][] = []
    const inbox = bob.relay.open(channelId)
    const stop = inbox.watch((from, message) => received.push([from, message]))
    const outbox = alice.relay.open(channelId)
    outbox.send(bob.uid, 'hello')
    await waitFor(() => received.length === 1)
    outbox.send(bob.uid, 'frame')
    await waitFor(() => received.length === 2)
    await outbox.close()
    await waitFor(() => received.length === 3)
    expect(received).toEqual([
      [alice.uid, 'hello'],
      [alice.uid, 'frame'],
      [alice.uid, null],
    ])
    stop()
    await inbox.close()
  })

  test('removes the sender messages when the sender disconnects', async () => {
    const channelId = `water-balloon-arena~arena~${Date.now()}-drop`
    const received: (string | null)[] = []
    const inbox = bob.relay.open(channelId)
    inbox.watch((_from, message) => received.push(message))
    alice.relay.open(channelId).send(bob.uid, 'hello')
    await waitFor(() => received.length === 1)
    goOffline(alice.database)
    try {
      await waitFor(() => received.length === 2)
    } finally {
      goOnline(alice.database)
    }
    expect(received).toEqual(['hello', null])
    await inbox.close()
  })

  test('rejects channel names outside the game and room id format', () => {
    expect(() => alice.relay.open('arena')).toThrow('Invalid relay channel')
    expect(() => alice.relay.open('Water~arena')).toThrow('Invalid relay channel')
    expect(() => alice.relay.open(`water-balloon-arena~${'x'.repeat(129)}`)).toThrow()
  })
})
