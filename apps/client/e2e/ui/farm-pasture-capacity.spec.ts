import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { clickRoamingAnimal, openFarm } from '#e2e/support/farm.ts'
import { farmFixture, populateFarm, record, objects } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const fillEnclosure = async (
  page: Page,
  { name, species }: { name: 'Nest' | 'Pen'; species: string },
): Promise<void> => {
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  const badge = farm.locator(`.farm-enclosure-${name.toLowerCase()}`)
  await expect(badge).toHaveText(`${name} · 6/6`)
  await badge.click()
  const panel = farm.getByRole('dialog', { name, exact: true })
  for (const slots of [7, 8, 9, 10, 11, 12]) {
    await panel.getByRole('button', { name: `Upgrade ${name}`, exact: true }).click()
    await expect(badge).toHaveText(`${name} · 6/${slots}`)
  }
  await expect(panel.getByText('Fully upgraded', { exact: true })).toBeVisible()
  const buy = panel.locator(`[data-species="${species}"] .farm-market-select`)
  for (const used of [7, 8, 9, 10, 11, 12]) {
    await buy.click()
    await panel
      .getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
      .getByRole('button', { name: 'Buy', exact: true })
      .click()
    await expect(badge).toHaveText(`${name} · ${used}/12`)
  }
  await expect(buy).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
}

