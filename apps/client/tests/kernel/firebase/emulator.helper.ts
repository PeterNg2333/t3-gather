import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { DEMO_PROJECT } from '@/kernel/firebase/constants.ts'
import { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import type { UsableFirebaseConfig } from '@/kernel/firebase/types.ts'

const EMULATOR_CONFIG: UsableFirebaseConfig = {
  kind: 'emulator',
  options: { ...DEMO_PROJECT },
  companyDomain: null,
}

const TEST_EMAILS = {
  alice: 'alice@example.com',
  bob: 'bob@example.com',
  carol: 'carol@example.com',
  mallory: 'mallory@example.com',
} as const

type TestUserName = keyof typeof TEST_EMAILS

const runId = Date.now().toString(36)
let appSequence = 0

const createTestClient = (label: string): FirebaseClient => {
  appSequence += 1
  return new FirebaseClient(EMULATOR_CONFIG, `${label}-${runId}-${appSequence}`)
}

const googleCredential = (name: TestUserName) =>
  GoogleAuthProvider.credential(
    JSON.stringify({ sub: `${name}-${runId}`, email: TEST_EMAILS[name], email_verified: true }),
  )

const signInTestUser = async (client: FirebaseClient, name: TestUserName): Promise<string> => {
  const result = await signInWithCredential(client.auth, googleCredential(name))
  return result.user.uid
}

const waitFor = async (condition: () => boolean, timeoutMs = 10_000): Promise<void> => {
  const startedAt = Date.now()
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('waitFor timed out')
    }
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

export { EMULATOR_CONFIG, createTestClient, googleCredential, signInTestUser, waitFor }
export type { TestUserName }
