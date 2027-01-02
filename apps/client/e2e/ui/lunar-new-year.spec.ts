import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { officeFloor } from '#e2e/support/lobby.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

const festivalPanel = (page: Page) => page.locator('section.cny-festival')

const openFestival = async (page: Page) => {
  await page.getByRole('button', { name: '新春抽獎與紅包', exact: true }).click()
  const panel = festivalPanel(page)
  await expect(panel).toBeVisible()
  return panel
}

const ensureFarmWallet = async (page: Page) => {
  const panel = festivalPanel(page)
  const wallet = panel.getByLabel('持有農場金幣')
  await expect(wallet).not.toContainText('…')
  if ((await wallet.textContent())?.includes('未開農場')) {
    await panel.getByRole('button', { name: '回大廳' }).click()
    await openFarm(page)
    await page.getByRole('button', { name: 'Exit game', exact: true }).click()
    await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
    await openFestival(page)
    await expect(wallet).not.toContainText('未開農場')
  }
}

test.describe.serial('Lunar New Year festival', () => {
  test('activates festive skin, disables unfunded draws, and fits compact viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await signInAs(page, 'erin')
    await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.skin))
      .toBe('lunar-new-year')
    await captureVerificationViews(page, 'lunar-new-year-lobby')

    const panel = await openFestival(page)
    await expect(panel.getByLabel('獎池總額')).toContainText('888,888')
    await expect(panel.getByLabel('持有農場金幣')).toContainText('未開農場')
    await expect(panel.getByRole('button', { name: /立即抽獎/ })).toBeDisabled()
    await captureVerificationViews(page, 'lunar-new-year-panel')

    await panel.getByRole('tab', { name: /紅包系統/ }).click()
    await expect(panel.getByRole('heading', { name: /派發新年紅包/ })).toBeVisible()
    await expect(panel.getByRole('button', { name: /派出.*紅包/ })).toBeDisabled()

    await page.setViewportSize({ width: 640, height: 480 })
    const overflowCompact = await panel.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflowCompact).toBeLessThanOrEqual(0)

    await page.setViewportSize({ width: 390, height: 320 })
    const overflowTiny = await panel.evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflowTiny).toBeLessThanOrEqual(0)
  })

  test('draws from seed money pool with reload persistence and lets teammates send and claim red packets', async ({
    browser,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    await signInAs(page, 'alice')
    let panel = await openFestival(page)
    await ensureFarmWallet(page)

    const drawButton = panel.getByRole('button', { name: /立即抽獎/ })
    await expect(drawButton).toBeEnabled()
    await drawButton.click()
    await expect(panel.getByLabel('個人抽獎統計')).toContainText('已抽 1 次')

    await page.reload()
    panel = await openFestival(page)
    await expect(panel.getByLabel('個人抽獎統計')).toContainText('已抽 1 次')

    await panel.getByRole('tab', { name: /紅包系統/ }).click()
    await panel.getByLabel('紅包總金額').fill('100')
    await panel.getByLabel('紅包封數').fill('2')
    await panel.getByLabel('賀年祝福語').fill('恭喜發財 E2E')
    await panel.getByRole('button', { name: /派出 100 金幣紅包/ }).click()

    const packetCard = panel.locator('article.cny-packet-card', { hasText: '恭喜發財 E2E' })
    await expect(packetCard).toBeVisible()
    await expect(packetCard).toContainText('已領 0/2 封')
    await captureVerificationViews(page, 'lunar-new-year-red-packets')

    const bobContext = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    try {
      const bobPage = await bobContext.newPage()
      await signInAs(bobPage, 'bob')
      const bobPanel = await openFestival(bobPage)
      await ensureFarmWallet(bobPage)
      await bobPanel.getByRole('tab', { name: /紅包系統/ }).click()
      const bobCard = bobPanel.locator('article.cny-packet-card', { hasText: '恭喜發財 E2E' })
      await expect(bobCard).toBeVisible()
      await bobCard.getByRole('button', { name: /開紅包搶利是/ }).click()
      await expect(bobCard).toContainText('你搶咗')
      await expect(bobCard.getByRole('button', { name: /開紅包搶利是/ })).toHaveCount(0)
      await expect(packetCard).toContainText('已領 1/2 封')
    } finally {
      await bobContext.close()
    }
  })
})
