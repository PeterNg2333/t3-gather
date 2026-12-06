import { expect, test } from '@playwright/test'

test('app boots without page errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')

  await expect(page.locator('#root')).not.toBeEmpty()
  expect(errors).toEqual([])
})
