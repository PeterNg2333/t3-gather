import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { GOOGLE_SIGN_IN } from '@/kernel/firebase/constants.ts'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import type {
  AccessStatus,
  AuthPort,
  AuthSnapshot,
  BeforeSignOutHook,
} from '@/kernel/ports/auth.port.ts'
import type { Dispose } from '@/shared/types.ts'

const SIGNED_OUT: AuthSnapshot = {
  status: 'signed-out',
  access: 'pending',
  user: null,
  error: null,
}

class AuthAdapter implements AuthPort {
  private readonly client: FirebaseClient
  private readonly store: StoreApi<AuthSnapshot>
  private readonly hooks = new Set<BeforeSignOutHook>()
  private readonly stopListening: Dispose

  constructor(client: FirebaseClient) {
    this.client = client
    this.store = createStore<AuthSnapshot>()(() => ({ ...SIGNED_OUT, status: 'unknown' }))
    this.stopListening = onAuthStateChanged(client.auth, (user) =>
      this.store.setState(
        user
          ? {
              status: 'signed-in',
              access: 'pending',
              error: null,
              user: {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName,
                photoUrl: user.photoURL,
              },
            }
          : SIGNED_OUT,
      ),
    )
  }

  readonly get = (): AuthSnapshot => this.store.getState()

  readonly subscribe = (listener: (snapshot: AuthSnapshot) => void): Dispose =>
    this.store.subscribe((snapshot) => listener(snapshot))

  setAccess(access: AccessStatus, error: string | null = null): void {
    if (this.get().status === 'signed-in') {
      this.store.setState({ access, error })
    }
  }

  async signInWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider()
    const { companyDomain } = this.client.config
    provider.setCustomParameters({
      prompt: GOOGLE_SIGN_IN.prompt,
      ...(companyDomain ? { hd: companyDomain } : {}),
    })
    try {
      this.store.setState({ error: null })
      await signInWithPopup(this.client.auth, provider)
    } catch (error) {
      this.store.setState({ error: error instanceof Error ? error.message : String(error) })
    }
  }

  beforeSignOut(hook: BeforeSignOutHook): Dispose {
    this.hooks.add(hook)
    return () => {
      this.hooks.delete(hook)
    }
  }

  async signOut(): Promise<void> {
    const results = await Promise.allSettled([...this.hooks].map(async (hook) => hook()))
    results
      .filter((result) => result.status === 'rejected')
      .forEach((result) => console.error('beforeSignOut hook failed', result.reason))
    await signOut(this.client.auth)
  }

  dispose(): void {
    this.stopListening()
    this.hooks.clear()
  }
}

export { AuthAdapter }
