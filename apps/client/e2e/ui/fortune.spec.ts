import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const fortunePanel = (page: Page) => page.locator('section.fortune')

const openFortune = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: '每日求籤', exact: true }).click()
  return fortunePanel(page)
}

const ensureFortuneOpen = async (page: Page) => {
  const fortune = fortunePanel(page)
  if (!(await fortune.isVisible())) {
    return openFortune(page)
  }
  return fortune
}

test('the first daily draw is free, persists across reload, and stays inside a compact viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInAs(page, 'alice')
  let fortune = await ensureFortuneOpen(page)
  await expect(fortune).toBeVisible()

  await expect(fortune.getByRole('button', { name: '點擊求籤', exact: true })).toBeVisible()
  await fortune.getByRole('button', { name: '點擊求籤', exact: true }).click()

  await expect(fortune.getByText('白話解', { exact: true })).toBeVisible()
  await expect(fortune.getByRole('button', { name: /再求一籤/ })).toBeVisible()

  await page.reload()
  fortune = await openFortune(page)
  await expect(fortune.getByText('白話解', { exact: true })).toBeVisible()
  await expect(fortune.getByRole('button', { name: '免費求籤', exact: true })).not.toBeVisible()
  await expect(fortune.getByRole('button', { name: /再求一籤/ })).toBeVisible()

  await page.setViewportSize({ width: 640, height: 480 })
  const overflowX = await fortune.evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(overflowX).toBeLessThanOrEqual(0)
})
