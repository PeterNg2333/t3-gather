import * as z from 'zod/mini'
import { describe, expect, test } from 'vitest'
import { createTokenRegistry } from '@/kernel/host/token-registry.service.ts'
import type { AnyGamePlugin, SyncManifest } from '@/kernel/types.ts'
import { toTokenId } from '@/shared/data/token-id.dto.ts'

const coin = toTokenId('garden.coin')
const room = {
  schemaVersion: 1,
  board: z.object({}),
  part: z.object({}),
  emptyBoard: () => ({}),
  maxParts: 50,
  partWriters: 'owner-only' as const,
}
const token = { id: coin, label: 'Coins', max: 1000 }
const game = (id: string, sync: SyncManifest): AnyGamePlugin => ({
  kind: 'game',
  id,
  name: id,
  icon: 'G',
  defaultRoomId: 'main',
  layout: 'scene',
  sync,
  load: async () => ({ mount: () => () => {} }),
})
const issuer = (
  sync: SyncManifest = { archetype: 'persistent-social', room, tokens: { issues: [token] } },
) => game('garden', sync)

describe('token registry', () => {
  test('derives issuers from loaded manifests with several IDs and scoped consumers', () => {
    const badge = { ...token, id: toTokenId('garden.badge') }
    const garden = issuer({
      archetype: 'persistent-social',
      room,
      tokens: { issues: [token, badge] },
    })
    const cards = game('cards', {
      archetype: 'turn-based',
      room,
      tokens: { uses: [{ id: coin, roomId: 'world' }] },
    })
    const registry = createTokenRegistry({ garden, cards })
    expect([...registry.keys()]).toEqual([coin, badge.id])
    expect(registry.get(coin)).toEqual({ gameId: 'garden', spec: token, room })
  })

  test.each([
    { ...token, id: toTokenId('other.coin') },
    { ...token, label: '' },
    { ...token, max: 0 },
    { ...token, max: -1 },
    { ...token, max: Number.POSITIVE_INFINITY },
    { ...token, max: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects invalid issuer declarations %#', (invalid) => {
    const garden = issuer({ archetype: 'persistent-social', room, tokens: { issues: [invalid] } })
    expect(() => createTokenRegistry({ garden })).toThrow()
  })

  test('requires an issuer room and rejects duplicate IDs, undeclared issuers and conflicting scopes', () => {
    expect(() =>
      createTokenRegistry({
        garden: issuer({ archetype: 'persistent-social', tokens: { issues: [token] } }),
      }),
    ).toThrow('issuer')
    expect(() =>
      createTokenRegistry({
        garden: issuer({
          archetype: 'persistent-social',
          room,
          tokens: { issues: [token, token] },
        }),
      }),
    ).toThrow('issuer')
    const uses = [{ id: coin, roomId: 'world' }]
    const cards = game('cards', { archetype: 'turn-based', room, tokens: { uses } })
    expect(() => createTokenRegistry({ cards })).toThrow('No loaded game')
    const conflict = game('cards', {
      archetype: 'turn-based',
      room,
      tokens: { uses: [...uses, { id: coin, roomId: 'other' }] },
    })
    expect(() => createTokenRegistry({ garden: issuer(), conflict })).toThrow('use declaration')
    const invalidScope = game('cards', {
      archetype: 'turn-based',
      room,
      tokens: { uses: [{ id: coin, roomId: '../world' }] },
    })
    expect(() => createTokenRegistry({ garden: issuer(), invalidScope })).toThrow('use declaration')
  })
})
