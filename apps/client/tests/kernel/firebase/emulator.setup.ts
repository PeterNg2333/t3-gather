import { beforeAll } from 'vitest'
import { DEMO_PROJECT, FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'

beforeAll(async () => {
  const { host, ports } = FIREBASE_EMULATOR
  const response = await fetch(
    `http://${host}:${ports.firestore}/emulator/v1/projects/${DEMO_PROJECT.projectId}/databases/(default)/documents`,
    { method: 'DELETE', signal: AbortSignal.timeout(10_000) },
  )
  if (!response.ok) {
    throw new Error(`Failed to reset the Firestore emulator: HTTP ${response.status}`)
  }
})
