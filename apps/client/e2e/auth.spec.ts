import { randomUUID } from 'node:crypto'
import { OUTSIDER, emailOf, signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('dev mode starts signed out against the emulators', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'T3 Gather' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Emulator mode', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeEnabled()
})

test('an allowlisted teammate reaches the workbench and finds their profile in Settings', async ({
  page,
}) => {
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const profile = page.getByRole('region', { name: 'Your profile' })
  await expect(profile).toContainText('Alice')
  await expect(profile).toContainText('Online')
  await expect(page.getByRole('main', { name: 'Office' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Settings' })).toBeVisible()
})

test('an account outside the allowlist lands on the restricted screen', async ({ page }) => {
  await signInAs(page, OUTSIDER)

  await expect(page.getByRole('heading', { name: 'This office is invite-only' })).toBeVisible()
  await expect(page.getByText(emailOf(OUTSIDER))).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Settings' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})

test('signing out from the dock returns to the sign-in screen', async ({ page }) => {
  await signInAs(page, 'dave')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Your profile' })).toContainText('Dave')

  await page.getByRole('button', { name: 'Sign out' }).click()

  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})

test('first-time sign-in shows the setup studio, saves custom character, and skips on reload', async ({
  page,
}) => {
  const account = `newbie-${randomUUID().slice(0, 8)}`
  await signInAs(page, account, {
    email: `${account}@team.example.com`,
    completeSetup: false,
  })
  const setup = page.getByRole('form', { name: 'Initial profile setup', exact: true })
  await expect(page.getByRole('heading', { name: 'Welcome to T3 Gather' })).toBeVisible()
  await expect(setup.getByRole('tab', { name: 'Hair', exact: true })).toBeVisible()
  await setup.getByRole('radio', { name: 'Long Straight', exact: true }).click()
  await setup.getByRole('radio', { name: 'Sakura', exact: true }).click()
  await setup.getByRole('tab', { name: 'Outfit', exact: true }).click()
  await setup.getByRole('radio', { name: 'Dress', exact: true }).click()
  await setup.getByLabel('Display name', { exact: true }).fill('Mina')
  await setup.getByLabel('Personal status (optional)', { exact: true }).fill('First day!')
  await setup.getByRole('button', { name: 'Enter office', exact: true }).click()
  await expect(page.getByRole('main', { name: 'Office', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('main', { name: 'Office', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Welcome to T3 Gather' })).toHaveCount(0)
})
