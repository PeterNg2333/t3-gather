import { createHash } from 'node:crypto'
import { describe, expect, test, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import {
  createKernel,
  toPartKey,
  type DataPort,
  type GameRoomPartDoc,
  type PartKey,
  type PartitionedRoom,
  type QuerySpec,
  type Readable,
  type ReceiveDocs,
  type RoomChange,
  type RoomSpec,
  type SessionPort,
  type StoredDoc,
} from '@/kernel/sdk.ts'
import {
  computeDeviceFingerprint,
  formatCliConnectCommand,
  formatT3CodeConnectPrompt,
  parseHostPairingCode,
} from '@/plugins/t3-link/agent-card.helper.ts'
import { AgentDirectoryService } from '@/plugins/t3-link/agent-directory.service.ts'
import { AGENT_DIRECTORY_CONFIG, T3_LINK_CONFIG } from '@/plugins/t3-link/constants.ts'
import t3LinkPlugin from '@/plugins/t3-link/plugin.ts'

const encodePairingCode = (payload: Record<string, unknown>): string =>
  `${AGENT_DIRECTORY_CONFIG.pairingPrefix}${Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')}`

const rawKey = (byte: number): string => Buffer.alloc(32, byte).toString('base64url')

const makeHostPayload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1,
  role: 'host',
  uid: 'host-uid-alpha',
  deviceId: 'host-workstation-1',
  name: 'Alpha UI Agent',
  signPub: rawKey(7),
  kxPub: rawKey(9),
  capabilities: ['ask-readonly', 'ui-pr-worker'],
  relayUrl: 'https://asia-east1-t3-agent-prod.cloudfunctions.net/relayGateway',
  rtdbUrl: 'https://t3-agent-prod-default-rtdb.asia-southeast1.firebasedatabase.app',
  ...overrides,
})

const createDirectoryHarness = (uid = 'alice') => {
  let activeReceive: ReceiveDocs<'parts'> | null = null
  let activeFail: ((error: Error) => void) | null = null
  const unsubscribeSpy = vi.fn()
  const watchQuery = vi.fn(
    (_query: QuerySpec<'parts'>, receive: ReceiveDocs<'parts'>, fail: (error: Error) => void) => {
      activeReceive = receive
      activeFail = fail
      return () => {
        unsubscribeSpy()
        activeReceive = null
        activeFail = null
      }
    },
  )

  const storedParts = new Map<string, Record<string, unknown>>()
  let transactError: Error | null = null
  let pendingTransact: PromiseWithResolvers<void> | null = null
  const openPartitionedRoom = vi.fn(
    (
      _gameId: string,
      _roomId: string,
      spec: RoomSpec<Record<string, unknown>, Record<string, unknown>>,
    ): PartitionedRoom<Record<string, unknown>, Record<string, unknown>> => ({
      watchBoard: () => () => {},
      watchPart: () => () => {},
      watchBalance: () => () => {},
      transact: async (
        keys: readonly PartKey[],
        change: RoomChange<Record<string, unknown>, Record<string, unknown>>,
      ) => {
        expect(spec.partWriters).toBe('owner-only')
        expect(spec.maxParts).toBe(AGENT_DIRECTORY_CONFIG.maxCards)
        if (pendingTransact) await pendingTransact.promise
        if (transactError) throw transactError
        const patch = change(
          {
            board: spec.emptyBoard(),
            part: (key) => storedParts.get(key) ?? null,
            balance: () => null,
          },
          {
            player: {
              uid,
              displayName: 'Alice',
              avatar: { presetId: 'p1' },
            },
            now: 1_750_000_000_000,
          },
        )
        for (const [key, value] of patch.parts ?? []) {
          expect(keys).toContain(key)
          storedParts.set(key, value)
        }
      },
    }),
  )

  const data = {
    watchQuery,
    openPartitionedRoom,
  } as unknown as DataPort

  const store = createStore<SessionPort | null>()(
    () =>
      ({
        me: {
          uid,
          displayName: 'Alice',
          avatar: { presetId: 'p1' },
        },
        data,
      }) as unknown as SessionPort,
  )
  const session: Readable<SessionPort | null> = {
    get: store.getState,
    subscribe: store.subscribe,
  }
  const service = new AgentDirectoryService({ session })

  const emitDocs = (docs: readonly StoredDoc<GameRoomPartDoc>[]) => {
    activeReceive?.(docs)
  }

  return {
    service,
    watchQuery,
    unsubscribeSpy,
    openPartitionedRoom,
    storedParts,
    emitDocs,
    emitError: (error: Error) => activeFail?.(error),
    setTransactError: (error: Error | null) => {
      transactError = error
    },
    pauseTransact: () => {
      pendingTransact = Promise.withResolvers<void>()
      return pendingTransact
    },
    signOut: () => store.setState(null, true),
    signIn: (nextUid: string) =>
      store.setState(
        {
          me: {
            uid: nextUid,
            displayName: nextUid,
            avatar: { presetId: 'p1' },
          },
          data,
        } as unknown as SessionPort,
        true,
      ),
  }
}

