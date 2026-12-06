import { signInAs } from './support/auth.ts'
import { expect, test } from './support/fixtures.ts'

test('the chosen skin is applied and survives a reload', async ({ page }) => {
  await signInAs(page, 'bob')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-skin', 'default')

  await page.getByRole('button', { name: 'Skin' }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Studio Daylight' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.getByRole('menuitemradio', { name: 'Starlight Night' }).click()

  await expect(html).toHaveAttribute('data-skin', 'dev-night')
  await expect(page.getByRole('menu', { name: 'Skin' })).toBeHidden()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(9, 13, 22)')

  await page.reload()
  await expect(page.getByRole('region', { name: 'Your profile' })).toContainText('Bob')
  await expect(html).toHaveAttribute('data-skin', 'dev-night')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(9, 13, 22)')
})

test('the Games menu launches QQ Farm and Exit returns to the office', async ({ page }) => {
  await signInAs(page, 'carol')

  await page.getByRole('button', { name: 'Games' }).click()
  await page.getByRole('menuitem', { name: 'QQ Farm' }).click()

  const game = page.getByRole('region', { name: 'QQ Farm', exact: true })
  await expect(game).toBeVisible()
  await expect(game.locator('canvas')).toHaveCount(1, { timeout: 15_000 })
  await expect(game.getByRole('status')).toHaveCount(0)

  await game.getByRole('button', { name: 'Exit game' }).click()

  await expect(game).toHaveCount(0)
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.getByRole('main', { name: 'Office' })).toBeVisible()
})
