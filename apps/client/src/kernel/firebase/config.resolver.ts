import * as z from 'zod/mini'
import { DEMO_PROJECT, FIREBASE_ENV_FLAGS } from '@/kernel/firebase/constants.ts'
import type { FirebaseEnv, ResolvedFirebaseConfig } from '@/kernel/firebase/types.ts'
import { formatSchemaProblems } from '@/shared/helpers/index.ts'

const RequiredSchema = z.string().check(z.minLength(1))
const OptionalSchema = z.optional(z.string())

const ProjectEnvSchema = z.object({
  VITE_FIREBASE_PROJECT_ID: RequiredSchema,
  VITE_FIREBASE_API_KEY: RequiredSchema,
  VITE_FIREBASE_AUTH_DOMAIN: RequiredSchema,
  VITE_FIREBASE_DATABASE_URL: RequiredSchema,
  VITE_FIREBASE_STORAGE_BUCKET: OptionalSchema,
  VITE_FIREBASE_MESSAGING_SENDER_ID: OptionalSchema,
  VITE_FIREBASE_APP_ID: OptionalSchema,
})

const resolveFirebaseConfig = (env: FirebaseEnv): ResolvedFirebaseConfig => {
  const companyDomain = env.VITE_COMPANY_DOMAIN?.trim() || null
  if (env.DEV && env.VITE_FIREBASE_EMULATORS !== FIREBASE_ENV_FLAGS.emulatorsOff) {
    return { kind: 'emulator', options: { ...DEMO_PROJECT }, companyDomain }
  }
  const parsed = ProjectEnvSchema.safeParse(env)
  if (!parsed.success) {
    return { kind: 'missing', problems: formatSchemaProblems(ProjectEnvSchema, env, 'env') }
  }
  const project = parsed.data
  return {
    kind: 'project',
    companyDomain,
    options: {
      projectId: project.VITE_FIREBASE_PROJECT_ID,
      apiKey: project.VITE_FIREBASE_API_KEY,
      authDomain: project.VITE_FIREBASE_AUTH_DOMAIN,
      databaseURL: project.VITE_FIREBASE_DATABASE_URL,
      storageBucket: project.VITE_FIREBASE_STORAGE_BUCKET || undefined,
      messagingSenderId: project.VITE_FIREBASE_MESSAGING_SENDER_ID || undefined,
      appId: project.VITE_FIREBASE_APP_ID || undefined,
    },
  }
}

export { resolveFirebaseConfig }
