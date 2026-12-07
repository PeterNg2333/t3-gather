import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('real local T3 activity reaches a teammate and earns farm vouchers', async ({
  browser,
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const response = await request.get('http://127.0.0.1:17879/activity', {
    headers: { Origin: baseURL! },
  })
  expect(response.ok(), 'Start and approve the local helper before this opt-in test.').toBe(true)
  expect((await response.json()).active, 'A real T3 provider run must be active.').toBe(true)

  const teammate = await browser.newContext()
  try {
    const bob = await teammate.newPage()
    await signInAs(page, 'alice')
    await signInAs(bob, 'bob')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Link to T3', exact: true }).click()
    const popupOpened = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Connect', exact: true }).click()
    const popup = await popupOpened
    await expect(popup.getByText('Link to T3 is connected. Return to Gather.')).toBeVisible()
    await popup.close()
    await expect(page.getByLabel('T3 link status')).toHaveText('Active provider run in T3')
    await page.getByRole('button', { name: 'Close Link to T3', exact: true }).click()

    await bob.getByRole('button', { name: 'Settings', exact: true }).click()
    await bob.getByRole('button', { name: 'People', exact: true }).click()
    const aliceCard = bob.getByRole('article', { name: 'Alice', exact: true })
    await expect(aliceCard.getByText('Active in T3', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Games', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
    const vouchers = page.getByRole('button', { name: /^T3 Vouchers:/ })
    await expect(vouchers).toHaveText(/\d+/)
    const before = Number(await vouchers.textContent())
    await expect
      .poll(async () => Number(await vouchers.textContent()), { timeout: 155_000 })
      .toBeGreaterThan(before)
    await page.getByRole('button', { name: 'Exit game', exact: true }).click()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Link to T3', exact: true }).click()
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(page.getByLabel('T3 link status')).toHaveText('Disconnected')
    await expect(aliceCard.getByText('Active in T3', { exact: true })).toHaveCount(0)
  } finally {
    await teammate.close()
  }
})
