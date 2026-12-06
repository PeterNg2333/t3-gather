import type { FirebaseApp } from 'firebase/app'
import { connectDatabaseEmulator, getDatabase, type Database } from 'firebase/database'
import { connectFirestoreEmulator, initializeFirestore, type Firestore } from 'firebase/firestore'
import { FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'
import type { UsableFirebaseConfig } from '@/kernel/firebase/types.ts'

interface DataHandles {
  firestore: Firestore
  database: Database
}

const openDataHandles = (app: FirebaseApp, config: UsableFirebaseConfig): DataHandles => {
  const firestore = initializeFirestore(app, { ignoreUndefinedProperties: true })
  const database = getDatabase(app, config.options.databaseURL)
  if (config.kind === 'emulator') {
    const { host, ports } = FIREBASE_EMULATOR
    connectFirestoreEmulator(firestore, host, ports.firestore)
    connectDatabaseEmulator(database, host, ports.database)
  }
  return { firestore, database }
}

export { openDataHandles }
export type { DataHandles }
