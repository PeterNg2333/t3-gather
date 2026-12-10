import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'
import type { DataHandles } from '@/kernel/firebase/data.layer.ts'
import type { UsableFirebaseConfig } from '@/kernel/firebase/types.ts'

class FirebaseClient {
  readonly app: FirebaseApp
  readonly auth: Auth
  readonly config: UsableFirebaseConfig
  private dataHandles: Promise<DataHandles> | null = null

  constructor(config: UsableFirebaseConfig, appName?: string) {
    this.config = config
    this.app = initializeApp(config.options, appName)
    this.auth = getAuth(this.app)
    if (config.kind === 'emulator') {
      const { host, ports } = FIREBASE_EMULATOR
      connectAuthEmulator(this.auth, `http://${host}:${ports.auth}`, { disableWarnings: true })
    }
  }

  connectData(): Promise<DataHandles> {
    this.dataHandles ??= import('@/kernel/firebase/data.layer.ts').then((layer) =>
      layer.openDataHandles(this.app, this.config),
    )
    return this.dataHandles
  }

  async resetData(): Promise<void> {
    const current = this.dataHandles
    this.dataHandles = null
    if (!current) return
    const [handles, layer] = await Promise.all([current, import('@/kernel/firebase/data.layer.ts')])
    await layer.purgeFirestore(handles.firestore)
  }

  dispose(): Promise<void> {
    return deleteApp(this.app)
  }
}

export { FirebaseClient }
