import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('an unlinked user typing /ai sees the Link to T3 card, keeps the text, and sends nothing to chat', async ({
  page,
}) => {
  await page.route('http://127.0.0.1:17879/**', (route) => route.abort())
  await signInAs(page, 'alice')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('complementary', { name: 'Command status' })
  const marker = `fireworks ${Date.now()}`
  await message.fill('/')
  await expect(page.getByRole('complementary', { name: 'Command hints' })).toContainText('/skill')
  await message.fill(`/ai ${marker}`)
  await page.keyboard.press('Enter')
  await expect(card).toContainText('Creating effects needs Link to T3')
  await expect(card).toContainText('Teammates can still see effects without a link')
  await expect(message).toHaveValue(`/ai ${marker}`)
  await card.getByRole('button', { name: 'How to link' }).click()
  await expect(card).toContainText('corepack pnpm t3-link')
  await card.getByRole('button', { name: 'Dismiss' }).click()
  await expect(card).toHaveCount(0)
  await expect(message).toHaveValue(`/ai ${marker}`)
  await expect(page.getByLabel('Recent messages')).not.toContainText(marker)
})

test('the link card stays usable in a compact viewport and Link now opens the Link to T3 panel', async ({
  page,
}) => {
  await page.route('http://127.0.0.1:17879/**', (route) => route.abort())
  await page.setViewportSize({ width: 390, height: 320 })
  await signInAs(page, 'alice')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await message.fill('/skill golden card storm')
  await page.keyboard.press('Enter')
  const card = page.getByRole('complementary', { name: 'Command status' })
  const linkNow = card.getByRole('button', { name: 'Link now' })
  await expect(linkNow).toBeVisible()
  const box = (await card.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await linkNow.click()
  await expect(page.getByRole('region', { name: 'Link to T3' })).toBeVisible()
})

test('empty and over-long commands show guidance instead of posting', async ({ page }) => {
  await signInAs(page, 'alice')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('complementary', { name: 'Command status' })
  await message.fill('/ai')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('Add a short description')
  await message.fill(`/ai ${'a'.repeat(281)}`)
  await page.keyboard.press('Enter')
  await expect(card).toContainText('280 characters')
})
