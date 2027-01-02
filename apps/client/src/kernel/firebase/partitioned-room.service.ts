import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import type { DataPort, DataTransaction } from '@/kernel/ports/data.port.ts'
import type {
  PartitionedRoom,
  RoomChange,
  RoomPatch,
  RoomTurnOptions,
  RoomView,
  TokenIssuer,
  Turn,
  Interest,
  RoomFailHandler,
} from '@/kernel/ports/room.port.ts'
import type { TokenBalanceRequest } from '@/kernel/ports/tokens.port.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import { toPartKey, type PartKey } from '@/shared/data/part-key.dto.ts'
import { isTokenId, type TokenId } from '@/shared/data/token-id.dto.ts'
import type { Dispose, Uid } from '@/shared/types.ts'
import { applyTokenBalance, assertTokenChange, tokenPart } from './room-token-changes.helper.ts'
import { PartitionedRoomCodec } from './partitioned-room-codec.service.ts'
import { PartitionedRoomWriter } from './partitioned-room-writer.service.ts'
import { retryRoomTurn, type RoomTurnAttempt } from './room-retry.helper.ts'
import { scopeKey, walletKey } from './partitioned-room.helper.ts'
import type {
  PartRead,
  PartitionedRoomOptions,
  ReadRevisions,
  TurnRead,
} from './partitioned-room.types.ts'

interface ForeignRead {
  service: PartitionedRoomService<unknown, unknown>
  read: TurnRead<unknown, unknown>
}
interface TokenTarget {
  issuer: TokenIssuer
  roomId: string
  own: boolean
}

class PartitionedRoomService<TBoard, TPart> implements PartitionedRoom<TBoard, TPart> {
  private readonly codec: PartitionedRoomCodec<TBoard, TPart>
  private readonly writer: PartitionedRoomWriter<TBoard, TPart>
  constructor(
    private readonly data: DataPort,
    private readonly options: PartitionedRoomOptions<TBoard, TPart>,
  ) {
    this.codec = new PartitionedRoomCodec(data, options)
    this.writer = new PartitionedRoomWriter(this.codec)
  }
  watchBoard(
    receive: (board: TBoard) => void,
    fail: RoomFailHandler,
    interest: Interest = 'focus',
  ): Dispose {
    return this.codec.watchValue(
      this.codec.boardRef,
      (stored) => {
        this.codec.assertMetadata(stored)
        return this.codec.decode(this.options.spec.board, stored, this.codec.boardRef.id)
      },
      () => this.codec.legacyBoardValue(),
      receive,
      fail,
      interest,
    )
  }

  watchPart(
    key: PartKey,
    receive: (part: TPart | null) => void,
    fail: RoomFailHandler,
    interest: Interest = 'focus',
  ): Dispose {
    this.codec.assertKey(key)
    return this.codec.watchValue(
      this.codec.partRef(key),
      (stored) => this.codec.decode(this.options.spec.part, stored, key),
      () =>
        this.codec.legacyRef
          ? this.codec.readLegacyOnce().then((state) => this.codec.legacyPart(state, key))
          : null,
      receive,
      fail,
      interest,
    )
  }

  watchBalance(
    ownerUid: Uid,
    tokenId: TokenId,
    receive: (balance: number | null) => void,
    fail: RoomFailHandler,
    interest: Interest = 'focus',
  ): Dispose {
    const key = toPartKey(ownerUid)
    const target = this.tokenTarget(tokenId, ownerUid)
    if (!target.own)
      return this.issuerRoom(target).watchBalance(ownerUid, tokenId, receive, fail, interest)
    return this.codec.watchValue(
      this.codec.partRef(key),
      (stored) => {
        this.codec.decode(this.options.spec.part, stored, key)
        return this.codec.readBalances(stored.balances)[tokenId] ?? null
      },
      () =>
        this.codec.legacyRef
          ? this.codec
              .readLegacyOnce()
              .then((state) => this.codec.legacyBalance(state, key, tokenId))
          : null,
      receive,
      fail,
      interest,
    )
  }

