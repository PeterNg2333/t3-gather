import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { get, goOffline, ref, serverTimestamp, update, type Database } from 'firebase/database'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import type { FirebaseClient } from '@/kernel/firebase/firebase.client.ts'
import { FX_LIMITS } from '@/shared/lobby/fx/fx.constants.ts'
import { FX_PICTURE_LIMITS } from '@/shared/lobby/fx/fx-picture.dto.ts'
import { createTestClient } from './emulator.helper.ts'

const picture = {
  size: 8,
  colors: ['#ffffff'],
  rows: Array.from({ length: 8 }, () => '11111111'),
}
const oversized = 'x'.repeat(100_000)
const malformed: readonly [string, unknown][] = [
  ['a scalar picture list', oversized],
  ['a boolean picture list', true],
  ['a numeric picture list', 1],
  ['a scalar colour list', [{ ...picture, colors: oversized }]],
  ['a scalar row list', [{ ...picture, rows: oversized }]],
  ['a boolean colour list', [{ ...picture, colors: true }]],
  ['a numeric row list', [{ ...picture, rows: 1 }]],
  ['a missing first picture', { 1: picture }],
  ['a missing first colour', [{ ...picture, colors: { 1: '#ffffff' } }]],
  ['a colour gap', [{ ...picture, colors: { 0: '#ffffff', 2: '#000000' } }]],
  ['too few rows', [{ ...picture, rows: ['11111111'] }]],
  ['too many rows for size eight', [{ ...picture, rows: [...picture.rows, '11111111'] }]],
  [
    'a row gap',
    [
      {
        ...picture,
        rows: Object.fromEntries(
          picture.rows.map((row, index) => [index, row]).filter(([index]) => index !== 3),
        ),
      },
    ],
  ],
]

let client: FirebaseClient
let database: Database
let uid: string

beforeEach(async () => {
  client = createTestClient('fx-picture-rules')
  const id = crypto.randomUUID()
  const credential = GoogleAuthProvider.credential(
    JSON.stringify({ sub: id, email: `fx-pictures-${id}@team.example.com`, email_verified: true }),
  )
  uid = (await signInWithCredential(client.auth, credential)).user.uid
  database = (await client.connectData()).database
})

afterEach(async () => {
  goOffline(database)
  await client.dispose()
})

const cast = (pictures: unknown): Promise<void> => {
  const stamp = serverTimestamp()
  return update(ref(database), {
    [`aifx/${uid}`]: { t: stamp, x: 10, y: 12 },
    [`aifxBody/${uid}`]: {
      t: stamp,
      spec: {
        v: 1,
        kind: 'effect',
        name: 'Picture boundary',
        palette: { primary: '#ffffff', secondary: '#ffffff', glow: '#ffffff', gradient: 'none' },
        durationMs: 2000,
        shake: 0,
        flash: 0,
        layers: [
          {
            piece: 'rain',
            anchor: 'caster',
            depth: 'body',
            motion: 'fall',
            motif: 'none',
            sprite: 'custom1',
            color: 'primary',
            blend: 'normal',
            scale: 1,
            count: 1,
            startMs: 0,
            durationMs: 1000,
            spin: 0,
          },
        ],
        pictures,
      },
    },
    [`aifxQuota/${uid}`]: { t: stamp, d: Math.floor(Date.now() / 86_400_000), c: 1 },
  })
}

describe('picture containers on the real RTDB rules boundary', () => {
  test.each(malformed)('rejects %s before consuming quota', async (_label, pictures) => {
    await expect(cast(pictures)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    expect((await get(ref(database, `aifxQuota/${uid}`))).exists()).toBe(false)
  })

  test.each([8, 9, 10, 11, 12, 13, 14, 15, 16])(
    'accepts a complete %s-cell drawing',
    async (size) => {
      const drawing = {
        size,
        colors: Array.from({ length: 6 }, () => '#ffffff'),
        rows: Array.from({ length: size }, () => '123456'.repeat(3).slice(0, size)),
      }
      await cast([drawing, drawing])
      const body: unknown = (await get(ref(database, `aifxBody/${uid}`))).val()
      const bodyBytes = new TextEncoder().encode(JSON.stringify(body)).length
      expect(bodyBytes).toBeLessThan(FX_LIMITS.payloadMaxBytes)
      expect(JSON.stringify([drawing, drawing]).length).toBeLessThanOrEqual(
        FX_PICTURE_LIMITS.jsonMax,
      )
      if (size === 16)
        console.info(
          JSON.stringify({
            maxPictureJsonBytes: JSON.stringify([drawing, drawing]).length,
            acceptedBodyJsonBytes: bodyBytes,
          }),
        )
    },
  )
})
