import { CHRISTMAS_SKIN_CONFIG } from '#client/plugins/skins/christmas/constants.ts'
import { LUNAR_NEW_YEAR_SKIN_CONFIG } from '#client/plugins/skins/lunar-new-year/constants.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { dismissFarmSummary } from '#e2e/support/farm.ts'

test('themes live in Settings and retired saved skins fall back cleanly to default', async ({
  page,
}) => {
  const activeSeasonal = [CHRISTMAS_SKIN_CONFIG, LUNAR_NEW_YEAR_SKIN_CONFIG].find(
    (skin) => Date.now() < Date.parse(skin.availableUntil),
  )
  const expectedDefaultSkin = activeSeasonal ? activeSeasonal.id : 'default'
  const expectedDefaultMenuLabel = activeSeasonal
    ? new RegExp(activeSeasonal.name)
    : 'Sunlit 777 Campus'
  await signInAs(page, 'bob')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-skin', expectedDefaultSkin)
  const settings = page.getByRole('button', { name: 'Settings', exact: true })
  await settings.click()
  await page.getByRole('button', { name: 'Skin' }).click()
  await expect(page.getByRole('menuitemradio', { name: expectedDefaultMenuLabel })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(page.getByRole('menuitemradio', { name: 'Starlight Night' })).toHaveCount(0)
  await page.getByRole('menuitemradio', { name: 'Sunlit 777 Campus' }).click()
  await expect(html).toHaveAttribute('data-skin', 'default')
  await expect(page.getByRole('menu', { name: 'Skin' })).toBeHidden()
  await expect(page.getByRole('navigation', { name: 'Settings' })).toBeHidden()
  await page.evaluate(() => {
    window.localStorage.setItem('t3-gather:skin', 'dev-night')
  })
  await page.reload()
  await expect(html).toHaveAttribute('data-skin', 'default')
  await settings.click()
  await expect(page.getByRole('region', { name: 'Your profile' })).toContainText('Bob')
})

test('Settings launches Farm without a chat bar and exiting restores the single input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await signInAs(page, 'grace')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page
    .getByRole('navigation', { name: 'Settings' })
    .getByRole('button', { name: 'Games', exact: true })
    .click()
  await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  const game = page.getByRole('region', { name: 'Farm', exact: true })
  await expect(game).toBeVisible()
  await expect(game.locator('canvas')).toHaveCount(1, { timeout: 15_000 })
  await dismissFarmSummary(page)
  await expect(page.getByRole('region', { name: 'Gather bar' })).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0)
  await game.getByRole('button', { name: 'Exit game' }).click()
  await expect(game).toHaveCount(0)
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Settings' })).toBeHidden()
  await expect(page.getByRole('main', { name: 'Office' }).locator('canvas')).toHaveCount(1)
})
