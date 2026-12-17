import { randomUUID } from 'node:crypto'
import type { APIRequestContext, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

const OFFICE_TILE_PX = 48
const PLAYER_AREA = { x: 480, y: 180, width: 320, height: 300 }
const projectId = 'demo-t3-gather'
const authPort = Number(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT ?? 9099)
const firestorePort = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
const adminHeaders = { Authorization: 'Bearer owner' }

const paddedSheet = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 384
    const context = canvas.getContext('2d')!
    context.fillStyle = '#ff00ff'
    for (let y = 33; y < 384; y += 96)
      for (let x = 30; x < 384; x += 96) context.fillRect(x, y, 36, 30)
    return canvas.toDataURL('image/png').split(',')[1]
  })

const visibleTiles = async (page: Page): Promise<{ wide: number; high: number }> => {
  const shot = (await page.screenshot({ clip: PLAYER_AREA })).toString('base64')
  const pixels = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data: rgba } = context.getImageData(0, 0, canvas.width, canvas.height)
    const columns = new Set<number>()
    const rows = new Set<number>()
    for (let index = 0; index < rgba.length; index += 4) {
      if (rgba[index] < 220 || rgba[index + 1] > 60 || rgba[index + 2] < 220) continue
      columns.add((index / 4) % canvas.width)
      rows.add(Math.floor(index / 4 / canvas.width))
    }
    return { wide: columns.size, high: rows.size }
  }, shot)
  return { wide: pixels.wide / OFFICE_TILE_PX, high: pixels.high / OFFICE_TILE_PX }
}

const openProfile = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
}

const applyPaddedCharacter = async (page: Page, creatorKey?: string): Promise<void> => {
  await openProfile(page)
  await page.getByRole('button', { name: 'Open Creator wizard' }).click()
  const wizard = page.getByRole('dialog', { name: 'Creator wizard' })
  await expect(wizard.getByRole('button', { name: 'Add source images' })).toBeEnabled()
  await wizard.getByLabel('Choose source images').setInputFiles({
    name: 'padded.png',
    mimeType: 'image/png',
    buffer: Buffer.from(await paddedSheet(page), 'base64'),
  })
  await wizard.getByLabel('Name', { exact: true }).fill('Padded character')
  const steps = wizard.getByRole('navigation', { name: 'Creator steps' })
  await steps.getByRole('button', { name: 'Actions', exact: true }).click()
  await wizard.getByRole('button', { name: 'Add cell 1 to timeline' }).click()
  await steps.getByRole('button', { name: 'Preview and use' }).click()
  if (creatorKey) {
    await wizard.getByRole('button', { name: 'Preview in office' }).click()
    await wizard.getByRole('slider', { name: /^Height/ }).press(creatorKey)
    await steps.getByRole('button', { name: 'Preview and use' }).click()
  }
  await wizard.getByRole('button', { name: 'Use as my personal appearance' }).click()
  await expect(wizard.getByText('Personal appearance applied.')).toBeVisible({ timeout: 60_000 })
  await wizard.getByRole('button', { name: 'Close wizard' }).click()
}

const memberUrl = async (request: APIRequestContext, email: string): Promise<string> => {
  const response = await request.get(
    `http://127.0.0.1:${authPort}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:batchGet`,
    { headers: adminHeaders },
  )
  expect(response.ok()).toBe(true)
  const { users } = (await response.json()) as { users?: { email?: string; localId: string }[] }
  const uid = users?.find((user) => user.email === email)?.localId
  expect(uid).toBeTruthy()
  return `http://127.0.0.1:${firestorePort}/v1/projects/${projectId}/databases/(default)/documents/members/${uid}`
}

test('Profile owns personal settings and appearance tools while People lists teammates', async ({
  page,
}) => {
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'People', exact: true }).click()
  const people = page.getByRole('dialog', { name: 'People', exact: true })
  await expect(people.getByRole('article', { name: 'Alice', exact: true })).toContainText(
    'Alice (you)',
  )
  await expect(people.getByRole('button', { name: 'Edit profile' })).toHaveCount(0)
  await expect(people.getByRole('button', { name: 'Open Creator wizard' })).toHaveCount(0)
  await expect(people.getByRole('button', { name: 'Open appearance gallery' })).toHaveCount(0)
  await people.getByRole('button', { name: 'Close People' }).click()

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  const profile = page.getByRole('dialog', { name: 'Profile', exact: true })
  const creatorButton = profile.getByRole('button', { name: 'Open Creator wizard' })
  const galleryButton = profile.getByRole('button', { name: 'Open appearance gallery' })
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 900, height: 500 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await creatorButton.scrollIntoViewIfNeeded()
    await expect(creatorButton).toBeInViewport()
    await galleryButton.scrollIntoViewIfNeeded()
    await expect(galleryButton).toBeInViewport()
    await creatorButton.click()
    const wizard = page.getByRole('dialog', { name: 'Creator wizard' })
    await expect(wizard).toBeVisible()
    const closeWizard = wizard.getByRole('button', { name: 'Close wizard' })
    await expect(closeWizard).toBeInViewport()
    await closeWizard.click()
    await expect(creatorButton).toBeFocused()
    await galleryButton.click()
    const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
    await expect(gallery).toBeVisible()
    await gallery.getByRole('button', { name: 'Close gallery' }).click()
    await expect(galleryButton).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await page.screenshot({ path: '../../output/playwright/profile-compact.png' })
})

