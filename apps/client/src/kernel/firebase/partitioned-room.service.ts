import type * as z from 'zod/mini'
import { FIRESTORE_ERRORS, GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import {
  SERVER_TIME,
  type DataPort,
  type DataTransaction,
  type DocRef,
  type WriteDoc,
} from '@/kernel/ports/data.port.ts'
import type {
  PartitionedRoom,
  RoomChange,
  RoomFailHandler,
  RoomPatch,
  RoomSpec,
  RoomView,
  Turn,
} from '@/kernel/ports/room.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import { isPartKey, type PartKey } from '@/shared/data/part-key.dto.ts'
import type { Dispose, User } from '@/shared/types.ts'

interface PartitionedRoomOptions<TBoard, TPart> {
  gameId: string
  roomId: string
  spec: RoomSpec<TBoard, TPart>
  player(): User
  now(): number
}

interface StoredEnvelope {
  revision: number
  schemaVersion: number
  state: Record<string, unknown>
}

interface PartRead<TPart> {
  stored: StoredEnvelope | null
  value: TPart | null
  migrated: boolean
}

interface TurnRead<TBoard, TPart> {
  boardStored: StoredEnvelope | null
  board: TBoard
  parts: Map<PartKey, PartRead<TPart>>
}

interface ReadRevisions {
  board: number | null
  parts: Map<PartKey, number>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const sameValue = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right)

const isPositiveInt = (value: number): boolean => Number.isInteger(value) && value >= 1

class PartitionedRoomService<TBoard, TPart> implements PartitionedRoom<TBoard, TPart> {
  private readonly data: DataPort
  private readonly options: PartitionedRoomOptions<TBoard, TPart>
  private readonly boardRef: DocRef<'gameRooms'>
  private readonly legacyRef: DocRef<'gameRooms'> | null
  private legacyState: Promise<unknown> | null = null

  constructor(data: DataPort, options: PartitionedRoomOptions<TBoard, TPart>) {
    const { gameId, roomId, spec } = options
    if (!SHARED_PATTERNS.pluginId.test(gameId)) {
      throw new Error(`Invalid game ID "${gameId}"`)
    }
    if (!SHARED_PATTERNS.roomId.test(roomId)) {
      throw new Error(`Invalid room ID "${roomId}"`)
    }
    if (!isPositiveInt(spec.schemaVersion) || !isPositiveInt(spec.maxParts)) {
      throw new Error('Room schemaVersion and maxParts must be positive integers')
    }
    const legacyRoomId = spec.legacy?.roomId
    if (legacyRoomId !== undefined && !SHARED_PATTERNS.roomId.test(legacyRoomId)) {
      throw new Error(`Invalid legacy room ID "${legacyRoomId}"`)
    }
    if (legacyRoomId === roomId) {
      throw new Error('A partitioned room needs a room ID different from its legacy room')
    }
    this.data = data
    this.options = options
    this.boardRef = { collection: 'gameRooms', id: this.roomDocId(roomId) }
    this.legacyRef =
      legacyRoomId === undefined
        ? null
        : { collection: 'gameRooms', id: this.roomDocId(legacyRoomId) }
  }

  watchBoard(receive: (board: TBoard) => void, fail: RoomFailHandler): Dispose {
    const { spec } = this.options
    return this.data.watchDoc(
      this.boardRef,
      (stored) => {
        try {
          receive(stored ? this.decode(spec.board, stored, this.boardRef.id) : spec.emptyBoard())
        } catch (error) {
          fail(error instanceof Error ? error : new Error(String(error)))
        }
      },
      fail,
    )
  }

  watchPart(key: PartKey, receive: (part: TPart | null) => void, fail: RoomFailHandler): Dispose {
    this.assertKey(key)
    let latest = 0
    let open = true
    const stop = this.data.watchDoc(
      this.partRef(key),
      (stored) => {
        latest += 1
        const sequence = latest
        if (stored) {
          try {
            receive(this.decode(this.options.spec.part, stored, key))
          } catch (error) {
            fail(error instanceof Error ? error : new Error(String(error)))
          }
          return
        }
        void this.readLegacyOnce().then(
          (legacyState) => {
            if (open && sequence === latest) {
              receive(this.legacyPart(legacyState, key))
            }
          },
          (error: unknown) => fail(error instanceof Error ? error : new Error(String(error))),
        )
      },
      fail,
    )
    return () => {
      open = false
      stop()
    }
  }

  async transact(keys: readonly PartKey[], change: RoomChange<TBoard, TPart>): Promise<void> {
    const unique = [...new Set(keys)]
    if (unique.length > GAME_ROOMS.maxTurnKeys) {
      throw new Error(`A room turn reads at most ${GAME_ROOMS.maxTurnKeys} parts`)
    }
    unique.forEach((key) => this.assertKey(key))
    return this.attemptTurn(unique, change, 1)
  }

  private async attemptTurn(
    keys: readonly PartKey[],
    change: RoomChange<TBoard, TPart>,
    attempt: number,
  ): Promise<void> {
    const revisions: ReadRevisions = { board: null, parts: new Map() }
    try {
      await this.data.transact(async (transaction) => {
        revisions.board = null
        revisions.parts.clear()
        const read = await this.readTurn(transaction, keys, revisions)
        const turn: Turn = { player: this.options.player(), now: this.options.now() }
        const patch = change(this.viewOf(read), turn)
        this.writeTurn(transaction, read, patch, turn)
      })
    } catch (error) {
      if (attempt < GAME_ROOMS.maxAttempts && (await this.wasOvertaken(error, revisions))) {
        return this.attemptTurn(keys, change, attempt + 1)
      }
      throw error
    }
  }

  private async readTurn(
    transaction: DataTransaction,
    keys: readonly PartKey[],
    revisions: ReadRevisions,
  ): Promise<TurnRead<TBoard, TPart>> {
    const { spec } = this.options
    const [boardStored, ...partsStored] = await Promise.all([
      transaction.get(this.boardRef),
      ...keys.map((key) => transaction.get(this.partRef(key))),
    ])
    revisions.board = boardStored?.revision ?? 0
    this.assertWriters(boardStored?.partWriters)
    const board = boardStored
      ? this.decode(spec.board, boardStored, this.boardRef.id)
      : spec.emptyBoard()
    const missing = keys.some((_, index) => !partsStored[index])
    const legacyState = missing ? await this.readLegacy(transaction) : null
    const parts = new Map<PartKey, PartRead<TPart>>()
    keys.forEach((key, index) => {
      const stored = partsStored[index] ?? null
      revisions.parts.set(key, stored?.revision ?? 0)
      const migratedValue = stored ? null : this.legacyPart(legacyState, key)
      parts.set(key, {
        stored,
        value: stored ? this.decode(spec.part, stored, key) : migratedValue,
        migrated: migratedValue !== null,
      })
    })
    return { boardStored, board, parts }
  }

  private viewOf(read: TurnRead<TBoard, TPart>): RoomView<TBoard, TPart> {
    return {
      board: read.board,
      part: (key) => {
        const found = read.parts.get(key)
        if (!found) {
          throw new Error(`Part "${key}" was not read in this turn`)
        }
        return found.value
      },
    }
  }

  private writeTurn(
    transaction: DataTransaction,
    read: TurnRead<TBoard, TPart>,
    patch: RoomPatch<TBoard, TPart>,
    turn: Turn,
  ): void {
    const partWrites = this.partWrites(read, patch, turn)
    const boardChanged =
      patch.board !== undefined && (!read.boardStored || !sameValue(patch.board, read.board))
    if (boardChanged || (!read.boardStored && partWrites.length > 0)) {
      const state = this.encode(this.options.spec.board, patch.board ?? read.board, 'board')
      transaction.set(this.boardRef, {
        ...this.envelope(read.boardStored, state, turn),
        ...(this.options.spec.partWriters === 'owner-only' ? { partWriters: 'owner-only' } : {}),
      })
    }
    partWrites.forEach(([key, value]) => {
      const state = this.encode(this.options.spec.part, value, key)
      if (Object.keys(state).length > GAME_ROOMS.maxPartStateKeys) {
        throw new Error(`Part "${key}" has more than ${GAME_ROOMS.maxPartStateKeys} fields`)
      }
      if (JSON.stringify(state).length > GAME_ROOMS.maxPartChars) {
        throw new Error(`Part "${key}" is larger than ${GAME_ROOMS.maxPartChars} characters`)
      }
      transaction.set(this.partRef(key), {
        ...this.envelope(read.parts.get(key)?.stored ?? null, state, turn),
        partKey: key,
      })
    })
  }

  private partWrites(
    read: TurnRead<TBoard, TPart>,
    patch: RoomPatch<TBoard, TPart>,
    turn: Turn,
  ): [PartKey, TPart][] {
    const patched = patch.parts ?? new Map<PartKey, TPart>()
    const writes: [PartKey, TPart][] = []
    patched.forEach((next, key) => {
      const current = read.parts.get(key)
      if (!current) {
        throw new Error(`Part "${key}" is not in this turn's keys`)
      }
      if (!this.canWrite(key, turn.player)) {
        throw new Error(`Only the owner can write part "${key}"`)
      }
      if (!current.stored || !sameValue(next, current.value)) {
        writes.push([key, next])
      }
    })
    read.parts.forEach((current, key) => {
      if (!patched.has(key) && current.migrated && current.value !== null) {
        if (this.canWrite(key, turn.player)) {
          writes.push([key, current.value])
        }
      }
    })
    return writes
  }

  private envelope(
    stored: StoredEnvelope | null,
    state: Record<string, unknown>,
    turn: Turn,
  ): Omit<WriteDoc<'parts'>, 'partKey'> {
    const { gameId, roomId, spec } = this.options
    return {
      gameId,
      roomId,
      schemaVersion: spec.schemaVersion,
      revision: (stored?.revision ?? 0) + 1,
      updatedAt: SERVER_TIME,
      updatedBy: turn.player.uid,
      state,
    }
  }

  private canWrite(key: PartKey, player: User): boolean {
    return this.options.spec.partWriters === 'any-member' || key === player.uid
  }

  private assertKey(key: PartKey): void {
    if (!isPartKey(key)) {
      throw new Error(`Invalid part key "${String(key)}"`)
    }
  }

  private assertWriters(stored: string | undefined): void {
    if (stored !== undefined && stored !== this.options.spec.partWriters) {
      throw new Error(`Room ${this.boardRef.id} uses partWriters "${stored}"`)
    }
  }

  private decode<TValue>(schema: z.ZodMiniType<TValue>, stored: StoredEnvelope, label: string) {
    if (stored.schemaVersion > this.options.spec.schemaVersion) {
      throw new Error(`${label} uses a newer schema version ${stored.schemaVersion}`)
    }
    const parsed = schema.safeParse(stored.state)
    if (!parsed.success) {
      throw new Error(`${label} does not match its schema`)
    }
    return parsed.data
  }

  private encode<TValue>(
    schema: z.ZodMiniType<TValue>,
    value: TValue,
    label: string,
  ): Record<string, unknown> {
    const parsed = schema.safeParse(value)
    if (!parsed.success || !isRecord(parsed.data)) {
      throw new Error(`${label} must be an object that matches its schema`)
    }
    return parsed.data
  }

  private legacyPart(legacyState: unknown, key: PartKey): TPart | null {
    const legacy = this.options.spec.legacy
    if (!legacy || legacyState === null || legacyState === undefined) {
      return null
    }
    const parsed = this.options.spec.part.safeParse(legacy.readPart(legacyState, key))
    return parsed.success ? parsed.data : null
  }

  private async readLegacy(transaction: DataTransaction): Promise<unknown> {
    if (!this.legacyRef) {
      return null
    }
    const stored = await transaction.get(this.legacyRef)
    return stored?.state ?? null
  }

  private readLegacyOnce(): Promise<unknown> {
    if (!this.legacyRef) {
      return Promise.resolve(null)
    }
    this.legacyState ??= this.data
      .transact((transaction) => this.readLegacy(transaction))
      .catch((error: unknown) => {
        this.legacyState = null
        throw error
      })
    return this.legacyState
  }

  private async wasOvertaken(error: unknown, revisions: ReadRevisions): Promise<boolean> {
    const code = (error as { code?: unknown } | null)?.code
    const readBoard = revisions.board
    if (code !== FIRESTORE_ERRORS.permissionDenied || readBoard === null) {
      return false
    }
    return this.data.transact(async (transaction) => {
      const [board, ...parts] = await Promise.all([
        transaction.get(this.boardRef),
        ...[...revisions.parts.keys()].map((key) => transaction.get(this.partRef(key))),
      ])
      const readParts = [...revisions.parts.values()]
      return (
        (board?.revision ?? 0) !== readBoard ||
        parts.some((part, index) => (part?.revision ?? 0) !== readParts[index])
      )
    })
  }

  private roomDocId(roomId: string): string {
    return `${this.options.gameId}${GAME_ROOMS.idSeparator}${roomId}`
  }

  private partRef(key: PartKey): DocRef<'parts'> {
    return { collection: 'parts', parentId: this.boardRef.id, id: key }
  }
}

export { PartitionedRoomService }
export type { PartitionedRoomOptions }
