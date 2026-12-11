import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const projectId = 'demo-t3-gather'
const authPort = Number(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT ?? 9099)
const firestorePort = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
const adminHeaders = { Authorization: 'Bearer owner' }

const deviceState = (page: Page) =>
  page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((database) => database.name ?? '')
    if (!names.includes('t3-personal-appearance-cache'))
      return {
        keys: [] as string[],
        firestore: names.some((name) => name.startsWith('firestore/')),
      }
    const keys = await new Promise<string[]>((resolve) => {
      const request = indexedDB.open('t3-personal-appearance-cache', 2)
      request.onerror = () => resolve([])
      request.onsuccess = () => {
        const database = request.result
        if (!database.objectStoreNames.contains('meta')) {
          database.close()
          resolve([])
          return
        }
        const rows = database.transaction('meta').objectStore('meta').getAllKeys()
        rows.onsuccess = () => {
          database.close()
          resolve(rows.result.map(String))
        }
        rows.onerror = () => resolve([])
      }
    })
    return { keys, firestore: names.some((name) => name.startsWith('firestore/')) }
  })

const openGallery = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  await expect(gallery.getByRole('button', { name: 'Preview my appearance' })).toContainText(
    'Original avatar',
    { timeout: 30_000 },
  )
  return gallery
}

test('personal appearance images stay on the device across reloads and leave on sign-out', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const account = `device-cache-${crypto.randomUUID().slice(0, 8)}`
  const email = `${account}@team.example.com`
  await signInAs(page, account, { email })
  const accountsResponse = await request.get(
    `http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet`,
    { headers: adminHeaders },
  )
  const accounts = (await accountsResponse.json()) as {
    users?: { email?: string; localId: string }[]
  }
  const uid = accounts.users?.find((user) => user.email === email)?.localId ?? ''
  expect(uid).toBeTruthy()
  const imageUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable')
    context.fillStyle = '#37a864'
    context.fillRect(0, 0, 64, 64)
    return canvas.toDataURL('image/png')
  })
  const patch = await request.patch(
    `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${uid}?updateMask.fieldPaths=avatar`,
    {
      headers: adminHeaders,
      data: {
        fields: {
          avatar: {
            mapValue: {
              fields: {
                presetId: { stringValue: 'default' },
                customImageUrl: { stringValue: imageUrl },
              },
            },
          },
        },
      },
    },
  )
  expect(patch.ok()).toBe(true)
  await page.reload()
  let gallery = await openGallery(page)
  await expect(
    gallery.getByRole('checkbox', { name: 'Cache personal appearances on this device' }),
  ).toBeChecked()
  await expect
    .poll(async () => (await deviceState(page)).keys.length, { timeout: 30_000 })
    .toBeGreaterThan(0)
  const before = await deviceState(page)
  expect(before.firestore).toBe(false)
  expect(before.keys.every((key) => key.startsWith(`appearance/${uid}/original-avatar/`))).toBe(
    true,
  )
  expect(before.keys.every((key) => /#[a-f0-9]{64}$/.test(key))).toBe(true)

  await page.reload()
  gallery = await openGallery(page)
  await gallery.getByRole('button', { name: 'Preview my appearance' }).click()
  await expect
    .poll(() =>
      gallery.locator('canvas[aria-label="idle facing down preview"]').evaluate((canvas) => {
        const surface = canvas as HTMLCanvasElement
        return (
          surface
            .getContext('2d')
            ?.getImageData(0, 0, surface.width, surface.height)
            .data.some((value, index) => index % 4 === 3 && value > 0) ?? false
        )
      }),
    )
    .toBe(true)
  expect((await deviceState(page)).keys).toEqual(expect.arrayContaining(before.keys))

  await gallery.getByRole('button', { name: 'Close gallery' }).click()
  await page.getByRole('button', { name: 'Close Profile' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  await expect.poll(async () => (await deviceState(page)).keys).toEqual([])
  await expect.poll(async () => (await deviceState(page)).firestore).toBe(false)
})
