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
import type { PartitionedRoom, RoomSpec } from '@/kernel/ports/room.port.ts'
import type { Dispose, User } from '@/shared/types.ts'

interface FirestoreContext {
  player(): User
  now(): number
}

interface SetTarget {
  set(ref: DocumentReference, data: DocumentData, options?: SetOptions): unknown
}

const SNAPSHOT_OPTIONS: SnapshotOptions = { serverTimestamps: 'estimate' }

const MERGE: SetOptions = { merge: true }

class FirestoreAdapter implements DataPort {
  private readonly firestore: Firestore
  private readonly context: FirestoreContext

  constructor(firestore: Firestore, context: FirestoreContext) {
    this.firestore = firestore
    this.context = context
  }

  remove<TName extends CollectionName>(ref: DocRef<TName>): Promise<void> {
    return deleteDoc(this.docRef(ref))
  }

  watchDoc<TName extends CollectionName>(
    ref: DocRef<TName>,
    receive: ReceiveDoc<TName>,
    fail: FailHandler,
  ): Dispose {
    const target = this.docRef(ref)
    return onSnapshot(
      target,
      (snapshot) =>
        receive(decodeDoc(schemaFor<TName>(ref), snapshot.data(SNAPSHOT_OPTIONS), target.path)),
      fail,
    )
  }

  watchQuery<TName extends CollectionName>(
    spec: QuerySpec<TName>,
    receive: ReceiveDocs<TName>,
    fail: FailHandler,
  ): Dispose {
    const schema = schemaFor<TName>(spec)
    const constraints: QueryConstraint[] = [
      ...(spec.where ?? []).map((clause) => where(clause.field, clause.op, clause.value)),
      ...(spec.orderBy ? [orderBy(spec.orderBy.field, spec.orderBy.direction)] : []),
      ...(spec.limit ? [limit(spec.limit)] : []),
    ]
    return onSnapshot(
      query(this.collectionRef(spec), ...constraints),
      (snapshot) =>
        receive(
          snapshot.docs.flatMap((entry) => {
            const data = decodeDoc(schema, entry.data(SNAPSHOT_OPTIONS), entry.ref.path)
            return data ? [{ id: entry.id, data }] : []
          }),
        ),
      fail,
    )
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
  ): PartitionedRoom<TBoard, TPart> {
    return new PartitionedRoomService<TBoard, TPart>(this, {
      gameId,
      roomId,
      spec,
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
