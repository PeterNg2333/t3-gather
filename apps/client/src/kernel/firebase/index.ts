import { AuthAdapter } from '@/kernel/firebase/auth.adapter.ts'
import { resolveFirebaseConfig } from '@/kernel/firebase/config.resolver.ts'
import { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { createDocumentTabActivity } from '@/kernel/firebase/presence.helper.ts'
import { SessionService } from '@/kernel/firebase/session.service.ts'
import { DeviceContentStore } from '@/kernel/host/content-store.service.ts'
import type { FirebaseEnv, TabActivity } from '@/kernel/firebase/types.ts'
import type { AuthPort } from '@/kernel/ports/auth.port.ts'
import type { SessionPort } from '@/kernel/ports/session.port.ts'
import type { Readable } from '@/shared/types.ts'

interface FirebaseBackend {
  status: 'ready'
  mode: 'emulator' | 'project'
  auth: AuthPort
  session: Readable<SessionPort | null>
  resetCache(): Promise<void>
  dispose(): Promise<void>
}

interface MissingFirebaseBackend {
  status: 'missing'
  problems: string[]
}

const createFirebaseBackend = ({
  env,
  tab,
}: {
  env: FirebaseEnv
  tab: TabActivity
}): FirebaseBackend | MissingFirebaseBackend => {
  const config = resolveFirebaseConfig(env)
  if (config.kind === 'missing') {
    return { status: 'missing', problems: config.problems }
  }
  const client = new FirebaseClient(config)
  const auth = new AuthAdapter(client)
  const content = new DeviceContentStore()
  const session = new SessionService({ client, auth, tab, content })
  return {
    status: 'ready',
    mode: config.kind,
    auth,
    session,
    resetCache: async () => {
      await Promise.allSettled([content.clear(), client.resetData()])
    },
    dispose: async () => {
      await session.dispose()
      content.dispose()
      auth.dispose()
      await client.dispose()
    },
  }
}

export { createDocumentTabActivity, createFirebaseBackend }
export type { FirebaseBackend, MissingFirebaseBackend }