test('a full pasture keeps each animal and the cat clickable between the mobile controls', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 320, height: 568 })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  try {
    await fixture.update((state) => populateFarm(state))
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    const animals = farm.locator('.farm-world-animal')
    await expect(animals).toHaveCount(13)
    const nestBadge = farm.locator('.farm-enclosure-nest')
    await expect(nestBadge).toHaveText('Nest · 6/6')
    await expect(nestBadge).toHaveAttribute('data-upgrade', 'ready')
    await nestBadge.click()
    const nestShop = farm.getByRole('dialog', { name: 'Nest', exact: true })
    await nestShop.getByRole('button', { name: 'Upgrade Nest', exact: true }).click()
    await expect(nestBadge).toHaveText('Nest · 6/7')
    await page.keyboard.press('Escape')
    await expect(nestShop).toBeHidden()
    for (const animal of await animals.all()) {
      await clickRoamingAnimal(animal)
      const selected = (await animal.getAttribute('data-species'))
        ? 'data-selected'
        : 'aria-pressed'
      await expect(animal).toHaveAttribute(selected, 'true')
      await expect(farm.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(farm.getByRole('dialog')).toHaveCount(0)
    }
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('both enclosures upgrade to twelve slots, hold twenty-four animals and keep them after a reload', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(180_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  try {
    await fixture.update((state) => {
      populateFarm(state)
      state.level = 100
      state.pastureProgress = { level: 100, xp: 0 }
      state.coins = 5_000_000
    })
    await expect(farm.getByLabel('Coins: 5000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await fillEnclosure(page, { name: 'Nest', species: 'chicken' })
    await fillEnclosure(page, { name: 'Pen', species: 'cow' })
    expect((await fixture.read()).production).toMatchObject({ nestLevel: 9, penLevel: 9 })
    await page.reload()
    await openFarm(page)
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await expect(farm.locator('.farm-enclosure-nest')).toHaveText('Nest · 12/12')
    await expect(farm.locator('.farm-enclosure-pen')).toHaveText('Pen · 12/12')
    await expect(farm.locator('.farm-world-animal[data-species]')).toHaveCount(24)
    expect(objects(record((await fixture.read()).production).animals)).toHaveLength(24)
    await page.screenshot({ path: testInfo.outputPath('pasture-twenty-four-animals.png') })
  } finally {
    await page.close()
    await fixture.restore()
  }
})

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 320 },
]) {
  test(`legacy pasture returns from four animals to two slots at ${viewport.width}`, async ({
    page,
    request,
  }, testInfo) => {
    await page.setViewportSize(viewport)
    await signInAs(page, 'heidi')
    await openFarm(page)
    const fixture = await farmFixture(request, 'Heidi')
    try {
      await fixture.update((state) => {
        populateFarm(state)
        delete state.pastureProgress
        const stock = record(state.production)
        stock.nestLevel = 2
        stock.animals = objects(stock.animals)
          .slice(0, 4)
          .map((animal, index) => ({
            ...animal,
            id: `legacy-${index}`,
            species: 'chicken',
            enclosure: 'nest',
            cyclesDone: 4,
            readyBatches: 0,
          }))
      })
      const farm = page.getByRole('region', { name: 'Farm', exact: true })
      await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
      await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
      const badge = farm.locator('.farm-enclosure-nest')
      await expect(badge).toHaveText('Nest · 4/2')
      if (viewport.width < 500) {
        const penButton = (await farm.locator('.farm-enclosure-pen').boundingBox())!
        const nestButton = (await badge.boundingBox())!
        const profile = (await farm.locator('.farm-profile-card').boundingBox())!
        const wallet = (await farm.locator('.farm-wallet').boundingBox())!
        expect(penButton.x + penButton.width).toBeLessThanOrEqual(profile.x)
        expect(wallet.x + wallet.width).toBeLessThanOrEqual(nestButton.x)
      }
      for (const used of [4, 3, 2]) {
        await badge.click()
        const shop = farm.getByRole('dialog', { name: 'Nest', exact: true })
        await expect(shop.locator('[data-species="chicken"] button')).toBeDisabled()
        await expect(shop.locator('[data-species="chicken"] button')).toBeInViewport({
          ratio: 0.98,
        })
        await page.keyboard.press('Escape')
        await clickRoamingAnimal(farm.locator('.farm-world-animal[data-species="chicken"]').first())
        await farm
          .getByRole('dialog', { name: 'Hen', exact: true })
          .getByRole('button', {
            name: 'Whole harvest',
            exact: true,
          })
          .click()
        await expect(badge).toHaveText(`Nest · ${used - 1}/2`)
      }
      await page.reload()
      await openFarm(page)
      await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
      await expect(badge).toHaveText('Nest · 1/2')
      if (viewport.width < 500) {
        await page.addStyleTag({
          content:
            '.farm-enclosure-upgrade { font-family: Arial, sans-serif; letter-spacing: 1px }',
        })
      }
      await badge.click()
      const shop = farm.getByRole('dialog', { name: 'Nest', exact: true })
      await expect(shop).toBeVisible()
      const bounds = (await shop.boundingBox())!
      expect(bounds.width).toBeGreaterThan(viewport.width < 500 ? 340 : 800)
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.y).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width)
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height)
      expect(await shop.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
      const hen = shop.locator('[data-species="chicken"] button')
      await expect(hen).toBeInViewport({ ratio: 0.98 })
      await shop.getByRole('button', { name: 'Pen', exact: true }).click()
      const pen = farm.getByRole('dialog', { name: 'Pen', exact: true })
      await expect(pen).toBeVisible()
      await expect(pen.locator('[data-species="chicken"]')).toHaveCount(0)
      await expect(pen.getByRole('button', { name: /Upgrade Nest/i })).toHaveCount(0)
      await pen.getByRole('button', { name: 'Nest', exact: true }).click()
      await expect(hen).toBeInViewport({ ratio: 0.98 })
      await page.screenshot({ path: testInfo.outputPath('animal-shop-' + viewport.width + '.png') })
      const before = (await fixture.read()).coins
      await hen.click()
      const confirmation = shop.getByRole('alertdialog', { name: 'Confirm purchase' })
      await expect(confirmation.getByRole('button', { name: 'Buy', exact: true })).toBeInViewport({
        ratio: 1,
      })
      await page.keyboard.press('Escape')
      await expect(confirmation).toBeHidden()
      expect((await fixture.read()).coins).toBe(before)
      await expect(badge).toHaveText('Nest · 1/2')
      await hen.click()
      await farm
        .getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
        .getByRole('button', { name: 'Buy', exact: true })
        .click()
      await expect(badge).toHaveText('Nest · 2/2')
      await expect(shop.locator('[data-species="chicken"] button')).toBeDisabled()
      expect(record((await fixture.read()).production).nestLevel).toBe(2)
    } finally {
      await page.close()
      await fixture.restore()
    }
  })
}
