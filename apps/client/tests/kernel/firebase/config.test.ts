import { describe, expect, test } from 'vitest'
import firebaseJsonText from '../../../../../firebase.json?raw'
import { resolveFirebaseConfig } from '@/kernel/firebase/config.resolver.ts'
import { DEMO_PROJECT, FIREBASE_EMULATOR } from '@/kernel/firebase/constants.ts'

const project = {
  VITE_FIREBASE_PROJECT_ID: 'acme-prod',
  VITE_FIREBASE_API_KEY: 'key',
  VITE_FIREBASE_AUTH_DOMAIN: 'acme-prod.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://acme-prod-default-rtdb.firebaseio.com',
  VITE_FIREBASE_APP_ID: '',
}

describe('resolveFirebaseConfig', () => {
  test('dev mode uses the demo emulator project even when real values exist', () => {
    const config = resolveFirebaseConfig({ DEV: true, ...project, VITE_COMPANY_DOMAIN: 'acme.dev' })
    expect(config).toEqual({ kind: 'emulator', options: DEMO_PROJECT, companyDomain: 'acme.dev' })
  })

  test('dev mode can opt out of the emulators', () => {
    const config = resolveFirebaseConfig({
      DEV: true,
      ...project,
      VITE_FIREBASE_EMULATORS: 'false',
    })
    expect(config.kind).toBe('project')
  })

  test('production uses the project values and drops empty optionals', () => {
    const config = resolveFirebaseConfig({ DEV: false, ...project })
    expect(config).toEqual({
      kind: 'project',
      companyDomain: null,
      options: {
        projectId: 'acme-prod',
        apiKey: 'key',
        authDomain: 'acme-prod.firebaseapp.com',
        databaseURL: 'https://acme-prod-default-rtdb.firebaseio.com',
        storageBucket: undefined,
        messagingSenderId: undefined,
        appId: undefined,
      },
    })
  })

  test('production reports every missing value', () => {
    const config = resolveFirebaseConfig({ DEV: false, VITE_FIREBASE_PROJECT_ID: 'acme-prod' })
    expect(config.kind).toBe('missing')
    expect(config.kind === 'missing' && config.problems).toEqual([
      'env.VITE_FIREBASE_API_KEY: expected string',
      'env.VITE_FIREBASE_AUTH_DOMAIN: expected string',
      'env.VITE_FIREBASE_DATABASE_URL: expected string',
    ])
  })
})

describe('emulator constants', () => {
  test('match the emulators block in firebase.json', () => {
    const { emulators } = JSON.parse(firebaseJsonText)
    const { host, ports } = FIREBASE_EMULATOR
    expect(emulators.auth).toEqual({ host, port: ports.auth })
    expect(emulators.firestore).toEqual({ host, port: ports.firestore })
    expect(emulators.database).toEqual({ host, port: ports.database })
  })
})