test('character size starts at 1.5 tiles, stops at 3 tiles and survives reload', async ({
  page,
}) => {
  const account = `size-${randomUUID().slice(0, 8)}`
  await signInAs(page, account, { email: `${account}@team.example.com` })
  const size = page.getByRole('slider', { name: 'Character size' })
  const change = async (key: string, tiles: string) => {
    await size.press(key)
    await expect(size).toHaveAttribute('aria-busy', 'false')
    await expect(size).toHaveValue(tiles)
  }

  await openProfile(page)
  await expect(size).toHaveValue('1.5')
  await expect(size).toHaveAttribute('aria-valuetext', '1.5 tiles')
  await change('ArrowRight', '1.6')
  await change('Home', '0.5')
  await change('ArrowLeft', '0.5')
  await change('End', '3')
  await change('ArrowRight', '3')
  await captureVerificationViews(page, 'Profile character size')

  await page.reload()
  await openProfile(page)
  await expect(size).toHaveValue('3')
  for (const viewport of [
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await size.scrollIntoViewIfNeeded()
    await expect(size).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('the office sizes a padded upload by its visible pixels and limits its width', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1280, height: 720 })
  const account = `padded-${randomUUID().slice(0, 8)}`
  await signInAs(page, account, { email: `${account}@team.example.com` })
  await applyPaddedCharacter(page)

  for (const { key, wide, high } of [
    { key: null, wide: 1.8, high: 1.5 },
    { key: 'End', wide: 3, high: 3 / 1.2 },
    { key: 'Home', wide: 0.6, high: 0.5 },
  ]) {
    if (key) {
      await openProfile(page)
      const size = page.getByRole('slider', { name: 'Character size' })
      await size.press(key)
      await expect(size).toHaveAttribute('aria-busy', 'false')
    }
    await page.getByRole('button', { name: 'Close Profile' }).click()
    await expect
      .poll(
        async () => {
          const tiles = await visibleTiles(page)
          return Math.max(Math.abs(tiles.wide - wide), Math.abs(tiles.high - high))
        },
        { timeout: 30_000 },
      )
      .toBeLessThan(0.1)
    await page.screenshot({ path: testInfo.outputPath(`character-size-${key ?? 'default'}.png`) })
  }
})

test('a size from Creator becomes the Profile size, and a Profile size stays first', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  const account = `creator-${randomUUID().slice(0, 8)}`
  const email = `${account}@team.example.com`
  await signInAs(page, account, { email })
  await applyPaddedCharacter(page, 'Home')
  const size = page.getByRole('slider', { name: 'Character size' })
  await expect(size).toHaveValue('0.5')

  const cleared = await request.patch(
    `${await memberUrl(request, email)}?updateMask.fieldPaths=appearanceHeightTiles`,
    { headers: adminHeaders, data: { fields: {} } },
  )
  expect(cleared.ok()).toBe(true)
  expect(JSON.stringify(await cleared.json())).not.toContain('appearanceHeightTiles')
  await page.reload()
  await openProfile(page)
  await expect(size).toHaveValue('0.5', { timeout: 30_000 })

  await size.press('End')
  await expect(size).toHaveAttribute('aria-busy', 'false')
  await page.reload()
  await openProfile(page)
  await expect(size).toHaveValue('3')
})

test('keeps one Profile editor when an edit finishes behind Gallery', async ({ page }) => {
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
  await page.getByRole('button', { name: 'Open appearance gallery' }).click()
  const gallery = page.getByRole('dialog', { name: 'Appearance gallery' })
  await expect(gallery).toBeVisible()
  await page
    .getByRole('button', { name: 'Cancel', exact: true, includeHidden: true })
    .dispatchEvent('click')
  await gallery.getByRole('button', { name: 'Close gallery' }).click()
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click()
  await expect(page.getByRole('form', { name: 'Edit profile', exact: true })).toHaveCount(1)
  await expect(page.getByRole('radiogroup', { name: 'Avatar', exact: true })).toHaveCount(1)
})
