import * as z from 'zod/mini'
import { createStore, type StoreApi } from 'zustand/vanilla'
import {
  toPartKey,
  type Dispose,
  type GameRoomPartDoc,
  type Readable,
  type RoomSpec,
  type SessionPort,
  type StoredDoc,
} from '@/kernel/sdk.ts'
import { parseHostPairingCode } from './agent-card.helper.ts'
import { AGENT_DIRECTORY_CONFIG } from './constants.ts'
import type { AgentDirectorySnapshot, PublishedAgentCard } from './types.ts'

const DirectoryBoardSchema = z.object({
  updatedAt: z.optional(z.number()),
})

const DirectoryPartSchema = z.object({
  active: z.boolean(),
  pairingCode: z.string(),
  updatedAt: z.number(),
})

type DirectoryBoard = z.infer<typeof DirectoryBoardSchema>
type DirectoryPart = z.infer<typeof DirectoryPartSchema>

const DIRECTORY_ROOM_SPEC: RoomSpec<DirectoryBoard, DirectoryPart> = {
  schemaVersion: AGENT_DIRECTORY_CONFIG.schemaVersion,
  board: DirectoryBoardSchema,
  part: DirectoryPartSchema,
  emptyBoard: () => ({}),
  maxParts: AGENT_DIRECTORY_CONFIG.maxCards,
  partWriters: 'owner-only',
}

const INITIAL_SNAPSHOT: AgentDirectorySnapshot = {
  signedIn: false,
  myUid: null,
  cards: [],
  myCard: null,
  loading: false,
  busy: false,
  error: null,
}

const sortCards = (
  cards: readonly PublishedAgentCard[],
  myUid: string | null,
): PublishedAgentCard[] =>
  [...cards].sort((left, right) => {
    if (left.ownerUid === myUid && right.ownerUid !== myUid) return -1
    if (right.ownerUid === myUid && left.ownerUid !== myUid) return 1
    return right.updatedAt - left.updatedAt
  })

const decodeCardDocs = async (
  docs: readonly StoredDoc<GameRoomPartDoc>[],
): Promise<PublishedAgentCard[]> => {
  const results = await Promise.all(
    docs.map(async (entry): Promise<PublishedAgentCard | null> => {
      const parsedState = DirectoryPartSchema.safeParse(entry.data.state)
      if (!parsedState.success || !parsedState.data.active) return null
      try {
        const parsedCode = await parseHostPairingCode(parsedState.data.pairingCode)
        return {
          ...parsedCode,
          ownerUid: entry.id,
          updatedAt: parsedState.data.updatedAt,
        }
      } catch {
        return null
      }
    }),
  )
  return results.filter((card): card is PublishedAgentCard => card !== null)
}

class AgentDirectoryService implements Readable<AgentDirectorySnapshot> {
  private readonly session: Readable<SessionPort | null>
  private readonly store: StoreApi<AgentDirectorySnapshot>
  private readonly stopSession: Dispose
  private stopWatch: Dispose | null = null
  private activeUid: string | null = null
  private watchers = 0
  private decodeSeq = 0
  private disposed = false

  constructor({ session }: { session: Readable<SessionPort | null> }) {
    this.session = session
    this.store = createStore<AgentDirectorySnapshot>()(() => INITIAL_SNAPSHOT)
    this.stopSession = session.subscribe(() => this.syncSession())
    this.syncSession()
  }

  readonly get = (): AgentDirectorySnapshot => this.store.getState()

  readonly subscribe = (listener: (snapshot: AgentDirectorySnapshot) => void): Dispose =>
    this.store.subscribe((snapshot) => listener(snapshot))

  acquire(): Dispose {
    if (this.disposed) return () => {}
    this.watchers += 1
    this.ensureWatch()
    let released = false
    return () => {
      if (released) return
      released = true
      this.watchers = Math.max(0, this.watchers - 1)
      if (this.watchers === 0) this.teardownWatch()
    }
  }

