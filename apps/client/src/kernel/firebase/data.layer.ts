import type { FirebaseApp } from 'firebase/app'
import {
  connectDatabaseEmulator,
  forceWebSockets,
  getDatabase,
  type Database,
} from 'firebase/database'
import {
  clearIndexedDbPersistence,
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore'
import { FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'
import { FirestoreAdapter } from '@/kernel/firebase/firestore.adapter.ts'
import { PresenceAdapter } from '@/kernel/firebase/presence.adapter.ts'
import { PersonalAppearanceAdapter } from '@/kernel/firebase/personal-appearance.adapter.ts'
import { RelayAdapter } from '@/kernel/firebase/relay.adapter.ts'
import type { ContentStore } from '@/kernel/ports/content.port.ts'
import type { TabActivity, UsableFirebaseConfig } from '@/kernel/firebase/types.ts'
import { SharedFeedRegistry } from '@/kernel/host/feed.registry.ts'
import type { User } from '@/shared/types.ts'

interface DataHandles {
  firestore: Firestore
  database: Database
}

interface DataServicesOptions {
  uid: string
  tab: TabActivity
  content: ContentStore
  player(): User
}

interface DataServices {
  data: FirestoreAdapter
  presence: PresenceAdapter
  personalAppearance: PersonalAppearanceAdapter
  relay: RelayAdapter
  feeds: SharedFeedRegistry
}

let webSocketsForced = false
const emulatedDatabases = new WeakSet<Database>()

const openDataHandles = (app: FirebaseApp, config: UsableFirebaseConfig): DataHandles => {
  if (config.kind === 'emulator' && !webSocketsForced) {
    webSocketsForced = true
    forceWebSockets()
  }
  let firestore: Firestore
  try {
    firestore = initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })
  } catch {
    firestore = initializeFirestore(app, {
      ignoreUndefinedProperties: true,
      localCache: memoryLocalCache(),
    })
  }
  const database = getDatabase(app, config.options.databaseURL)
  if (config.kind === 'emulator') {
    const { host, ports } = FIREBASE_EMULATOR
    connectFirestoreEmulator(firestore, host, ports.firestore)
    if (!emulatedDatabases.has(database)) connectDatabaseEmulator(database, host, ports.database)
    emulatedDatabases.add(database)
  }
  return { firestore, database }
}

const purgeFirestore = async (firestore: Firestore): Promise<void> => {
  await terminate(firestore)
  await clearIndexedDbPersistence(firestore).catch((error: unknown) =>
    console.warn('Firestore cache cleanup failed', error),
  )
}

const createDataServices = (handles: DataHandles, options: DataServicesOptions): DataServices => {
  const feeds = new SharedFeedRegistry({ visibility: options.tab })
  const presence = new PresenceAdapter(handles.database, {
    uid: options.uid,
    tab: options.tab,
    feeds,
  })
  const data = new FirestoreAdapter(handles.firestore, {
    player: options.player,
    now: () => presence.now(),
    feeds,
  })
  const personalAppearance = new PersonalAppearanceAdapter(
    handles.firestore,
    options.uid,
    options.content,
  )
  const relay = new RelayAdapter(handles.database, options.uid)
  return { data, presence, personalAppearance, relay, feeds }
}

export { createDataServices, openDataHandles, purgeFirestore }
export type { DataHandles, DataServices, DataServicesOptions }