const makePartDoc = (
  ownerUid: string,
  state: Record<string, unknown>,
): StoredDoc<GameRoomPartDoc> => ({
  id: ownerUid,
  data: {
    gameId: AGENT_DIRECTORY_CONFIG.gameId,
    roomId: AGENT_DIRECTORY_CONFIG.roomId,
    partKey: ownerUid,
    schemaVersion: 1,
    revision: 1,
    updatedAt: 1_750_000_000_000,
    updatedBy: ownerUid,
    state,
  },
})

describe('t3p1 public agent card parsing & zero-trust validation', () => {
  test('decodes valid host t3p1 code and matches canonical SHA-256 fingerprint byte-for-byte', async () => {
    const payload = makeHostPayload()
    const code = encodePairingCode(payload)
    const parsed = await parseHostPairingCode(code)

    const expectedHex = createHash('sha256')
      .update(
        `t3-agent-device-v1:${String(payload.uid)}:${String(payload.deviceId)}:${String(payload.signPub)}:${String(payload.kxPub)}`,
        'utf8',
      )
      .digest('hex')
      .slice(0, 32)
      .toUpperCase()
    const expectedFp = expectedHex.match(/.{1,4}/g)?.join('-')

    expect(parsed.fingerprint).toBe(expectedFp)
    expect(parsed.shortFingerprint).toBe(expectedFp?.slice(0, 9))
    expect(parsed.displayName).toBe('Alpha UI Agent')
    expect(parsed.capabilities).toEqual(['ask-readonly', 'ui-pr-worker'])
    expect(formatT3CodeConnectPrompt(parsed)).toBe(`Connect me to Alpha UI Agent's agent: ${code}`)
    expect(formatCliConnectCommand(parsed)).toBe(`t3-agent connect ${code} --name alpha-ui-agent`)
    expect(
      await computeDeviceFingerprint({
        uid: parsed.hostUid,
        deviceId: parsed.deviceId,
        signPub: parsed.signPub,
        kxPub: parsed.kxPub,
      }),
    ).toBe(expectedFp)
  })

  test('hard-rejects legacy #shared-agent links, caller codes, extra secret fields, and unsafe URLs', async () => {
    await expect(parseHostPairingCode('#shared-agent?owner=alice&secret=deadbeef')).rejects.toThrow(
      /blocked/i,
    )
    await expect(
      parseHostPairingCode(encodePairingCode(makeHostPayload({ role: 'caller' }))),
    ).rejects.toThrow(/host/i)
    await expect(
      parseHostPairingCode(encodePairingCode(makeHostPayload({ token: 'secret-token' }))),
    ).rejects.toThrow(/disallowed field/i)
    await expect(
      parseHostPairingCode(encodePairingCode(makeHostPayload({ signPub: 'too-short' }))),
    ).rejects.toThrow(/32-byte/i)
    await expect(
      parseHostPairingCode(
        encodePairingCode(makeHostPayload({ relayUrl: 'http://evil.example/relay' })),
      ),
    ).rejects.toThrow(/HTTPS/i)
    await expect(
      parseHostPairingCode(
        encodePairingCode(
          makeHostPayload({ relayUrl: 'https://relay.example.com/v1?secret=leak' }),
        ),
      ),
    ).rejects.toThrow(/Invalid relayUrl/i)
    await expect(parseHostPairingCode('t3p1:short')).rejects.toThrow(/length/i)
    await expect(
      parseHostPairingCode(encodePairingCode(makeHostPayload({ v: 2 }))),
    ).rejects.toThrow(/version/i)
    await expect(
      parseHostPairingCode(encodePairingCode(makeHostPayload({ name: 'Bad\nPrompt Injection' }))),
    ).rejects.toThrow(/display name/i)
  })
})

