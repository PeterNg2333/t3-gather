import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { SERVER_TIME, type DataPort } from '@/kernel/ports/data.port.ts'
import { createBase, changeBase } from '@/plugins/games/personal-base/base.reducer.ts'
import type { BaseState } from '@/plugins/games/personal-base/base.dto.ts'
import { createTestClient, signInTestUser } from './emulator.helper.ts'

const clients = [createTestClient('asset-owner'), createTestClient('asset-visitor')]
let owner: DataPort
let visitor: DataPort
let uid: string

beforeAll(async () => {
  uid = await signInTestUser(clients[0], 'alice')
  const guest = await signInTestUser(clients[1], 'bob')
  owner = new FirestoreAdapter((await clients[0].connectData()).firestore, {
    player: () => ({ uid, displayName: 'Alice', avatar: { presetId: 'default' } }),
    now: () => Date.now(),
  })
  visitor = new FirestoreAdapter((await clients[1].connectData()).firestore, {
    player: () => ({ uid: guest, displayName: 'Bob', avatar: { presetId: 'default' } }),
    now: () => Date.now(),
  })
})
afterAll(() => Promise.all(clients.map((client) => client.dispose())))

describe('asset capacity and base ownership through real data ports', () => {
  test('eight slots are enforced remotely, oversized uploads fail, and removal frees a slot', async () => {
    const ref = { collection: 'assetLibraries', id: uid } as const
    const asset = {
      id: 'asset-check',
      name: 'Chair',
      kind: 'furniture' as const,
      imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
    }
    const slots = Object.fromEntries(
      Array.from({ length: 8 }, (_, index) => [String(index), { ...asset, id: `asset-${index}` }]),
    )
    await owner.set(ref, { slots, updatedAt: SERVER_TIME })
    expect((await visitor.transact((transaction) => transaction.get(ref)))?.slots['7']?.id).toBe(
      'asset-7',
    )
    await expect(visitor.set(ref, { slots: {}, updatedAt: SERVER_TIME })).rejects.toMatchObject({
      code: 'permission-denied',
    })
    const overfull = { ...slots, '0': asset, '8': asset }
    await expect(owner.set(ref, { slots: overfull, updatedAt: SERVER_TIME })).rejects.toMatchObject(
      { code: 'permission-denied' },
    )
    await expect(
      owner.set(ref, {
        slots: { '0': { ...asset, imageUrl: 'data:image/png;base64,' + 'A'.repeat(32768) } },
        updatedAt: SERVER_TIME,
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    delete slots['7']
    await owner.set(ref, { slots, updatedAt: SERVER_TIME })
    await owner.set(ref, {
      slots: { ...slots, '7': { ...asset, id: 'replacement', kind: 'mount' } },
      updatedAt: SERVER_TIME,
    })
    expect((await owner.transact((transaction) => transaction.get(ref)))?.slots['7']).toMatchObject(
      { id: 'replacement', kind: 'mount' },
    )
  })

  test('base owner buys, moves and resells while visitors and coin minting are rejected', async () => {
    const room = owner.openGameRoom<BaseState>('personal-base', uid)
    await room.transact(() => createBase(uid))
    await room.transact((current) => changeBase(current!, { type: 'buy', kind: 'chair' }, uid))
    await room.transact((current) =>
      changeBase(current!, { type: 'move', itemId: '0', x: 8, y: 5, rotation: 90 }, uid),
    )
    const ref = { collection: 'gameRooms', id: `personal-base__${uid}` } as const
    const saved = await visitor.transact((transaction) => transaction.get(ref))
    expect(saved?.state).toMatchObject({ coins: 460, items: { '0': { x: 8, y: 5, rotation: 90 } } })
    await expect(
      visitor.openGameRoom<BaseState>('personal-base', uid).transact((current) => ({
        ...current!,
        background: 'night',
        lastAction: { type: 'background', itemId: '' },
      })),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await expect(
      room.transact((current) => ({
        ...current!,
        coins: 500,
        lastAction: { type: 'background', itemId: '' },
      })),
    ).rejects.toMatchObject({ code: 'permission-denied' })
    await room.transact((current) => changeBase(current!, { type: 'sell', itemId: '0' }, uid))
    expect((await owner.transact((transaction) => transaction.get(ref)))?.state).toMatchObject({
      coins: 480,
      items: {},
    })
    const claims = await Promise.allSettled(
      [0, 1].map(() =>
        room.transact((current, turn) =>
          changeBase(current!, { type: 'claim-allowance' }, turn.player.uid, turn.now),
        ),
      ),
    )
    expect(claims.filter((claim) => claim.status === 'fulfilled')).toHaveLength(1)
    expect(claims.filter((claim) => claim.status === 'rejected')).toHaveLength(1)
    expect((await owner.transact((transaction) => transaction.get(ref)))?.state).toMatchObject({
      coins: 580,
    })
    await expect(
      room.transact((current, turn) => ({
        ...current!,
        coins: current!.coins + 100,
        allowanceClaimedAt: turn.now,
        lastAction: { type: 'claim-allowance', itemId: '' },
      })),
    ).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
