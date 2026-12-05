import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase } from 'firebase/database'

export const loopback = ['localhost', '127.0.0.1'].includes(location.hostname)

async function initialize() {
  const env = import.meta.env
  const demo = loopback && env.VITE_GATHER_EMULATOR === '1'
  const config = demo ? {
    projectId: 'demo-t3-gather', apiKey: 'demo-key', authDomain: 'localhost', databaseURL: 'https://demo-t3-gather-default-rtdb.firebaseio.com',
  } : env.VITE_FIREBASE_PROJECT_ID ? {
    projectId: env.VITE_FIREBASE_PROJECT_ID, apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN, databaseURL: env.VITE_FIREBASE_DATABASE_URL,
  } : await (await fetch('/__/firebase/init.json')).json()
  if (!config.projectId || !config.apiKey || !config.databaseURL) throw new Error('Configure the Firebase web app and RTDB URL first.')
  const app = initializeApp(config)
  const auth = getAuth(app)
  const db = getDatabase(app)
  if (demo) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectDatabaseEmulator(db, '127.0.0.1', 9000)
  }
  return { auth, db, projectId: config.projectId as string, inviteBase: demo ? location.origin : 'https://' + config.projectId + '.web.app' }
}

export type GatherClient = Awaited<ReturnType<typeof initialize>>
let connection: Promise<GatherClient> | undefined
export function connect() { return connection ??= initialize() }
