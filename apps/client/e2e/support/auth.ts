import type { Page } from '@playwright/test'
import { UPDATE_LOG } from '#client/plugins/auto-update/update-log.catalog.ts'

const TEAMMATES = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace', 'heidi'] as const

const OUTSIDER = 'mallory'

const AUTH_WIDGET_ASSETS = /^https:\/\/(unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//

const emailOf = (name: string): string => `${name.toLowerCase()}@example.com`

const displayNameOf = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

const signInAs = async (
  page: Page,
  name: string,
  options: { readUpdates?: boolean; email?: string } = {},
): Promise<void> => {
  const email = options.email ?? emailOf(name)
  await page.context().route(AUTH_WIDGET_ASSETS, (route) => route.abort())
  if (page.url() === 'about:blank') {
    await page.goto('/')
  }
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Sign in with Google' }).click()
  const popup = await popupOpened
  const popupClosed = popup.waitForEvent('close')
  await popup.waitForLoadState('load')
  const savedAccount = popup.locator('.js-reuse-account', { hasText: email })
  if ((await savedAccount.count()) > 0) {
    await savedAccount.first().click()
  } else {
    await popup.getByRole('button', { name: 'Add new account' }).click()
    await popup.locator('#email-input').fill(email)
    await popup.locator('#display-name-input').fill(displayNameOf(name))
    await popup.locator('#sign-in').click()
  }
  await popupClosed
  if (name !== OUTSIDER && options.readUpdates !== false) {
    await page.getByRole('main', { name: 'Office', exact: true }).waitFor()
    const log = page.getByRole('dialog', { name: 'Update log', exact: true })
    await Promise.race([
      log.waitFor({ state: 'visible' }),
      page.waitForFunction(
        (releaseId) =>
          Object.keys(localStorage).some(
            (key) =>
              key.startsWith('gather:update-log:') &&
              JSON.parse(localStorage.getItem(key)!).releaseId === releaseId,
          ),
        UPDATE_LOG[0].id,
      ),
    ])
    if (await log.isVisible()) await log.getByRole('button', { name: 'Got it' }).click()
    await log.waitFor({ state: 'hidden' })
  }
}

export { OUTSIDER, TEAMMATES, displayNameOf, emailOf, signInAs }
