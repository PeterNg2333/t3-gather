import type { Dispose, Readable, Uid } from '@/shared/types.ts'

type AuthStatus = 'unknown' | 'signed-out' | 'signed-in'

type AccessStatus = 'pending' | 'granted' | 'denied'

interface AuthUser {
  uid: Uid
  email: string | null
  displayName: string | null
  photoUrl: string | null
}

interface AuthSnapshot {
  status: AuthStatus
  access: AccessStatus
  user: AuthUser | null
  error: string | null
}

type BeforeSignOutHook = () => void | Promise<void>

interface AuthPort extends Readable<AuthSnapshot> {
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  beforeSignOut(hook: BeforeSignOutHook): Dispose
}

export type { AccessStatus, AuthPort, AuthSnapshot, AuthStatus, AuthUser, BeforeSignOutHook }
