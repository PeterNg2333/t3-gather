import { expect, type Page } from '@playwright/test'

const dismissFarmSummary = async (page: Page): Promise<void> => {
  await expect(page.getByRole('group', { name: /^(Farm interface|農場介面)$/ })).toHaveAttribute(
    'aria-busy',
    'false',
  )
  const summary = page.getByRole('dialog', { name: /^(While you were away|你離開之後)$/ })
  if (await summary.isVisible())
    await summary.getByRole('button', { name: /^(Start farming|開始種田)$/ }).click()
}

const openFarm = async (page: Page, options: { readSummary?: boolean } = {}): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  if (options.readSummary !== false) await dismissFarmSummary(page)
}
export { dismissFarmSummary, openFarm }