  async publish(rawPairingCode: string): Promise<boolean> {
    const current = this.session.get()
    if (!current || this.store.getState().busy) return false
    let parsedCode
    try {
      parsedCode = await parseHostPairingCode(rawPairingCode)
    } catch (error) {
      this.patch({ error: error instanceof Error ? error.message : 'Invalid pairing code.' })
      return false
    }
    return this.writeOwnPart(current, (now) => ({
      active: true,
      pairingCode: parsedCode.code,
      updatedAt: now,
    }))
  }

  async unpublish(): Promise<boolean> {
    const current = this.session.get()
    if (!current || this.store.getState().busy) return false
    return this.writeOwnPart(current, (now) => ({
      active: false,
      pairingCode: '',
      updatedAt: now,
    }))
  }

  clearError(): void {
    if (this.store.getState().error !== null) this.patch({ error: null })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.watchers = 0
    this.teardownWatch()
    this.stopSession()
    this.store.setState(INITIAL_SNAPSHOT, true)
  }

  private async writeOwnPart(
    session: SessionPort,
    createPart: (now: number) => DirectoryPart,
  ): Promise<boolean> {
    this.patch({ busy: true, error: null })
    try {
      const room = session.data.openPartitionedRoom(
        AGENT_DIRECTORY_CONFIG.gameId,
        AGENT_DIRECTORY_CONFIG.roomId,
        DIRECTORY_ROOM_SPEC,
      )
      const ownKey = toPartKey(session.me.uid)
      await room.transact([ownKey], (_view, turn) => ({
        parts: new Map([[ownKey, createPart(turn.now)]]),
      }))
      if (!this.disposed) this.patch({ busy: false, error: null })
      return true
    } catch (error) {
      if (!this.disposed) {
        this.patch({
          busy: false,
          error: error instanceof Error ? error.message : 'Could not update your agent card.',
        })
      }
      return false
    }
  }

  private syncSession(): void {
    if (this.disposed) return
    const nextUid = this.session.get()?.me.uid ?? null
    if (nextUid === this.activeUid) return
    this.activeUid = nextUid
    this.teardownWatch()
    if (!nextUid) {
      this.store.setState(INITIAL_SNAPSHOT, true)
      return
    }
    this.store.setState({ ...INITIAL_SNAPSHOT, signedIn: true, myUid: nextUid }, true)
    this.ensureWatch()
  }

  private ensureWatch(): void {
    if (this.disposed || this.watchers === 0 || this.stopWatch) return
    const current = this.session.get()
    if (!current) return
    this.patch({ loading: true, error: null })
    const expectedUid = current.me.uid
    this.stopWatch = current.data.watchQuery(
      {
        collection: 'parts',
        parentId: AGENT_DIRECTORY_CONFIG.parentDocId,
        limit: AGENT_DIRECTORY_CONFIG.maxCards,
      },
      (docs) => {
        const seq = ++this.decodeSeq
        void decodeCardDocs(docs).then((decoded) => {
          if (this.disposed || seq !== this.decodeSeq || this.activeUid !== expectedUid) return
          const sorted = sortCards(decoded, expectedUid)
          const myCard = sorted.find((card) => card.ownerUid === expectedUid) ?? null
          this.patch({ cards: sorted, myCard, loading: false, error: null })
        })
      },
      (error) => {
        if (this.disposed || this.activeUid !== expectedUid) return
        this.patch({
          loading: false,
          error: error.message || 'Could not load public agent cards.',
        })
      },
    )
  }

  private teardownWatch(): void {
    this.decodeSeq += 1
    if (this.stopWatch) {
      this.stopWatch()
      this.stopWatch = null
    }
  }

  private patch(next: Partial<AgentDirectorySnapshot>): void {
    this.store.setState({ ...this.store.getState(), ...next }, true)
  }
}

export { AgentDirectoryService, DIRECTORY_ROOM_SPEC }
