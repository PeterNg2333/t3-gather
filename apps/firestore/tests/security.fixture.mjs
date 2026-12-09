import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'

const requireClient = createRequire(new URL('../../client/package.json', import.meta.url))
const { initializeApp, deleteApp } = requireClient('firebase/app')
const {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  signInWithCredential,
  signInAnonymously,
  createUserWithEmailAndPassword,
} = requireClient('firebase/auth')
const {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  terminate,
  setLogLevel,
} = requireClient('firebase/firestore')
const {
  connectDatabaseEmulator,
  get,
  getDatabase,
  goOffline,
  ref,
  remove,
  set,
  update,
  serverTimestamp: databaseTimestamp,
} = requireClient('firebase/database')

const PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-t3-gather'
const runId = randomUUID().replaceAll('-', '')
const clients = {}
const requiredHosts = [
  'FIREBASE_AUTH_EMULATOR_HOST',
  'FIRESTORE_EMULATOR_HOST',
  'FIREBASE_DATABASE_EMULATOR_HOST',
]
for (const name of requiredHosts) {
  assert.ok(
    process.env[name],
    `${name} must be set; run this suite through firebase emulators:exec`,
  )
}

const hostFor = (name) => {
  const address = new URL(`http://${process.env[name]}`)
  return [address.hostname, Number(address.port)]
}

const clientFor = async (name, mode = 'google', claims = {}) => {
  const app = initializeApp(
    {
      projectId: PROJECT,
      apiKey: 'demo-api-key',
      databaseURL: `https://${PROJECT}-default-rtdb.firebaseio.com`,
    },
    `security-${name}-${runId}`,
  )
  const auth = getAuth(app)
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, {
    disableWarnings: true,
  })
  if (mode === 'anonymous') {
    await signInAnonymously(auth)
  } else if (mode === 'password') {
    await createUserWithEmailAndPassword(
      auth,
      `password${runId}@team.example.com`,
      'test-emulator-only-password',
    )
  } else if (mode === 'google') {
    await signInWithCredential(
      auth,
      GoogleAuthProvider.credential(
        JSON.stringify({
          sub: `${name}-${runId}`,
          email: `${name}@example.com`,
          email_verified: true,
          ...claims,
        }),
      ),
    )
  }
  const firestore = getFirestore(app)
  connectFirestoreEmulator(firestore, ...hostFor('FIRESTORE_EMULATOR_HOST'))
  const database = getDatabase(app)
  connectDatabaseEmulator(database, ...hostFor('FIREBASE_DATABASE_EMULATOR_HOST'))
  return { app, firestore, database, uid: auth.currentUser?.uid }
}

const profile = (changes = {}) => ({
  displayName: 'Alice',
  avatar: { presetId: 'avatar-1', tint: '#aabbcc', pattern: 'none' },
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...changes,
})

export {
  update,
  databaseTimestamp,
  profile,
  clientFor,
  clients,
  runId,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  terminate,
  setLogLevel,
  deleteApp,
  get,
  goOffline,
  ref,
  remove,
  set,
}