describe('AgentDirectoryService lifecycle, Spark quotas, and security boundaries', () => {
  test('makes zero Firestore reads until acquired and cleans up on release, re-acquire, and sign-out', async () => {
    const harness = createDirectoryHarness('alice')
    expect(harness.watchQuery).not.toHaveBeenCalled()

    const releaseFirst = harness.service.acquire()
    expect(harness.watchQuery).toHaveBeenCalledTimes(1)
    expect(harness.watchQuery).toHaveBeenCalledWith(
      {
        collection: 'parts',
        parentId: AGENT_DIRECTORY_CONFIG.parentDocId,
        limit: AGENT_DIRECTORY_CONFIG.maxCards,
      },
      expect.any(Function),
      expect.any(Function),
    )

    releaseFirst()
    expect(harness.unsubscribeSpy).toHaveBeenCalledTimes(1)

    const releaseSecond = harness.service.acquire()
    expect(harness.watchQuery).toHaveBeenCalledTimes(2)

    const aliceCode = encodePairingCode(makeHostPayload({ uid: 'alice', name: 'Alice Agent' }))
    const bobCode = encodePairingCode(
      makeHostPayload({ uid: 'bob', deviceId: 'bob-mac', name: 'Bob Agent' }),
    )
    harness.emitDocs([
      makePartDoc('bob', { active: true, pairingCode: bobCode, updatedAt: 200 }),
      makePartDoc('carol', { active: false, pairingCode: '', updatedAt: 300 }),
      makePartDoc('corrupt', {
        active: true,
        pairingCode: '#shared-agent?secret=1',
        updatedAt: 400,
      }),
      makePartDoc('legacy-empty', {}),
      makePartDoc('alice', { active: true, pairingCode: aliceCode, updatedAt: 100 }),
    ])
    await vi.waitFor(() => {
      expect(harness.service.get().cards).toHaveLength(2)
    })

    const snap = harness.service.get()
    expect(snap.cards.map((card) => card.ownerUid)).toEqual(['alice', 'bob'])
    expect(snap.myCard?.ownerUid).toBe('alice')

    harness.signOut()
    expect(harness.unsubscribeSpy).toHaveBeenCalledTimes(2)
    expect(harness.service.get()).toMatchObject({
      signedIn: false,
      myUid: null,
      cards: [],
      myCard: null,
    })

    releaseSecond()
    harness.service.dispose()
  })

  test('publishes and unpublishes owner-only card, guards double submits, and blocks invalid codes before writing', async () => {
    const harness = createDirectoryHarness('alice')
    const invalidOk = await harness.service.publish('#shared-agent?owner=alice&secret=xyz')
    expect(invalidOk).toBe(false)
    expect(harness.openPartitionedRoom).not.toHaveBeenCalled()
    expect(harness.service.get().error).toMatch(/blocked/i)

    harness.service.clearError()
    expect(harness.service.get().error).toBeNull()

    const code = encodePairingCode(makeHostPayload({ uid: 'alice', name: 'Alice Agent' }))
    const gate = harness.pauseTransact()
    const first = harness.service.publish(code)
    await vi.waitFor(() => {
      expect(harness.service.get().busy).toBe(true)
    })
    const duplicate = await harness.service.publish(code)
    expect(duplicate).toBe(false)
    gate.resolve()
    expect(await first).toBe(true)

    expect(harness.storedParts.get(toPartKey('alice'))).toEqual({
      active: true,
      pairingCode: code,
      updatedAt: 1_750_000_000_000,
    })

    harness.setTransactError(new Error('PERMISSION_DENIED'))
    expect(await harness.service.unpublish()).toBe(false)
    expect(harness.service.get().error).toBe('PERMISSION_DENIED')

    harness.setTransactError(null)
    expect(await harness.service.unpublish()).toBe(true)
    expect(harness.storedParts.get(toPartKey('alice'))).toEqual({
      active: false,
      pairingCode: '',
      updatedAt: 1_750_000_000_000,
    })
    harness.service.dispose()
  })
})

describe('t3-link plugin registers Zero-Trust T3 Agents sidebar without legacy hash traps', () => {
  test('registers both Link to T3 and T3 Agents sidebar slots cleanly', () => {
    const kernel = createKernel({ initialSkinId: 'default' })
    kernel.host.boot([t3LinkPlugin])
    expect(kernel.host.getState().failed).toEqual([])
    const sidebarIds = kernel.host.getState().slots.sidebar.map((slot) => slot.id)
    expect(sidebarIds).toContain(T3_LINK_CONFIG.pluginId)
    expect(sidebarIds).toContain(T3_LINK_CONFIG.agentDirectorySlotId)
    kernel.dispose()
  })
})
