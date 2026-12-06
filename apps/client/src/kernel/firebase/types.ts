import type { Dispose } from '@/shared/types.ts'

interface FirebaseEnv {
  DEV: boolean
  VITE_FIREBASE_PROJECT_ID?: string
  VITE_FIREBASE_API_KEY?: string
  VITE_FIREBASE_AUTH_DOMAIN?: string
  VITE_FIREBASE_DATABASE_URL?: string
  VITE_FIREBASE_STORAGE_BUCKET?: string
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  VITE_FIREBASE_APP_ID?: string
  VITE_FIREBASE_EMULATORS?: string
  VITE_COMPANY_DOMAIN?: string
}

interface FirebaseAppOptions {
  projectId: string
  apiKey: string
  authDomain: string
  databaseURL: string
  storageBucket?: string
  messagingSenderId?: string
  appId?: string
}

type ResolvedFirebaseConfig =
  | { kind: 'emulator' | 'project'; options: FirebaseAppOptions; companyDomain: string | null }
  | { kind: 'missing'; problems: string[] }

type UsableFirebaseConfig = Extract<ResolvedFirebaseConfig, { options: FirebaseAppOptions }>

interface TabActivity {
  isActive(): boolean
  onChange(listener: (active: boolean) => void): Dispose
}

export type {
  FirebaseAppOptions,
  FirebaseEnv,
  ResolvedFirebaseConfig,
  TabActivity,
  UsableFirebaseConfig,
}
