import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('the chosen skin is applied and survives a reload', async ({ page }) => {
  await signInAs(page, 'bob')
  const html = page.locator('html')
  await expect(html).toHaveAttribute('data-skin', 'default')
  await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
    'data-player-x',
    /\d/,
  )
  await page.screenshot({ path: '../../output/playwright/office-default.png' })

  await page.getByRole('button', { name: 'Skin' }).click()
  await expect(page.getByRole('menuitemradio', { name: 'Studio Daylight' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await page.getByRole('menuitemradio', { name: 'Starlight Night' }).click()

  await expect(html).toHaveAttribute('data-skin', 'dev-night')
  await expect(page.getByRole('menu', { name: 'Skin' })).toBeHidden()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(9, 13, 22)')
  await page.getByRole('button', { name: 'Skin', exact: true }).click()
  const pikachuLoaded = page.waitForResponse(
    (response) => response.url().includes('pikachu') && response.ok(),
  )
  await page.getByRole('menuitemradio', { name: 'Pokémon', exact: true }).click()
  await pikachuLoaded
  await expect(html).toHaveAttribute('data-skin', 'pokemon')
  await page.waitForTimeout(150)
  await page.screenshot({ path: '../../output/playwright/office-pokemon.png' })

  await page.reload()
  await expect(page.getByRole('region', { name: 'Your profile' })).toContainText('Bob')
  await expect(html).toHaveAttribute('data-skin', 'pokemon')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(23, 46, 49)')
})

test('the Games menu launches Farm and Exit returns to the office', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await signInAs(page, 'carol')

  await page.getByRole('button', { name: 'Games' }).click()
  await page.getByRole('menuitem', { name: 'Farm' }).click()

  const game = page.getByRole('region', { name: 'Farm', exact: true })
  await expect(game).toBeVisible()
  await expect(game.locator('canvas')).toHaveCount(1, { timeout: 15_000 })
  await expect(game.getByRole('button', { name: 'Market', exact: true })).toBeVisible()
  await expect(game.getByRole('group', { name: 'Choose a plot' })).toBeVisible()

  const dock = page.getByRole('navigation', { name: 'Dock', exact: true })
  const toggle = page.getByRole('button', { name: 'Gather menu', exact: true })
  await expect(dock).toBeHidden()
  await expect(toggle).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  const plot = game.locator('[data-plot="0"]')
  expect((await plot.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  const gameBox = (await game.boundingBox())!
  const composer = page.getByRole('region', { name: 'Unified input' })
  const composerBox = (await composer.boundingBox())!
  expect(gameBox.y + gameBox.height).toBeLessThanOrEqual(composerBox.y)
  await plot.click({ trial: true })
  await page.getByRole('button', { name: /^Chat/ }).click()
  await page.getByRole('option', { name: /@general/ }).click()
  await page.getByRole('button', { name: 'Collapse conversation' }).click()
  await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
  await page.screenshot({ path: '../../output/playwright/farm-landscape-input.png' })
  await toggle.click()
  await expect(dock).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  const toggleBox = (await toggle.boundingBox())!
  await expect
    .poll(async () => {
      const dockBox = (await dock.boundingBox())!
      return dockBox.y + dockBox.height
    })
    .toBeLessThan(toggleBox.y)
  await dock.getByRole('button', { name: 'Skin', exact: true }).click()
  await expect(page.getByRole('menu', { name: 'Skin', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dock).toBeHidden()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await page.setViewportSize({ width: 600, height: 600 })
  await expect(plot).toBeVisible()
  expect((await plot.boundingBox())!.height).toBeGreaterThanOrEqual(70)

  await game.getByRole('button', { name: 'Exit game' }).click()

  await expect(game).toHaveCount(0)
  await expect(dock).toBeHidden()
  await expect(toggle).toBeVisible()
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(dock).toBeVisible()
  await expect(toggle).toHaveCount(0)
  await expect(page.getByRole('main', { name: 'Office' }).locator('canvas')).toHaveCount(1)
  await expect(page.getByRole('main', { name: 'Office' })).toBeVisible()
})
