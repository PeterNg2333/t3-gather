import { createStore } from 'zustand/vanilla'
import { vi } from 'vitest'
import type {
  DataPort,
  FailHandler,
  ReceiveDoc,
  ReceiveDocs,
  StoredDoc,
} from '@/kernel/ports/data.port.ts'
import type { Interest } from '@/kernel/ports/feed.port.ts'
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
  const libraryWatches: {
    id: string
    receive: ReceiveDoc<'assetLibraries'>
    fail: FailHandler
    interest: Interest | undefined
    stop: ReturnType<typeof vi.fn>
  }[] = []
  const data = {
    watchDoc: vi.fn(
      (
        ref: { collection: string; id: string },
        receive: ReceiveDoc<'assetLibraries'>,
        fail: FailHandler,
        interest?: Interest,
      ) => {
        const stop = vi.fn()
        libraryWatches.push({ id: ref.id, receive, fail, interest, stop })
        return stop
      },
    ),
    watchQuery: vi.fn((query, receive) => {
      if (query.collection !== 'members') return vi.fn()
      receiveMembers = receive
      return stopMembers
    }),
    openGameRoom: vi.fn(() => ({ subscribe: vi.fn(), transact: vi.fn() })),
    openPartitionedRoom: vi.fn(() => ({
      watchBoard: vi.fn(() => vi.fn()),
      watchPart: vi.fn(() => vi.fn()),
      watchBalance: vi.fn(() => vi.fn()),
      transact: vi.fn(async () => {}),
    })),
    add: vi.fn(async () => 'invite-1'),
  }
  const presence = {
    roster: { get: () => roster.getState(), subscribe: (listener) => roster.subscribe(listener) },
    setRosterMembers: vi.fn(),
    watchStatus: vi.fn((_uid, receive) => {
      receive(null)
      return () => {}
    }),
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
    libraryWatches,
    signOut: () => store.setState(null, true),
    signIn: () => store.setState(session, true),
    setRoster: (next: Roster) => roster.setState(next, true),
    setMembers: (docs: readonly StoredDoc<MemberDoc>[]) => receiveMembers(docs),
  }
}

export { createFakeSession, member }
