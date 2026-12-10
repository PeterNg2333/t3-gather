import type { ConversationDoc, MessageDoc, UserStateDoc } from '@/shared/data/conversation.dto.ts'
import type { GameRoomDoc, GameRoomPartDoc, InvitationDoc } from '@/shared/data/game.dto.ts'
import type { MemberDoc } from '@/shared/data/member.dto.ts'
import type { SceneObjectDoc } from '@/shared/data/scene-object.dto.ts'
import type { AssetLibraryDoc } from '@/shared/data/asset-library.dto.ts'
import type { SkillDoc, StoredSkillDoc } from '@/shared/lobby/skill/skill.types.ts'
import type { ObjectPresetBinding } from '@/shared/lobby/object-interaction.dto.ts'
import type { Interest } from '@/kernel/ports/feed.port.ts'
import type { PartitionedRoom, RoomSpec, RoomTokenContext } from '@/kernel/ports/room.port.ts'
import type { Dispose, User } from '@/shared/types.ts'

const SERVER_TIME: unique symbol = Symbol('server-time')
const DELETE_FIELD: unique symbol = Symbol('delete-field')

type ServerTime = typeof SERVER_TIME
type DeleteField = typeof DELETE_FIELD

interface CollectionDocs {
  members: MemberDoc
  assetLibraries: AssetLibraryDoc
  sceneObjects: SceneObjectDoc
  objectPresetBindings: ObjectPresetBinding
  conversations: ConversationDoc
  messages: MessageDoc
  userState: UserStateDoc
  gameRooms: GameRoomDoc
  parts: GameRoomPartDoc
  invitations: InvitationDoc
  skills: SkillDoc
}

type CollectionName = keyof CollectionDocs

type NestedCollectionName = 'messages' | 'parts'

type CollectionRef<TName extends CollectionName = CollectionName> =
  TName extends NestedCollectionName
    ? { collection: TName; parentId: string }
    : { collection: TName }

type DocRef<TName extends CollectionName = CollectionName> = CollectionRef<TName> & { id: string }

type Writable<TValue> = TValue extends number
  ? TValue | ServerTime
  : TValue extends readonly (infer TItem)[]
    ? Writable<TItem>[]
    : TValue extends object
      ? { [TKey in keyof TValue]: Writable<TValue[TKey]> }
      : TValue

interface CollectionWrites extends Omit<CollectionDocs, 'skills'> {
  skills: StoredSkillDoc
}

type WriteDoc<TName extends CollectionName> = Writable<CollectionWrites[TName]>
type PatchDoc<TName extends CollectionName> = {
  [TKey in keyof WriteDoc<TName>]?: undefined extends WriteDoc<TName>[TKey]
    ? WriteDoc<TName>[TKey] | DeleteField
    : WriteDoc<TName>[TKey]
}

type WhereOperator = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'array-contains' | 'in'

interface WhereClause<TName extends CollectionName> {
  field: keyof CollectionDocs[TName] & string
  op: WhereOperator
  value: unknown
}

type QuerySpec<TName extends CollectionName = CollectionName> = CollectionRef<TName> & {
  where?: readonly WhereClause<TName>[]
  orderBy?: { field: keyof CollectionDocs[TName] & string; direction?: 'asc' | 'desc' }
  limit?: number
}

interface StoredDoc<TValue> {
  id: string
  data: TValue
}

type ReceiveDoc<TName extends CollectionName> = (doc: CollectionDocs[TName] | null) => void

type ReceiveDocs<TName extends CollectionName> = (
  docs: readonly StoredDoc<CollectionDocs[TName]>[],
) => void

type FailHandler = (error: Error) => void

interface GameRoom<TState> {
  subscribe(receive: (state: TState | null) => void, fail: FailHandler): Dispose
  transact(
    change: (state: TState | null, turn: { player: User; now: number }) => TState,
  ): Promise<void>
}

interface DataWriter {
  set<TName extends CollectionName>(ref: DocRef<TName>, data: WriteDoc<TName>): void
  merge<TName extends CollectionName>(ref: DocRef<TName>, data: Partial<WriteDoc<TName>>): void
}

interface DataTransaction extends DataWriter {
  get<TName extends CollectionName>(ref: DocRef<TName>): Promise<CollectionDocs[TName] | null>
}

interface DataPort {
  remove<TName extends CollectionName>(ref: DocRef<TName>): Promise<void>
  update<TName extends CollectionName>(ref: DocRef<TName>, data: PatchDoc<TName>): Promise<void>
  watchDoc<TName extends CollectionName>(
    ref: DocRef<TName>,
    receive: ReceiveDoc<TName>,
    fail: FailHandler,
    interest?: Interest,
  ): Dispose
  watchQuery<TName extends CollectionName>(
    query: QuerySpec<TName>,
    receive: ReceiveDocs<TName>,
    fail: FailHandler,
    interest?: Interest,
  ): Dispose
  set<TName extends CollectionName>(ref: DocRef<TName>, data: WriteDoc<TName>): Promise<void>
  merge<TName extends CollectionName>(
    ref: DocRef<TName>,
    data: Partial<WriteDoc<TName>>,
  ): Promise<void>
  add<TName extends CollectionName>(
    ref: CollectionRef<TName>,
    data: WriteDoc<TName>,
  ): Promise<string>
  newId(): string
  batch(write: (writer: DataWriter) => void): Promise<void>
  transact<TResult>(run: (transaction: DataTransaction) => Promise<TResult>): Promise<TResult>
  openGameRoom<TState>(gameId: string, roomId: string): GameRoom<TState>
  openPartitionedRoom<TBoard, TPart>(
    gameId: string,
    roomId: string,
    spec: RoomSpec<TBoard, TPart>,
    tokens?: RoomTokenContext,
  ): PartitionedRoom<TBoard, TPart>
}

export { DELETE_FIELD, SERVER_TIME }
export type {
  CollectionDocs,
  CollectionName,
  CollectionRef,
  DataPort,
  DataTransaction,
  DataWriter,
  DocRef,
  FailHandler,
  GameRoom,
  PatchDoc,
  QuerySpec,
  ReceiveDoc,
  ReceiveDocs,
  ServerTime,
  StoredDoc,
  WhereClause,
  WhereOperator,
  Writable,
  WriteDoc,
}
