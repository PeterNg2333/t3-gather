import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const projectId = 'demo-t3-gather'
const authPort = Number(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT ?? 9099)
const firestorePort = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
const adminHeaders = { Authorization: 'Bearer owner' }
const imageUrl =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWL6n8bwHwAAAP//t07F4gAAAAZJREFUAwAGPAJnX5i+PwAAAABJRU5ErkJggg=='

test('old Replace image becomes a personal package and remains selectable after reload', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const account = `avatar-patch-${crypto.randomUUID().slice(0, 8)}`
  const email = `${account}@team.example.com`
  await signInAs(page, account, { email })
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
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  const card = gallery.getByRole('button', { name: 'Preview my appearance' })
  await expect(card).toContainText('Original avatar')
  await card.click()
  await expect(gallery.getByLabel('Appearance details')).toContainText('Original avatar')
  await expect
    .poll(() =>
      gallery.locator('canvas[aria-label="idle facing down preview"]').evaluate((canvas) => {
        const surface = canvas as HTMLCanvasElement
        return surface.getContext('2d')?.getImageData(0, 0, 1, 1).data[3] ?? 0
      }),
    )
    .toBeGreaterThan(0)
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
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  await expect(page.getByRole('button', { name: 'Preview my appearance' })).toContainText(
    'Original avatar',
  )
})
