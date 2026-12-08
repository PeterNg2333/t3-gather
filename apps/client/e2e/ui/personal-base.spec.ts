import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openBase = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'My Base', exact: true }).click()
  const base = page.getByRole('region', { name: 'Personal base', exact: true })
  await expect(base.getByRole('group', { name: 'Room placement grid' })).toBeVisible()
  return base
}

test('personal base allowance, purchases, placement, background and asset deletion persist', async ({
  page,
}) => {
  await signInAs(page, 'heidi')
  let base = await openBase(page)
  await base.getByRole('button', { name: '🛒 Shop', exact: true }).click()
  const shop = base.getByRole('dialog', { name: 'Furniture shop' })
  await shop.getByRole('button', { name: 'Claim daily decorating coins', exact: true }).click()
  await expect(base.getByLabel('Decorating balance', { exact: true })).toHaveText('🪙 600')
  await expect(
    shop.getByRole('button', { name: 'Claim daily decorating coins', exact: true }),
  ).toBeDisabled()
  await expect(shop.getByRole('status')).toContainText('Next claim:')
  await shop.getByRole('button', { name: /Chair/ }).click()
  await expect(base.getByRole('button', { name: 'Chair 0', exact: true })).toBeVisible()
  await shop.getByRole('button', { name: 'Close base panel' }).click()
  await base.getByRole('button', { name: 'Chair 0', exact: true }).click()
  await base.getByRole('button', { name: 'Place at column 9, row 5', exact: true }).click()
  await expect(base.getByRole('button', { name: 'Chair 0', exact: true })).toHaveAttribute(
    'style',
    /70\.833/,
  )
  await base.getByRole('button', { name: /Rotate/ }).click()
  await expect(base.getByRole('button', { name: 'Chair 0', exact: true })).toHaveAttribute(
    'style',
    /rotate\(90deg\)/,
  )
  await base.getByRole('button', { name: '🧰 Workshop', exact: true }).click()
  const workshop = base.getByRole('dialog', { name: 'Base workshop' })
  await workshop.getByLabel('Room background').selectOption('sunset')
  await expect(base).toHaveAttribute('data-background', 'sunset')
  await workshop.getByLabel('Upload furniture', { exact: true }).setInputFiles({
    name: 'mint-chair.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect x="12" y="10" width="40" height="44" rx="6" fill="#66ba9a"/></svg>',
    ),
  })
  await expect(
    base.getByRole('button', { name: 'Custom furniture 1', exact: true }).locator('img'),
  ).toBeVisible()
  await workshop.getByRole('button', { name: 'Close base panel' }).click()
  await page.reload()
  base = await openBase(page)
  await expect(base).toHaveAttribute('data-background', 'sunset')
  await expect(base.getByRole('button', { name: 'Chair 0', exact: true })).toHaveAttribute(
    'style',
    /rotate\(90deg\)/,
  )
  await expect(
    base.getByRole('button', { name: 'Custom furniture 1', exact: true }).locator('img'),
  ).toBeVisible()
  await expect(base.getByLabel('Decorating balance', { exact: true })).toHaveText('🪙 540')
  await base.getByRole('button', { name: '🛒 Shop', exact: true }).click()
  await expect(
    shop.getByRole('button', { name: 'Claim daily decorating coins', exact: true }),
  ).toBeDisabled()
  await expect(shop.getByRole('status')).toContainText('Next claim:')
  await shop.getByRole('button', { name: 'Close base panel' }).click()
  await base.getByRole('button', { name: '🧰 Workshop', exact: true }).click()
  await base.getByRole('button', { name: 'Delete mint-chair', exact: true }).click()
  await expect(base.getByText('0/8 slots', { exact: false })).toBeVisible()
  await expect(
    base.getByRole('button', { name: 'Custom furniture 1', exact: true }).locator('img'),
  ).toHaveCount(0)
  await base.getByRole('button', { name: 'Close base panel' }).click()
  await page.setViewportSize({ width: 640, height: 480 })
  await expect(base.getByRole('group', { name: 'Room placement grid' })).toBeInViewport()
  await base.getByRole('button', { name: 'Leave base', exact: true }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Preview mode', exact: true }).click()
  base = await openBase(page)
  await base.getByRole('button', { name: '🛒 Shop', exact: true }).click()
  const panelBounds = (await shop.boundingBox())!
  const contentBottom = await page
    .locator('#root')
    .evaluate((element) => element.getBoundingClientRect().bottom)
  expect(panelBounds.y).toBeGreaterThanOrEqual(0)
  expect(panelBounds.y + panelBounds.height).toBeLessThanOrEqual(contentBottom)
  await expect(shop.getByRole('button', { name: 'Claim daily decorating coins' })).toBeDisabled()
  await shop.getByRole('button', { name: 'Close base panel' }).click()
  await page.screenshot({ path: '../../output/playwright/personal-base.png' })
})
