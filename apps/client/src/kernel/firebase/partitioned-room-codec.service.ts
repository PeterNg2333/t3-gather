import type * as z from 'zod/mini'
import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import { assertTokenSpec } from '@/kernel/host/token-policy.helper.ts'
import {
  SERVER_TIME,
  type DataPort,
  type DataTransaction,
  type DocRef,
  type WriteDoc,
} from '@/kernel/ports/data.port.ts'
import type { Interest, RoomFailHandler, Turn } from '@/kernel/ports/room.port.ts'
import type { TokenSpec } from '@/kernel/ports/tokens.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import { isPartKey, type PartKey } from '@/shared/data/part-key.dto.ts'
import { isTokenId, type TokenId } from '@/shared/data/token-id.dto.ts'
import type { Dispose, User } from '@/shared/types.ts'
import { asError, isRecord, refKey, validAmount } from './partitioned-room.helper.ts'
import type {
  PartitionedRoomOptions,
  ReadRevisions,
  RoomRef,
  StoredEnvelope,
} from './partitioned-room.types.ts'

class PartitionedRoomCodec<TBoard, TPart> {
  readonly boardRef: DocRef<'gameRooms'>
  readonly legacyRef: DocRef<'gameRooms'> | null
  private legacyState: Promise<unknown> | null = null
  constructor(
    private readonly data: DataPort,
    readonly options: PartitionedRoomOptions<TBoard, TPart>,
  ) {
    const { gameId, roomId, spec } = options
    if (!SHARED_PATTERNS.pluginId.test(gameId)) throw new Error(`Invalid game ID "${gameId}"`)
    if (!SHARED_PATTERNS.roomId.test(roomId)) throw new Error(`Invalid room ID "${roomId}"`)
    if (
      !Number.isInteger(spec.schemaVersion) ||
      spec.schemaVersion < 1 ||
      !Number.isInteger(spec.maxParts) ||
      spec.maxParts < 1 ||
      spec.maxParts > GAME_ROOMS.maxParts
    )
      throw new Error(
        `Room schemaVersion must be positive and maxParts must be between 1 and ${GAME_ROOMS.maxParts}`,
      )
    if (spec.partWriters !== 'owner-only' && spec.partWriters !== 'any-member')
      throw new Error('Invalid part writer policy')
    const legacyRoomId = spec.legacy?.roomId ?? roomId
    if (!SHARED_PATTERNS.roomId.test(legacyRoomId))
      throw new Error(`Invalid legacy room ID "${legacyRoomId}"`)
    if (spec.legacy && legacyRoomId !== roomId)
      throw new Error('A legacy source must use the same logical room ID')
    this.boardRef = { collection: 'gameRooms', id: this.roomDocId(gameId, roomId) }
    this.legacyRef = spec.legacy
      ? { collection: 'gameRooms', id: `${gameId}${GAME_ROOMS.idSeparator}${legacyRoomId}` }
      : null
    this.issued().forEach((token) => assertTokenSpec(gameId, token))
    for (const use of options.tokens?.manifest.uses ?? []) {
      if (use.seedReserve !== undefined && !validAmount(use.seedReserve))
        throw new Error('A token seed reserve must be a non-negative safe integer')
    }
  }

  issued(): readonly TokenSpec[] {
    return this.options.tokens?.manifest.issues ?? []
  }

  readBalances(value: unknown): Record<string, number> {
    const balances = this.readAmounts(value, 'balances')
    for (const [id, amount] of Object.entries(balances)) {
      if (id.split('.')[0] !== this.options.gameId)
        throw new Error('A player part contains a foreign token balance')
      const spec = this.issued().find((token) => token.id === id)
      if (spec && amount > spec.max) throw new Error('Token balance is outside its bounds')
    }
    return balances
  }

  readReserves(value: unknown): Record<string, number> {
    return this.readAmounts(value, 'reserves')
  }

  readAmounts(value: unknown, label: string): Record<string, number> {
    if (value === undefined) return {}
    if (!isRecord(value) || Object.keys(value).length > GAME_ROOMS.maxTokens)
      throw new Error(`Invalid token ${label}`)
    const amounts: Record<string, number> = {}
    for (const [id, amount] of Object.entries(value)) {
      if (!isTokenId(id) || !validAmount(amount)) throw new Error(`Invalid token ${label}`)
      amounts[id] = amount
    }
    return amounts
  }

  canWrite(key: PartKey, player: User): boolean {
    return this.options.spec.partWriters === 'any-member' || key === player.uid
  }

  assertKey(key: PartKey): void {
    if (!isPartKey(key)) throw new Error(`Invalid part key "${String(key)}"`)
  }

  assertMetadata(stored: StoredEnvelope): void {
    if (stored.partWriters !== undefined && stored.partWriters !== this.options.spec.partWriters)
      throw new Error(`Room ${this.boardRef.id} uses partWriters "${stored.partWriters}"`)
    if (stored.syncVersion !== undefined && stored.syncVersion !== GAME_ROOMS.syncVersion)
      throw new Error('Unsupported room sync version')
    if (stored.maxParts !== undefined && stored.maxParts !== this.options.spec.maxParts)
      throw new Error('Room maxParts does not match its specification')
    const keys = stored.partKeys ?? []
    if (
      !Array.isArray(keys) ||
      keys.length > this.options.spec.maxParts ||
      new Set(keys).size !== keys.length ||
      keys.some((key) => !isPartKey(key))
    )
      throw new Error('Invalid room part keys')
  }

