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

const expectResidents = async (page: Parameters<typeof officeFloor>[0]) => {
  await expect
    .poll(async () => (await npcPositions(page)).map(({ name }) => name).sort())
    .toEqual(['PeterNg2333', 'SChiu-project', 'mongzy0223'])
}

const simpoPosition = async (page: Parameters<typeof officeFloor>[0]) =>
  (await npcPositions(page)).find(({ id }) => id === 'resident-npc:simpo')

const clickSimpoFromArenaPath = async (page: Parameters<typeof officeFloor>[0]) => {
  const canvas = officeFloor(page).locator('canvas')
  const bounds = (await canvas.boundingBox())!
  const simpo = (await simpoPosition(page))!
  const desktopTile = 48
  await canvas.click({
    position: {
      x: bounds.width / 2 + (simpo.x - 23) * desktopTile,
      y: bounds.height / 2 + (simpo.y - 24.5) * desktopTile,
    },
  })
}

test('Stripe prank opens only the music link and its off switch survives reload independently of NPCs', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 900, height: 500 })
  await signInAs(page, 'alice')
  const badge = page.getByRole('region', { name: 'Stripe integration easter egg' })
  await expect(badge).toBeVisible()
  await expectResidents(page)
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
  await expectResidents(page)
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
  await expect(page.getByRole('region', { name: 'Stripe integration easter egg' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expectResidents(page)
})

test('contributor NPCs stroll, pause for conversations, react, and resume after Escape', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await signInAs(page, 'carol')
  await expectResidents(page)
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
  await expectResidents(page)
})

test('Simpo talks about skills on the Arena path, pauses and resumes independently', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await signInAs(page, 'carol')
  await expectResidents(page)
  await expect(officeFloor(page)).not.toHaveAttribute('data-players', /resident-npc:/)
  await walkLobbyTo(page, 'x', 22)
  await walkLobbyTo(page, 'y', 21)
  await expect
    .poll(
      async () => {
        const npc = await simpoPosition(page)
        return npc?.x === 22 && npc.y === 22
      },
      { timeout: 10_000, intervals: [100, 250] },
    )
    .toBe(true)
  await page.screenshot({ path: testInfo.outputPath('simpo-from-fountain.png') })
  await walkLobbyTo(page, 'y', 24)
  await walkLobbyTo(page, 'x', 23)
  await expect.poll(async () => (await simpoPosition(page))?.name).toBe('SChiu-project')
  await page.screenshot({ path: testInfo.outputPath('simpo-near-arena.png') })
  await page.keyboard.press('e')
  const dialog = page.getByRole('dialog', { name: 'Simpo · NPC', exact: true })
  await expect(dialog.getByText('NPC · Contributor · SChiu-project')).toBeVisible()
  await expect(dialog.getByText(/statue by the Art workshop/)).toBeVisible()
  const paused = await simpoPosition(page)
  await dialog.getByRole('button', { name: 'Chat again' }).click()
  await expect(dialog.getByText(/Try \/skill in chat/)).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('simpo-conversation.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => simpoPosition(page)).not.toEqual(paused)
  await clickSimpoFromArenaPath(page)
  await expect(dialog).toBeVisible()
  const stopped = await simpoPosition(page)
  await page.setViewportSize({ width: 390, height: 320 })
  const actions = ['Chat again', 'Share a coffee', 'High five']
  for (const name of actions) {
    await expect(dialog.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 })
  }
  await dialog.getByRole('button', { name: 'Share a coffee' }).click()
  await expect(dialog.getByText(/One imaginary coffee/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'High five' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: testInfo.outputPath('simpo-compact.png') })
  await dialog.getByRole('button', { name: 'High five' }).click()
  await expect(dialog.getByText(/That shipped better/)).toBeVisible()
  expect(await simpoPosition(page)).toEqual(stopped)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => simpoPosition(page)).not.toEqual(stopped)
  await page.reload()
  await expectResidents(page)
})
