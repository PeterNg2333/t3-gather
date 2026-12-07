import { expect, type Page } from '@playwright/test'

const dismissFarmSummary = async (page: Page): Promise<void> => {
  const summary = page.getByRole('dialog', { name: 'While you were away', exact: true })
  await expect(summary).toBeVisible()
  await summary.getByRole('button', { name: 'Start farming', exact: true }).click()
}

const openFarm = async (page: Page, options: { readSummary?: boolean } = {}): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  if (options.readSummary !== false) await dismissFarmSummary(page)
}
export { dismissFarmSummary, openFarm }