  async transact(
    keys: readonly PartKey[],
    change: RoomChange<TBoard, TPart>,
    options: RoomTurnOptions = {},
  ): Promise<void> {
    const unique = [...new Set(keys)]
    if (unique.length > GAME_ROOMS.maxTurnKeys)
      throw new Error(`A room turn reads at most ${GAME_ROOMS.maxTurnKeys} parts`)
    unique.forEach((key) => this.codec.assertKey(key))
    const requests = new Map<string, TokenBalanceRequest>()
    for (const request of options.tokens ?? []) {
      this.codec.assertKey(toPartKey(request.ownerUid))
      const target = this.tokenTarget(request.tokenId, request.ownerUid)
      if (target.own && !unique.includes(toPartKey(request.ownerUid)))
        throw new Error("An issued token owner must be in this turn's keys")
      requests.set(walletKey(request.ownerUid, request.tokenId), request)
    }
    if (requests.size > GAME_ROOMS.maxTokenReads)
      throw new Error(`A room turn reads at most ${GAME_ROOMS.maxTokenReads} extra token balances`)
    const tokenRequests = [...requests.values()]
    return retryRoomTurn(() => this.startTurn(unique, tokenRequests, change), this.options.backoff)
  }

  private startTurn(
    keys: readonly PartKey[],
    requests: readonly TokenBalanceRequest[],
    change: RoomChange<TBoard, TPart>,
  ): RoomTurnAttempt {
    const revisions: ReadRevisions = new Map()
    return {
      run: () => this.runTurn(keys, requests, change, revisions),
      wasOvertaken: () => this.wasOvertaken(revisions),
    }
  }

  private runTurn(
    keys: readonly PartKey[],
    requests: readonly TokenBalanceRequest[],
    change: RoomChange<TBoard, TPart>,
    revisions: ReadRevisions,
  ): Promise<void> {
    return this.data.transact(async (transaction) => {
      revisions.clear()
      const read = await this.readTurn(transaction, keys, revisions)
      const foreign = await this.readForeign(transaction, requests, revisions)
      const balances = this.balancesFor(read, foreign, requests)
      const turn: Turn = { player: this.options.player(), now: this.options.now() }
      const patch = change(this.viewOf(read, balances), turn)
      this.applyTokens(read, foreign, balances, patch, turn)
      this.writer.write(transaction, read, patch, turn)
      for (const entry of foreign.values())
        entry.service.writer.write(transaction, entry.read, {}, turn)
    })
  }

  private async readTurn(
    transaction: DataTransaction,
    keys: readonly PartKey[],
    revisions: ReadRevisions,
  ): Promise<TurnRead<TBoard, TPart>> {
    const { spec } = this.options
    const [boardStored, ...partsStored] = await Promise.all([
      this.codec.readDoc(transaction, this.codec.boardRef, revisions),
      ...keys.map((key) => this.codec.readDoc(transaction, this.codec.partRef(key), revisions)),
    ])
    if (boardStored) this.codec.assertMetadata(boardStored)
    const needsLegacy = !boardStored || partsStored.some((part) => part === null)
    const legacyState = needsLegacy ? await this.codec.readLegacy(transaction, revisions) : null
    const board = boardStored
      ? this.codec.decode(spec.board, boardStored, this.codec.boardRef.id)
      : this.codec.legacyBoard(legacyState)
    const reserves = boardStored
      ? this.codec.readReserves(boardStored.reserves)
      : this.codec.initialReserves(legacyState)
    const parts = new Map<PartKey, PartRead<TPart>>()
    keys.forEach((key, index) => {
      const stored = partsStored[index] ?? null
      const value = stored
        ? this.codec.decode(spec.part, stored, key)
        : this.codec.legacyPart(legacyState, key)
      const balances = stored
        ? this.codec.readBalances(stored.balances)
        : this.codec.legacyBalances(legacyState, key)
      if (value === null && Object.keys(balances).length > 0)
        throw new Error(`Legacy balances for "${key}" have no player part`)
      parts.set(key, { stored, value, balances, migrated: !stored && value !== null })
    })
    return { boardStored, board, parts, reserves }
  }

  private async readForeign(
    transaction: DataTransaction,
    requests: readonly TokenBalanceRequest[],
    revisions: ReadRevisions,
  ): Promise<Map<string, ForeignRead>> {
    const groups = new Map<
      string,
      { service: PartitionedRoomService<unknown, unknown>; keys: Set<PartKey> }
    >()
    for (const request of requests) {
      const target = this.tokenTarget(request.tokenId, request.ownerUid)
      if (target.own) continue
      const id = scopeKey(target.issuer.gameId, target.roomId)
      let group = groups.get(id)
      if (!group) {
        group = { service: this.issuerRoom(target), keys: new Set() }
        groups.set(id, group)
      }
      group.keys.add(toPartKey(request.ownerUid))
    }
    const foreign = new Map<string, ForeignRead>()
    for (const [id, group] of groups)
      foreign.set(id, {
        service: group.service,
        read: await group.service.readTurn(transaction, [...group.keys], revisions),
      })
    return foreign
  }

