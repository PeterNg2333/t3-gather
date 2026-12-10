import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { officeFloor, lobbyPosition, walkLobbyTo } from '#e2e/support/lobby.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

type Direction = 'down' | 'right' | 'up'

const authPort = Number(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT ?? 9099)
const firestorePort = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
const projectId = 'demo-t3-gather'
const adminHeaders = { Authorization: 'Bearer owner' }
const legacyUrl = 'https://legacy-avatar.example.test/bob.png?legacy-appearance-check=1'
const legacyPath = fileURLToPath(
  new URL('../../src/plugins/skins/dev-night/assets/avatar-night.png', import.meta.url),
)

const expectActiveOffice = async (page: Page): Promise<void> => {
  await page.bringToFront()
  await officeFloor(page).locator('canvas').focus()
  await expect(page.locator('html')).toHaveAttribute('data-view-activity', 'active')
  await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
}

test('two players preload the complete official appearance and reuse it while walking', async ({
  page: alice,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(120_000)
  const bobContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const bob = await bobContext.newPage()
  const loaded: Record<'alice' | 'bob', Direction[]> = { alice: [], bob: [] }
  const legacyLoaded: Record<'alice' | 'bob', boolean> = { alice: false, bob: false }
  const errors: string[] = []
  let aliceUid: string | undefined
  let bobUid: string | undefined
  for (const [name, page] of [
    ['alice', alice],
    ['bob', bob],
  ] as const) {
    await page.route(legacyUrl, (route) =>
      route.fulfill({ path: legacyPath, contentType: 'image/png' }),
    )
    page.on('response', (response) => {
      const direction = response.url().match(/appearance-avatar-one-(down|right|up)\.png/)?.[1]
      if (response.ok() && response.headers()['content-type']?.startsWith('image/png') && direction)
        loaded[name].push(direction as Direction)
      if (response.ok() && response.url().includes('legacy-appearance-check=1'))
        legacyLoaded[name] = true
    })
    page.on('pageerror', (error) => errors.push(`${name}: ${error.message}`))
  }

  try {
    await signInAs(alice, 'alice')
    await signInAs(bob, 'bob')
    for (const page of [alice, bob]) {
      await expectActiveOffice(page)
      await expect
        .poll(async () => (await officeFloor(page).getAttribute('data-players'))?.split(',').length)
        .toBe(2)
    }
    expect(loaded.alice).toEqual([])
    expect(loaded.bob).toEqual([])

    const accountsResponse = await request.get(
      `http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet`,
      { headers: adminHeaders },
    )
    expect(accountsResponse.ok()).toBe(true)
    const accounts = (await accountsResponse.json()) as {
      users?: { email?: string; localId: string }[]
    }
    aliceUid = accounts.users?.find((user) => user.email === 'alice@example.com')?.localId
    bobUid = accounts.users?.find((user) => user.email === 'bob@example.com')?.localId
    expect(aliceUid).toBeTruthy()
    expect(bobUid).toBeTruthy()

    const saved = await request.patch(
      `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${aliceUid}?updateMask.fieldPaths=appearanceRef`,
      {
        headers: adminHeaders,
        data: {
          fields: {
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
    expect(saved.ok()).toBe(true)
    for (const [name, viewer] of [
      ['alice', alice],
      ['bob', bob],
    ] as const) {
      await expectActiveOffice(viewer)
      await expect
        .poll(async () =>
          (await officeFloor(viewer).getAttribute('data-players'))?.split(',').sort(),
        )
        .toEqual([aliceUid, bobUid].sort())
      await expect.poll(() => [...loaded[name]].sort()).toEqual(['down', 'right', 'up'])
    }

    const legacy = await request.patch(
      `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${bobUid}?updateMask.fieldPaths=avatar`,
      {
        headers: adminHeaders,
        data: {
          fields: {
            avatar: {
              mapValue: {
                fields: {
                  presetId: { stringValue: 'default' },
                  customImageUrl: { stringValue: legacyUrl },
                },
              },
            },
          },
        },
      },
    )
    expect(legacy.ok()).toBe(true)
    await expect.poll(() => legacyLoaded.alice).toBe(true)
    await expect.poll(() => legacyLoaded.bob).toBe(true)

    await bob.getByRole('button', { name: 'Settings', exact: true }).click()
    await bob.getByRole('button', { name: 'Profile', exact: true }).click()
    await bob.getByRole('button', { name: 'Open appearance gallery' }).click()
    const gallery = bob.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(gallery).toBeVisible()
    await gallery.getByRole('button', { name: 'Preview Studio Avatar v1' }).click()
    await gallery.getByRole('button', { name: 'Apply appearance' }).click()
    await expect(gallery).not.toBeVisible({ timeout: 30_000 })
    await bob.getByRole('button', { name: 'Open appearance gallery' }).click()
    await expect(gallery).toBeVisible()
    await gallery.getByRole('button', { name: 'Use default' }).click()
    const readOriginalFields = async () => {
      const original = await request.get(
        `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${bobUid}`,
        { headers: adminHeaders },
      )
      expect(original.ok()).toBe(true)
      return (await original.json()) as {
        fields?: {
          appearanceRef?: unknown
          avatar?: { mapValue?: { fields?: { customImageUrl?: { stringValue?: string } } } }
        }
      }
    }
    await expect
      .poll(async () => (await readOriginalFields()).fields?.appearanceRef)
      .toEqual({ mapValue: { fields: { source: { stringValue: 'default' } } } })
    const originalFields = await readOriginalFields()
    expect(originalFields.fields?.avatar?.mapValue?.fields?.customImageUrl?.stringValue).toBe(
      legacyUrl,
    )
    await bob.getByRole('button', { name: 'Close Profile' }).click()
    const cachedDownloads = { alice: [...loaded.alice], bob: [...loaded.bob] }

    await walkLobbyTo(alice, 'x', 14)
    await walkLobbyTo(alice, 'x', 15)
    await walkLobbyTo(alice, 'x', 14)
    await walkLobbyTo(alice, 'y', 9)
    expect(loaded).toEqual(cachedDownloads)

    await walkLobbyTo(alice, 'y', 7)
    expect(loaded).toEqual(cachedDownloads)

    await bob.getByRole('button', { name: 'Settings', exact: true }).click()
    await bob.getByRole('button', { name: 'People', exact: true }).click()
    await bob
      .getByRole('article', { name: 'Alice', exact: true })
      .getByRole('button', { name: 'Locate', exact: true })
      .click()
    const aliceX = Math.round(await lobbyPosition(alice, 'x'))
    const aliceY = Math.round(await lobbyPosition(alice, 'y'))
    await expect(bob.getByLabel('Located teammate')).toHaveText(`Alice: ${aliceX}, ${aliceY}`)
    await bob.getByRole('button', { name: 'Close People' }).click()
    await alice.screenshot({ path: '../../output/playwright/c1-appearance-alice.png' })
    await bob.screenshot({ path: '../../output/playwright/c1-appearance-bob.png' })
    expect(errors).toEqual([])
  } finally {
    await bobContext.close()
    if (bobUid) {
      const restored = await request.patch(
        `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${bobUid}?updateMask.fieldPaths=avatar`,
        {
          headers: adminHeaders,
          data: {
            fields: {
              avatar: { mapValue: { fields: { presetId: { stringValue: 'default' } } } },
            },
          },
        },
      )
      expect(restored.ok()).toBe(true)
    }
    if (aliceUid) {
      const restored = await request.patch(
        `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${aliceUid}?updateMask.fieldPaths=appearanceRef`,
        { headers: adminHeaders, data: { fields: {} } },
      )
      expect(restored.ok()).toBe(true)
    }
  }
})