  decode<TValue>(schema: z.ZodMiniType<TValue>, stored: StoredEnvelope, label: string): TValue {
    if (stored.schemaVersion > this.options.spec.schemaVersion)
      throw new Error(`${label} uses a newer schema version ${stored.schemaVersion}`)
    const parsed = schema.safeParse(stored.state)
    if (!parsed.success) throw new Error(`${label} does not match its schema`)
    return parsed.data
  }

  encode<TValue>(
    schema: z.ZodMiniType<TValue>,
    value: TValue,
    label: string,
  ): Record<string, unknown> {
    const parsed = schema.safeParse(value)
    if (!parsed.success || !isRecord(parsed.data))
      throw new Error(`${label} must be an object that matches its schema`)
    return parsed.data
  }

  legacyBoard(state: unknown): TBoard {
    const { spec } = this.options
    const value =
      state === null || state === undefined || !spec.legacy?.readBoard
        ? spec.emptyBoard()
        : spec.legacy.readBoard(state)
    const parsed = spec.board.safeParse(value)
    if (!parsed.success) throw new Error('Legacy board does not match its schema')
    return parsed.data
  }

  legacyPart(state: unknown, key: PartKey): TPart | null {
    const { spec } = this.options
    if (!spec.legacy || state === null || state === undefined) return null
    const value = spec.legacy.readPart(state, key)
    if (value === null) return null
    const parsed = spec.part.safeParse(value)
    if (!parsed.success) throw new Error(`Legacy part "${key}" does not match its schema`)
    return parsed.data
  }

  legacyBalances(state: unknown, key: PartKey): Record<string, number> {
    if (state === null || state === undefined || !this.options.spec.legacy?.readBalances) return {}
    const value = this.options.spec.legacy.readBalances(state, key)
    return value === null ? {} : this.readBalances(value)
  }

  legacyReserves(state: unknown): Record<string, number> {
    if (state === null || state === undefined || !this.options.spec.legacy?.readReserves) return {}
    return this.readReserves(this.options.spec.legacy.readReserves(state))
  }

  initialReserves(state: unknown): Record<string, number> {
    const reserves = this.legacyReserves(state)
    for (const use of this.options.tokens?.manifest.uses ?? []) {
      if (use.seedReserve !== undefined && reserves[use.id] === undefined)
        reserves[use.id] = use.seedReserve
    }
    return reserves
  }

  legacyBalance(state: unknown, key: PartKey, tokenId: TokenId): number | null {
    const part = this.legacyPart(state, key)
    const balances = this.legacyBalances(state, key)
    if (part === null && Object.keys(balances).length > 0)
      throw new Error('Legacy balances have no player part')
    return balances[tokenId] ?? null
  }

  legacyBoardValue(): TBoard | Promise<TBoard> {
    return this.legacyRef
      ? this.readLegacyOnce().then((state) => this.legacyBoard(state))
      : this.legacyBoard(null)
  }

  async readDoc(
    transaction: DataTransaction,
    ref: RoomRef,
    revisions: ReadRevisions,
  ): Promise<StoredEnvelope | null> {
    const stored = await transaction.get(ref)
    revisions.set(refKey(ref), { ref, revision: stored?.revision ?? 0 })
    return stored
  }

  async readLegacy(transaction: DataTransaction, revisions: ReadRevisions): Promise<unknown> {
    return this.legacyRef
      ? ((await this.readDoc(transaction, this.legacyRef, revisions))?.state ?? null)
      : null
  }

  readLegacyOnce(): Promise<unknown> {
    if (!this.legacyRef) return Promise.resolve(null)
    this.legacyState ??= this.data
      .transact(async (transaction) => (await transaction.get(this.legacyRef!))?.state ?? null)
      .catch((error: unknown) => {
        this.legacyState = null
        throw error
      })
    return this.legacyState
  }

  watchValue<TValue>(
    ref: RoomRef,
    decode: (stored: StoredEnvelope) => TValue,
    missing: () => TValue | Promise<TValue>,
    receive: (value: TValue) => void,
    fail: RoomFailHandler,
    interest: Interest,
  ): Dispose {
    let sequence = 0
    let open = true
    const stop = this.data.watchDoc(
      ref,
      (stored) => {
        const current = ++sequence
        const send = (value: TValue) => {
          if (open && current === sequence) receive(value)
        }
        const reject = (error: unknown) => {
          if (open && current === sequence) fail(asError(error))
        }
        try {
          const value = stored ? decode(stored) : missing()
          if (value instanceof Promise) void value.then(send, reject)
          else send(value)
        } catch (error) {
          reject(error)
        }
      },
      (error) => {
        if (open) fail(error)
      },
      interest,
    )
    return () => {
      open = false
      sequence += 1
      stop()
    }
  }

  roomDocId(gameId: string, roomId: string): string {
    return `${gameId}${GAME_ROOMS.idSeparator}${roomId}${GAME_ROOMS.boardSuffix}`
  }

  partRef(key: PartKey): DocRef<'parts'> {
    return { collection: 'parts', parentId: this.boardRef.id, id: key }
  }

  envelope(
    stored: StoredEnvelope | null,
    state: Record<string, unknown>,
    turn: Turn,
  ): Omit<WriteDoc<'parts'>, 'partKey'> {
    return {
      gameId: this.options.gameId,
      roomId: this.options.roomId,
      schemaVersion: this.options.spec.schemaVersion,
      revision: (stored?.revision ?? 0) + 1,
      updatedAt: SERVER_TIME,
      updatedBy: turn.player.uid,
      state,
    }
  }
}

export { PartitionedRoomCodec }
