import { set, ref } from 'firebase/database'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { PresenceAdapter } from '@/kernel/firebase/presence.adapter.ts'
import { RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import type { ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'
import { createTestClient, signInTestUser, waitFor } from './emulator.helper.ts'

const clients = [createTestClient('interaction-alice'), createTestClient('interaction-bob')]
let alice: PresenceAdapter
let bob: PresenceAdapter
let bobDatabase: Awaited<ReturnType<(typeof clients)[number]['connectData']>>['database']
let bobFirestore: Awaited<ReturnType<(typeof clients)[number]['connectData']>>['firestore']

const binding: ObjectPresetBinding = {
  skinId: 'default',
  objectId: `test-chair-${Date.now().toString(36)}`,
  presetId: 'computer',
  versionId: 'v1',
  expectedTemplate: 'seat',
  footprint: { w: 1, h: 1 },
}

beforeAll(async () => {
  const [aliceUid, bobUid] = await Promise.all([
    signInTestUser(clients[0], 'alice'),
    signInTestUser(clients[1], 'bob'),
  ])
  const [aliceData, bobData] = await Promise.all(clients.map((client) => client.connectData()))
  bobDatabase = bobData.database
  bobFirestore = bobData.firestore
  const tab = { isActive: () => true, onChange: () => () => {} }
  alice = new PresenceAdapter(aliceData.database, { uid: aliceUid, tab })
  bob = new PresenceAdapter(bobData.database, { uid: bobUid, tab })
  alice.start()
  bob.start()
})

afterAll(async () => {
  await Promise.all([alice.stop(), bob.stop()])
  await Promise.all(clients.map((client) => client.dispose()))
})

describe('registered object occupancy', () => {
  test('accepts a registered binding and rejects an unknown preset', async () => {
    const target = doc(
      bobFirestore,
      'objectPresetBindings',
      `${binding.skinId}--${binding.objectId}`,
    )
    await setDoc(target, binding)
    expect((await getDoc(target)).data()?.presetId).toBe('computer')
    await expect(setDoc(target, { ...binding, presetId: 'unregistered' })).rejects.toThrow()
    expect((await getDoc(target)).data()?.presetId).toBe('computer')
  })

  test('accepts bounded Creator geometry and rejects out-of-tile collision or unknown fields', async () => {
    const target = doc(
      bobFirestore,
      'objectPresetBindings',
      `${binding.skinId}--${binding.objectId}`,
    )
    const geometry = {
      hitArea: { x: 0, y: 0, w: 1, h: 1 },
      collisionArea: { x: 0, y: 0, w: 1, h: 1 },
      approachTile: { x: 0, y: 1 },
      posePoint: { x: 0.5, y: 0.8 },
      facing: 'up',
    }
    await setDoc(target, { ...binding, geometry })
    expect((await getDoc(target)).data()?.geometry).toEqual(geometry)
    await setDoc(target, { ...binding, expectedTemplate: 'computer', geometry })
    expect((await getDoc(target)).data()?.expectedTemplate).toBe('computer')
    await expect(
      setDoc(target, {
        ...binding,
        geometry: { ...geometry, collisionArea: { x: 0.5, y: 0, w: 0.6, h: 1 } },
      }),
    ).rejects.toThrow()
    await expect(
      setDoc(target, {
        ...binding,
        geometry: { ...geometry, script: 'open external site' },
      }),
    ).rejects.toThrow()
    expect((await getDoc(target)).data()?.geometry).toEqual(geometry)
  })

  test('allows one occupant and rejects another client taking or clearing the lease', async () => {
    const first = await alice.claimInteraction(binding, 'work', 'approach')
    expect(first?.actorUid).toBeTruthy()
    if (!first) return
    expect(await bob.claimInteraction(binding, 'work', 'approach')).toBeNull()
    const target = ref(
      bobDatabase,
      `${RTDB_PATHS.interactions}/${binding.skinId}/${binding.objectId}/work`,
    )
    await expect(set(target, null)).rejects.toThrow()
    await expect(set(target, { ...first, actorUid: 'fake' })).rejects.toThrow()
    const sitting = await alice.advanceInteraction(binding.skinId, first, 'sit', true)
    expect(sitting?.phaseId).toBe('sit')
    expect(sitting?.phaseRevision).toBe(1)
    if (!sitting) return
    let lateJoinPhase = ''
    const stop = bob.watchInteractions(binding.skinId, (sessions) => {
      lateJoinPhase = sessions[`${binding.objectId}/work`]?.phaseId ?? ''
    })
    await waitFor(() => lateJoinPhase === 'sit')
    await new Promise((resolve) => setTimeout(resolve, 300))
    const typing = await alice.advanceInteraction(binding.skinId, sitting, 'typing', true)
    expect(typing?.phaseId).toBe('typing')
    await waitFor(() => lateJoinPhase === 'typing')
    stop()
    if (!typing) return
    await alice.releaseInteraction(binding.skinId, typing)
    const second = await bob.claimInteraction(binding, 'work', 'approach')
    expect(second?.actorUid).toBeTruthy()
    if (second) await bob.releaseInteraction(binding.skinId, second)
  })
})
