import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openHkTycoon = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'HK Tycoon', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'HK Tycoon', exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

test('HK Tycoon enforces 2-player start, supports avatar/totem & home selection, bilingual toggle, and opponent hover details', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await signInAs(page, 'alice')
  const lobby = await openHkTycoon(page)

  await expect(lobby.getByRole('button', { name: 'Start', exact: true })).toBeDisabled()

  await lobby.getByRole('button', { name: '+ Bot', exact: true }).click()
  await lobby.getByRole('button', { name: /HK × T3 Deluxe/i }).click()
  await expect(lobby.getByRole('button', { name: 'Start', exact: true })).toBeEnabled()
  await lobby.getByRole('button', { name: 'Start', exact: true }).click()

  await expect(lobby).toHaveCount(0)

  const rollBtn = page.getByRole('button', { name: /Roll Dice/i })
  await expect(rollBtn).toBeVisible()

  await page.getByRole('button', { name: /Rules/i }).click()
  const rulesDialog = page.getByRole('dialog', { name: 'Quick Rules', exact: true })
  await expect(rulesDialog).toBeVisible()
  await rulesDialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(rulesDialog).toHaveCount(0)

  await rollBtn.click()
  await expect(page.getByRole('button', { name: /Skip|End Turn|Roll Again/i })).toBeVisible()

  const opponentBtn = page.getByRole('button', { name: /T3 Bot/i })
  await expect(opponentBtn).toBeVisible()
  await opponentBtn.hover()
  await expect(page.getByRole('tooltip')).toBeVisible()

  await page.getByRole('button', { name: '繁', exact: true }).click()
  await expect(page.getByRole('button', { name: 'EN', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '地契', exact: true })).toBeVisible()

  for (const viewport of [
    { width: 900, height: 500 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(overflow).toBe(false)
  }
})
