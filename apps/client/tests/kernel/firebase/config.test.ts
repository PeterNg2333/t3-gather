import { describe, expect, test } from 'vitest'
import firebaseJsonText from '@repo/firebase.json?raw'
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

describe('hosting Content-Security-Policy', () => {
  const parseDirectives = (): Record<string, string[]> => {
    const parsed = JSON.parse(firebaseJsonText) as {
      hosting: {
        headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
      }
    }
    const rule = parsed.hosting.headers.find((entry) => entry.source === '!/__/**')
    const csp =
      rule?.headers.find((header) => header.key === 'Content-Security-Policy')?.value ?? ''
    return Object.fromEntries(
      csp
        .split(';')
        .map((part) => part.trim().split(/\s+/).filter(Boolean))
        .filter((tokens) => tokens.length > 0)
        .map(([name, ...values]) => [name, values]),
    )
  }

  test('allows Firebase RTDB long-polling script and disconnect frame endpoints without opening whole RTDB domains', () => {
    const directives = parseDirectives()
    expect(directives['script-src']).toContain('https://*.firebasedatabase.app/.lp')
    expect(directives['script-src']).toContain('https://*.firebaseio.com/.lp')
    expect(directives['script-src']).not.toContain('https://*.firebasedatabase.app')
    expect(directives['script-src']).not.toContain('https://*.firebaseio.com')
    expect(directives['script-src']).not.toContain("'unsafe-inline'")
    expect(directives['frame-src']).toContain('https://*.firebasedatabase.app/.lp')
    expect(directives['frame-src']).toContain('https://*.firebaseio.com/.lp')
    expect(directives['connect-src']).toEqual(
      expect.arrayContaining([
        'https://*.firebasedatabase.app',
        'wss://*.firebasedatabase.app',
        'https://*.firebaseio.com',
        'wss://*.firebaseio.com',
      ]),
    )
  })
})
