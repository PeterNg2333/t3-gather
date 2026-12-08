import { expect, type Page } from '@playwright/test'

const openCloudFarm = async (page: Page, baseURL: string): Promise<void> => {
  await page.goto(baseURL)
  await expect(page.getByRole('main', { name: 'Office', exact: true })).toBeVisible()
  const updates = page.getByRole('dialog', { name: 'Update log', exact: true })
  if (await updates.isVisible())
    await updates.getByRole('button', { name: /^(Got it|Mark as read)$/ }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Your profile' })).toBeVisible()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  await page.getByRole('button', { name: 'Start farming', exact: true }).click()
  await expect(
    page.getByRole('group', { name: 'Choose a plot', exact: true }).getByRole('button').first(),
  ).toBeVisible()
}

const clearCloudTestCrop = async (
  page: Page,
  observer: Page,
  baseURL: string,
  plot: number | null,
): Promise<void> => {
  if (plot === null) return
  await openCloudFarm(page, baseURL)
  const game = page.getByRole('region', { name: 'Farm', exact: true })
  const crop = game.getByRole('button', { name: new RegExp(`^Plot ${plot}: White Radish`) })
  if ((await crop.count()) > 0) {
    await game.getByRole('button', { name: 'Tools', exact: true }).click()
    await game
      .getByRole('dialog', { name: 'Tools', exact: true })
      .getByRole('button', { name: 'Clear', exact: true })
      .click()
    await crop.click()
    await game
      .getByRole('dialog', { name: 'Remove this growing crop?', exact: true })
      .getByRole('button', { name: 'Clear', exact: true })
      .click()
  }
  await expect(game.getByRole('button', { name: `Plot ${plot}: Empty`, exact: true })).toBeVisible()
  await openCloudFarm(page, baseURL)
  await expect(game.getByRole('button', { name: `Plot ${plot}: Empty`, exact: true })).toBeVisible()
  await game.getByRole('button', { name: `Plot ${plot}: Empty`, exact: true }).hover()
  const status = game.getByRole('group', { name: `Plot ${plot} status`, exact: true })
  await expect(status.locator('.farm-plot-status-stage')).toHaveText('Empty')
  await expect(status.getByRole('progressbar')).toHaveCount(0)
  await expect(
    observer.getByRole('button', { name: `Plot ${plot}: Empty`, exact: true }),
  ).toBeVisible()
  console.info(`Cloud farm test crop cleared from plot ${plot}; reload confirmed.`)
}

export { openCloudFarm, clearCloudTestCrop }