  private balancesFor(
    read: TurnRead<TBoard, TPart>,
    foreign: ReadonlyMap<string, ForeignRead>,
    requests: readonly TokenBalanceRequest[],
  ): Map<string, number | null> {
    const balances = new Map<string, number | null>()
    for (const [key, part] of read.parts)
      for (const token of this.codec.issued())
        balances.set(walletKey(key, token.id), part.balances[token.id] ?? null)
    for (const request of requests) {
      const target = this.tokenTarget(request.tokenId, request.ownerUid)
      if (target.own) continue
      const part = foreign
        .get(scopeKey(target.issuer.gameId, target.roomId))
        ?.read.parts.get(toPartKey(request.ownerUid))
      balances.set(
        walletKey(request.ownerUid, request.tokenId),
        part?.balances[request.tokenId] ?? null,
      )
    }
    return balances
  }

  private viewOf(
    read: TurnRead<TBoard, TPart>,
    balances: ReadonlyMap<string, number | null>,
  ): RoomView<TBoard, TPart> {
    return {
      board: read.board,
      part: (key) => {
        const found = read.parts.get(key)
        if (!found) throw new Error(`Part "${key}" was not read in this turn`)
        return found.value
      },
      balance: (ownerUid, tokenId) => {
        const key = walletKey(ownerUid, tokenId)
        if (!balances.has(key)) throw new Error('This token balance was not read in this turn')
        return balances.get(key) ?? null
      },
    }
  }

  private applyTokens(
    read: TurnRead<TBoard, TPart>,
    foreign: ReadonlyMap<string, ForeignRead>,
    balances: ReadonlyMap<string, number | null>,
    patch: RoomPatch<TBoard, TPart>,
    turn: Turn,
  ): void {
    for (const change of patch.tokens ?? []) {
      assertTokenChange(change)
      const target = this.tokenTarget(change.tokenId, change.ownerUid)
      const key = toPartKey(change.ownerUid)
      if (!balances.has(walletKey(change.ownerUid, change.tokenId)))
        throw new Error('This token balance was not read in this turn')
      const source = target.own
        ? read.parts.get(key)
        : foreign.get(scopeKey(target.issuer.gameId, target.roomId))?.read.parts.get(key)
      const part = tokenPart(source, change, {
        consumer: !target.own,
        canWrite: this.codec.canWrite(key, turn.player),
        canCreate: target.own && patch.parts?.has(key) === true,
        playerUid: turn.player.uid,
      })
      applyTokenBalance(part, change, target.issuer.spec.max, !target.own, read.reserves)
    }
  }

  private tokenTarget(id: TokenId, ownerUid: Uid): TokenTarget {
    if (!isTokenId(id)) throw new Error('Invalid token ID')
    const token = this.codec.issued().find((candidate) => candidate.id === id)
    if (token)
      return {
        issuer: { gameId: this.options.gameId, spec: token, room: this.options.spec },
        roomId: this.options.roomId,
        own: true,
      }
    const use = this.options.tokens?.manifest.uses?.find((candidate) => candidate.id === id)
    const issuer = this.options.tokens?.issuers.get(id)
    if (!use || !issuer) throw new Error('This game does not declare this token scope')
    if (ownerUid !== this.options.player().uid)
      throw new Error('A consumer can read only its own token wallet')
    if (!SHARED_PATTERNS.roomId.test(use.roomId)) throw new Error('Invalid token room scope')
    return { issuer, roomId: use.roomId, own: false }
  }

  private issuerRoom(target: TokenTarget): PartitionedRoomService<unknown, unknown> {
    const issuers = this.options.tokens?.issuers ?? new Map<TokenId, TokenIssuer>()
    return new PartitionedRoomService(this.data, {
      gameId: target.issuer.gameId,
      roomId: target.roomId,
      spec: target.issuer.room,
      tokens: {
        issuers,
        manifest: {
          issues: [...issuers.values()]
            .filter((issuer) => issuer.gameId === target.issuer.gameId)
            .map((issuer) => issuer.spec),
        },
      },
      player: this.options.player,
      now: this.options.now,
    })
  }

  private async wasOvertaken(revisions: ReadRevisions): Promise<boolean> {
    if (revisions.size === 0) return false
    return this.data.transact(async (transaction) => {
      const entries = [...revisions.values()]
      const current = await Promise.all(entries.map(({ ref }) => transaction.get(ref)))
      return current.some((stored, index) => (stored?.revision ?? 0) !== entries[index]?.revision)
    })
  }
}

export { PartitionedRoomService }
export type { PartitionedRoomOptions }
