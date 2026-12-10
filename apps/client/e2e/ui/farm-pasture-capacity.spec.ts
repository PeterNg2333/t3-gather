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
  }) => {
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
      await shop.locator('[data-species="chicken"] button').click()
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
