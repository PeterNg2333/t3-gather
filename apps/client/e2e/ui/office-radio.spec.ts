import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openOfficeRadio = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Office Radio', exact: true }).click()
  return page.locator('section.radio-remote-shell')
}

test('office radio broadcasts shouts, rejects invalid song links, hosts TV mode, and fits compact viewports', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInAs(page, 'alice')

  const remote = await openOfficeRadio(page)
  await expect(remote).toBeVisible()

  await remote.getByLabel('Shoutout message').fill('Coffee is ready at the pantry!')
  await remote.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(remote.getByText('Coffee is ready at the pantry!')).toBeVisible()

  await remote.getByRole('tab', { name: /Pick a Song/ }).click()
  await remote.getByLabel('YouTube or YouTube Music link').fill('https://example.com/not-youtube')
  await remote.getByRole('button', { name: 'Queue', exact: true }).click()
  await expect(remote.getByRole('alert')).toContainText('valid YouTube video ID')

  await remote.getByRole('button', { name: /Host as TV/ }).click()
  const tv = page.locator('section.radio-tv')
  await expect(tv).toBeVisible()
  await expect(tv.getByText('Coffee is ready at the pantry!')).toBeVisible()

  await page.setViewportSize({ width: 640, height: 480 })
  const overflowX = await tv.evaluate((element) => element.scrollWidth - element.clientWidth)
  expect(overflowX).toBeLessThanOrEqual(0)
})
