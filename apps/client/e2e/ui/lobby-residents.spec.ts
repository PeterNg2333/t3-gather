import { signInAs } from '#e2e/support/auth.ts'
import { officeFloor, walkLobbyTo } from '#e2e/support/lobby.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

interface NpcPosition {
  id: string
  name: string
  x: number
  y: number
}

const npcPositions = async (page: Parameters<typeof officeFloor>[0]): Promise<NpcPosition[]> =>
  JSON.parse((await officeFloor(page).getAttribute('data-npcs')) ?? '[]') as NpcPosition[]

test('Stripe prank opens only the music link and its off switch survives reload independently of NPCs', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 900, height: 500 })
  await signInAs(page, 'alice')
  const badge = page.getByRole('complementary', { name: 'Stripe integration easter egg' })
  await expect(badge).toBeVisible()
  await expect.poll(async () => (await npcPositions(page)).length).toBe(2)
  const link = badge.getByRole('link')
  await expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  await page.context().route('https://www.youtube.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Music destination</title>',
    }),
  )
  const popupOpened = page.waitForEvent('popup')
  await link.click()
  const popup = await popupOpened
  await expect(popup).toHaveURL('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  await popup.close()
  await page.getByRole('button', { name: 'Turn off Stripe easter egg' }).click()
  await expect(badge).toHaveCount(0)
  await page.reload()
  await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
  await expect(badge).toHaveCount(0)
  await expect.poll(async () => (await npcPositions(page)).length).toBe(2)
  await page.getByRole('button', { name: 'Shortcut settings' }).click()
  const toggle = page.getByRole('checkbox', { name: 'Stripe easter egg' })
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await page.keyboard.press('Escape')
  await expect(badge).toBeVisible()
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    const frame = (await officeFloor(page).boundingBox())!
    const box = (await badge.boundingBox())!
    expect(box.x).toBeGreaterThan(frame.x + frame.width / 2)
    expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width)
    expect(box.y).toBeGreaterThanOrEqual(frame.y)
    await link.click({ trial: true })
    await page.screenshot({ path: testInfo.outputPath(`stripe-${viewport.width}.png`) })
  }
})

test('compact Preview can turn off the prank when device storage is rejected', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 320 })
  await page.goto('/?display=preview')
  await signInAs(page, 'bob')
  await page.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'gather:stripe-easter-egg') throw new DOMException('Blocked', 'SecurityError')
      write.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: 'Shortcut settings' }).click()
  const toggle = page.getByRole('checkbox', { name: 'Stripe easter egg' })
  await toggle.uncheck()
  await expect(toggle).not.toBeChecked()
  await expect(page.getByText('Could not save. This session only.')).toBeVisible()
  await expect(
    page.getByRole('complementary', { name: 'Stripe integration easter egg' }),
  ).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await npcPositions(page)).length).toBe(2)
})

test('contributor NPCs stroll, pause for conversations, react, and resume after Escape', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await signInAs(page, 'carol')
  await expect.poll(async () => (await npcPositions(page)).length).toBe(2)
  const before = await npcPositions(page)
  await expect
    .poll(async () => JSON.stringify(await npcPositions(page)))
    .not.toBe(JSON.stringify(before))
  await walkLobbyTo(page, 'x', 21)
  await walkLobbyTo(page, 'y', 18)
  await page.screenshot({ path: testInfo.outputPath('resident-npcs-patrol.png') })
  await page.keyboard.press('e')
  const dialog = page.getByRole('dialog', { name: 'PeterNg2333 · NPC', exact: true })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('NPC · Builder')).toBeVisible()
  await expect(
    dialog.getByText('I used to be a statue. The walking upgrade was worth it.'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Chat again' }).click()
  await expect(
    dialog.getByText('My code has no bugs. Just surprise campus activities.'),
  ).toBeVisible()
  await dialog.getByRole('button', { name: 'Share a coffee' }).click()
  await expect(dialog.getByText('☕ Cheers! One imaginary coffee, infinite energy.')).toBeVisible()
  await dialog.getByRole('button', { name: 'High five' }).click()
  await expect(
    dialog.getByText('✋ High five! That shipped better than my last commit.'),
  ).toBeVisible()
  const paused = (await npcPositions(page))[0]
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await dialog.getByRole('button', { name: 'High five' }).click({ trial: true })
    await page.screenshot({ path: testInfo.outputPath(`resident-dialog-${viewport.width}.png`) })
  }
  expect((await npcPositions(page))[0]).toEqual(paused)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect
    .poll(async () => JSON.stringify((await npcPositions(page))[0]))
    .not.toBe(JSON.stringify(paused))
  await page.reload()
  await expect.poll(async () => (await npcPositions(page)).length).toBe(2)
})
