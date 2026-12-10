import {
  addDoc,
  collection,
  doc,
  deleteDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type QueryConstraint,
  type SetOptions,
  type SnapshotOptions,
} from 'firebase/firestore'
import { collectionSegments, schemaFor } from '@/kernel/firebase/collection.registry.ts'
import { decodeDoc, encodeDoc } from '@/kernel/firebase/converter.helper.ts'
import { GameRoomService } from '@/kernel/firebase/game-room.service.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import { PartitionedRoomService } from '@/kernel/firebase/partitioned-room.service.ts'
import type {
  CollectionName,
  CollectionRef,
  DataPort,
  DataTransaction,
  DataWriter,
  DocRef,
  FailHandler,
  PatchDoc,
  QuerySpec,
  ReceiveDoc,
  ReceiveDocs,
  WriteDoc,
} from '@/kernel/ports/data.port.ts'
import type { GameRoom } from '@/kernel/ports/data.port.ts'
import type { FeedRegistry, Interest } from '@/kernel/ports/feed.port.ts'
import type { PartitionedRoom, RoomSpec, RoomTokenContext } from '@/kernel/ports/room.port.ts'
import type { Dispose, User } from '@/shared/types.ts'

interface FirestoreContext {
  player(): User
  now(): number
  feeds?: FeedRegistry
}

interface SetTarget {
  set(ref: DocumentReference, data: DocumentData, options?: SetOptions): unknown
}

const SNAPSHOT_OPTIONS: SnapshotOptions = { serverTimestamps: 'estimate' }

const MERGE: SetOptions = { merge: true }

const queryId = <TName extends CollectionName>(spec: QuerySpec<TName>): string =>
  JSON.stringify([
    collectionSegments(spec),
    spec.where ?? [],
    spec.orderBy ?? null,
    spec.limit ?? null,
  ])

class FirestoreAdapter implements DataPort {
  private readonly firestore: Firestore
  private readonly context: FirestoreContext
  private readonly feeds: FeedRegistry

  constructor(firestore: Firestore, context: FirestoreContext) {
    this.firestore = firestore
    this.context = context
    this.feeds = context.feeds ?? new SharedFeedRegistry()
  }

  remove<TName extends CollectionName>(ref: DocRef<TName>): Promise<void> {
    return deleteDoc(this.docRef(ref))
  }

  watchDoc<TName extends CollectionName>(
    ref: DocRef<TName>,
    receive: ReceiveDoc<TName>,
    fail: FailHandler,
    interest: Interest = 'focus',
  ): Dispose {
    const target = this.docRef(ref)
    const key = {
      id: `doc:${target.path}`,
      open: (deliver: ReceiveDoc<TName>, failed: FailHandler) =>
        onSnapshot(
          target,
          { includeMetadataChanges: true },
          (snapshot) => {
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
            deliver(decodeDoc(schemaFor<TName>(ref), snapshot.data(SNAPSHOT_OPTIONS), target.path))
          },
          failed,
        ),
    }
    return this.feeds.watch(key, interest, receive, fail)
  }

  watchQuery<TName extends CollectionName>(
    spec: QuerySpec<TName>,
    receive: ReceiveDocs<TName>,
    fail: FailHandler,
    interest: Interest = 'focus',
  ): Dispose {
    const schema = schemaFor<TName>(spec)
    const constraints: QueryConstraint[] = [
      ...(spec.where ?? []).map((clause) => where(clause.field, clause.op, clause.value)),
      ...(spec.orderBy ? [orderBy(spec.orderBy.field, spec.orderBy.direction)] : []),
      ...(spec.limit ? [limit(spec.limit)] : []),
    ]
    const target = query(this.collectionRef(spec), ...constraints)
    const key = {
      id: `query:${queryId(spec)}`,
      open: (deliver: ReceiveDocs<TName>, failed: FailHandler) =>
        onSnapshot(
          target,
          { includeMetadataChanges: true },
          (snapshot) => {
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return
            deliver(
              snapshot.docs.flatMap((entry) => {
                const data = decodeDoc(schema, entry.data(SNAPSHOT_OPTIONS), entry.ref.path)
                return data ? [{ id: entry.id, data }] : []
              }),
            )
          },
          failed,
        ),
    }
    return this.feeds.watch(key, interest, receive, fail)
  }

  set<TName extends CollectionName>(ref: DocRef<TName>, data: WriteDoc<TName>): Promise<void> {
    return setDoc(this.docRef(ref), encodeDoc(data))
  }

  update<TName extends CollectionName>(ref: DocRef<TName>, data: PatchDoc<TName>): Promise<void> {
    return updateDoc(this.docRef(ref), encodeDoc(data))
  }

  merge<TName extends CollectionName>(
    ref: DocRef<TName>,
    data: Partial<WriteDoc<TName>>,
  ): Promise<void> {
    return setDoc(this.docRef(ref), encodeDoc(data), MERGE)
  }

  async add<TName extends CollectionName>(
    ref: CollectionRef<TName>,
    data: WriteDoc<TName>,
  ): Promise<string> {
    const created = await addDoc(this.collectionRef(ref), encodeDoc(data))
    return created.id
  }

  newId(): string {
    return doc(collection(this.firestore, 'ids')).id
  }

  batch(write: (writer: DataWriter) => void): Promise<void> {
    const batch = writeBatch(this.firestore)
    write(this.writerFor(batch))
    return batch.commit()
  }

  transact<TResult>(run: (transaction: DataTransaction) => Promise<TResult>): Promise<TResult> {
    return runTransaction(this.firestore, (transaction) =>
      run({
        ...this.writerFor(transaction),
        get: async <TName extends CollectionName>(ref: DocRef<TName>) => {
          const target = this.docRef(ref)
          const snapshot = await transaction.get(target)
          return decodeDoc(schemaFor<TName>(ref), snapshot.data(SNAPSHOT_OPTIONS), target.path)
        },
      }),
    )
  }

  openGameRoom<TState>(gameId: string, roomId: string): GameRoom<TState> {
    return new GameRoomService<TState>(this, { gameId, roomId, ...this.context })
  }

  openPartitionedRoom<TBoard, TPart>(
    gameId: string,
    roomId: string,
    spec: RoomSpec<TBoard, TPart>,
    tokens?: RoomTokenContext,
  ): PartitionedRoom<TBoard, TPart> {
    return new PartitionedRoomService<TBoard, TPart>(this, {
      gameId,
      roomId,
      spec,
      tokens,
      ...this.context,
    })
  }

  private writerFor(target: SetTarget): DataWriter {
    return {
      set: (ref, data) => {
        target.set(this.docRef(ref), encodeDoc(data))
      },
      merge: (ref, data) => {
        target.set(this.docRef(ref), encodeDoc(data), MERGE)
      },
    }
  }

  private collectionRef(ref: CollectionRef) {
    return collection(this.firestore, ...collectionSegments(ref))
  }

  private docRef(ref: DocRef): DocumentReference {
    return doc(this.collectionRef(ref), ref.id)
  }
}

export { FirestoreAdapter }
export type { FirestoreContext }
