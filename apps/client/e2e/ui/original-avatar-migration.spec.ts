import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const projectId = 'demo-t3-gather'
const authPort = Number(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT ?? 9099)
const firestorePort = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
const adminHeaders = { Authorization: 'Bearer owner' }
const actionUrl = `data:image/png;base64,${readFileSync(fileURLToPath(new URL('../fixtures/legacy-actions.png', import.meta.url))).toString('base64')}`

const legacyImage = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const context = canvas.getContext('2d')!
    context.fillStyle = '#2f85d5'
    context.fillRect(0, 0, 64, 64)
    return canvas.toDataURL('image/png')
  })

test('old Replace image becomes a personal package and remains selectable after reload', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const account = `avatar-patch-${crypto.randomUUID().slice(0, 8)}`
  const email = `${account}@team.example.com`
  await signInAs(page, account, { email })
  const imageUrl = await legacyImage(page)
  const accountsResponse = await request.get(
    `http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet`,
    { headers: adminHeaders },
  )
  expect(accountsResponse.ok()).toBe(true)
  const accounts = (await accountsResponse.json()) as {
    users?: { email?: string; localId: string }[]
  }
  const uid = accounts.users?.find((user) => user.email === email)?.localId
  expect(uid).toBeTruthy()
  const memberUrl = `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${uid}`
  const patch = await request.patch(`${memberUrl}?updateMask.fieldPaths=avatar`, {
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
  })
  expect(patch.ok()).toBe(true)
  await page.reload()
  await expect(page.getByRole('main', { name: 'Office', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  const card = gallery.getByRole('button', { name: 'Preview my appearance' })
  await expect(card).toContainText('Original avatar', { timeout: 30_000 })
  await card.click()
  await expect(gallery.getByLabel('Appearance details')).toContainText('Original avatar')
  await expect
    .poll(() =>
      gallery.locator('canvas[aria-label="idle facing down preview"]').evaluate((canvas) => {
        const surface = canvas as HTMLCanvasElement
        const pixels = surface.getContext('2d')?.getImageData(0, 0, surface.width, surface.height)
        return pixels?.data.some((alpha, index) => index % 4 === 3 && alpha > 0) ?? false
      }),
    )
    .toBe(true)
  const memberResponse = await request.get(memberUrl, { headers: adminHeaders })
  expect(memberResponse.ok()).toBe(true)
  const member = (await memberResponse.json()) as {
    fields?: {
      appearanceRef?: { mapValue?: { fields?: { packageId?: { stringValue?: string } } } }
      avatar?: { mapValue?: { fields?: { customImageUrl?: { stringValue?: string } } } }
    }
  }
  expect(member.fields?.appearanceRef?.mapValue?.fields?.packageId?.stringValue).toBe(
    'original-avatar',
  )
  expect(member.fields?.avatar?.mapValue?.fields?.customImageUrl?.stringValue).toBe(imageUrl)
  await gallery.getByRole('button', { name: 'Close gallery' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  await expect(page.getByRole('button', { name: 'Preview my appearance' })).toContainText(
    'Original avatar',
  )
})

test('old image and action sheet join Gallery without replacing Studio selection', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const account = `legacy-pair-${crypto.randomUUID().slice(0, 8)}`
  const email = `${account}@team.example.com`
  await signInAs(page, account, { email })
  const imageUrl = await legacyImage(page)
  const accountsResponse = await request.get(
    `http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet`,
    { headers: adminHeaders },
  )
  expect(accountsResponse.ok()).toBe(true)
  const accounts = (await accountsResponse.json()) as {
    users?: { email?: string; localId: string }[]
  }
  const uid = accounts.users?.find((user) => user.email === email)?.localId
  expect(uid).toBeTruthy()
  const root = `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents`
  const slot = (id: string, kind: string, url: string) => ({
    mapValue: {
      fields: {
        id: { stringValue: id },
        name: { stringValue: id },
        kind: { stringValue: kind },
        imageUrl: { stringValue: url },
      },
    },
  })
  const library = await request.patch(`${root}/assetLibraries/${uid}`, {
    headers: adminHeaders,
    data: {
      fields: {
        slots: {
          mapValue: {
            fields: {
              '0': slot('old-image', 'avatar', imageUrl),
              '1': slot('old-actions', 'actions', actionUrl),
            },
          },
        },
        updatedAt: { integerValue: String(Date.now()) },
      },
    },
  })
  expect(library.ok()).toBe(true)
  const memberUrl = `${root}/members/${uid}`
  const patch = await request.patch(
    `${memberUrl}?updateMask.fieldPaths=avatar&updateMask.fieldPaths=appearanceRef`,
    {
      headers: adminHeaders,
      data: {
        fields: {
          avatar: {
            mapValue: {
              fields: {
                presetId: { stringValue: 'default' },
                assetId: { stringValue: 'old-image' },
                actionAssetId: { stringValue: 'old-actions' },
              },
            },
          },
          appearanceRef: {
            mapValue: {
              fields: {
                source: { stringValue: 'official' },
                packageId: { stringValue: 'studio-avatar-one' },
                versionId: { stringValue: 'v1' },
              },
            },
          },
        },
      },
    },
  )
  expect(patch.ok()).toBe(true)
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  await expect(gallery.getByRole('button', { name: 'Preview my appearance' })).toContainText(
    'Original avatar',
    { timeout: 30_000 },
  )
  const actions = gallery.getByRole('button', { name: 'Preview Original actions' })
  await expect(actions).toBeVisible()
  await actions.click()
  await expect(gallery.getByLabel('Appearance details')).toContainText('Original actions')
  await expect
    .poll(() =>
      gallery.getByLabel('idle facing down preview').evaluate((canvas) => {
        const surface = canvas as HTMLCanvasElement
        return surface.getContext('2d')?.getImageData(32, 20, 1, 1).data[3] ?? 0
      }),
    )
    .toBeGreaterThan(0)
  await gallery.getByRole('combobox', { name: 'Preview action' }).selectOption('farm')
  await expect
    .poll(() =>
      gallery.getByLabel('farm facing down preview').evaluate((canvas) => {
        const surface = canvas as HTMLCanvasElement
        return surface.getContext('2d')?.getImageData(32, 20, 1, 1).data[0] ?? 0
      }),
    )
    .toBeGreaterThan(200)
  const before = await request.get(memberUrl, { headers: adminHeaders })
  expect((await before.json()).fields.appearanceRef.mapValue.fields.source.stringValue).toBe(
    'official',
  )
  await gallery.getByRole('button', { name: 'Apply my appearance' }).click()
  await expect(gallery).not.toBeVisible({ timeout: 30_000 })
  const after = await request.get(memberUrl, { headers: adminHeaders })
  expect((await after.json()).fields.appearanceRef.mapValue.fields.packageId.stringValue).toBe(
    'original-actions',
  )
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  await expect(page.getByRole('button', { name: 'Preview my appearance' })).toContainText(
    'Original actions',
  )
  await expect(page.getByRole('button', { name: 'Preview Original avatar' })).toBeVisible({
    timeout: 30_000,
  })
  const clearSelection = await request.patch(`${memberUrl}?updateMask.fieldPaths=appearanceRef`, {
    headers: adminHeaders,
    data: { fields: {} },
  })
  expect(clearSelection.ok()).toBe(true)
  await page.reload()
  await expect
    .poll(async () => {
      const member = await request.get(memberUrl, { headers: adminHeaders })
      const data = (await member.json()) as {
        fields?: {
          appearanceRef?: { mapValue?: { fields?: { packageId?: { stringValue?: string } } } }
        }
      }
      return data.fields?.appearanceRef?.mapValue?.fields?.packageId?.stringValue
    })
    .toBe('original-actions')
})
