import { expect, test } from '@playwright/test'

test('app boots without page errors', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')

  await expect(page.locator('#root')).not.toBeEmpty()
  expect(errors).toEqual([])
})

test('dev mode targets the emulators and starts signed out', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByTestId('firebase-status')).toHaveText('emulator · signed-out')
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})
