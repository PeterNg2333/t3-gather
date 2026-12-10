import { createStore } from 'zustand/vanilla'
import { vi } from 'vitest'
import type { DataPort, ReceiveDocs, StoredDoc } from '@/kernel/ports/data.port.ts'
import type { PresencePort, Roster } from '@/kernel/ports/presence.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { MemberDoc } from '@/shared/data/member.dto.ts'
import type { Readable } from '@/shared/types.ts'

const member = (displayName: string): MemberDoc => ({
  displayName,
  avatar: { presetId: 'default' },
  createdAt: 1,
  updatedAt: 1,
})

const createFakeSession = (uid = 'alice') => {
  const roster = createStore<Roster>()(() => ({}))
  let receiveMembers!: ReceiveDocs<'members'>
  const stopMembers = vi.fn()
  const data = {
    watchQuery: vi.fn((query, receive) => {
      if (query.collection !== 'members') return vi.fn()
      receiveMembers = receive
      return stopMembers
    }),
    openGameRoom: vi.fn(() => ({ subscribe: vi.fn(), transact: vi.fn() })),
    openPartitionedRoom: vi.fn(() => ({
      watchBoard: vi.fn(),
      watchPart: vi.fn(),
      transact: vi.fn(),
    })),
    add: vi.fn(async () => 'invite-1'),
  }
  const presence = {
    roster: { get: () => roster.getState(), subscribe: (listener) => roster.subscribe(listener) },
    now: () => 1_000,
    setLocation: vi.fn(async () => {}),
    setT3Activity: vi.fn(async () => {}),
    setInGame: vi.fn(),
    watchInteractions: vi.fn((_skinId, receive) => {
      receive({})
      return () => {}
    }),
  } satisfies Partial<PresencePort>
  const session: SessionPort = {
    me: { uid, displayName: 'Alice', avatar: { presetId: 'default' } },
    data: data as unknown as DataPort,
    presence: presence as unknown as PresencePort,
  }
  const store = createStore<SessionPort | null>()(() => session)
  const readable: Readable<SessionPort | null> = {
    get: () => store.getState(),
    subscribe: (listener) => store.subscribe(listener),
  }
  return {
    session,
    readable,
    data,
    presence,
    stopMembers,
    signOut: () => store.setState(null, true),
    signIn: () => store.setState(session, true),
    setRoster: (next: Roster) => roster.setState(next, true),
    setMembers: (docs: readonly StoredDoc<MemberDoc>[]) => receiveMembers(docs),
  }
}

export { createFakeSession, member }
