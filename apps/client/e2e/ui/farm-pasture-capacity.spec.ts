import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { farmFixture, populateFarm, record, objects } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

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
      for (const used of [4, 3, 2]) {
        await badge.click()
        const shop = farm.getByRole('dialog', { name: 'Nest', exact: true })
        await expect(shop.locator('[data-species="chicken"] button')).toBeDisabled()
        await page.keyboard.press('Escape')
        await farm.locator('.farm-world-animal[data-species="chicken"]').first().click()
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
      await shop.getByRole('button', { name: 'Pen', exact: true }).click()
      const pen = farm.getByRole('dialog', { name: 'Pen', exact: true })
      await expect(pen).toBeVisible()
      await expect(pen.locator('[data-species="chicken"]')).toHaveCount(0)
      await expect(pen.getByRole('button', { name: /Upgrade Nest/i })).toHaveCount(0)
      await pen.getByRole('button', { name: 'Nest', exact: true }).click()
      const hen = shop.locator('[data-species="chicken"] button')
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
