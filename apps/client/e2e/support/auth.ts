import type { Page } from '@playwright/test'
import { UPDATE_LOG } from '#client/plugins/auto-update/update-log.catalog.ts'

const TEAMMATES = ['alice', 'bob', 'carol', 'dave', 'erin', 'frank', 'grace', 'heidi'] as const

const OUTSIDER = 'mallory'

const AUTH_WIDGET_ASSETS = /^https:\/\/(unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//
const YOUTUBE_EMBED_ORIGIN = /^https:\/\/www\.youtube-nocookie\.com\//

const emailOf = (name: string): string => `${name.toLowerCase()}@example.com`

const displayNameOf = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1)

const signInAs = async (
  page: Page,
  name: string,
  options: { readUpdates?: boolean; completeSetup?: boolean; email?: string } = {},
): Promise<void> => {
  const email = options.email ?? emailOf(name)
  await page.context().route(AUTH_WIDGET_ASSETS, (route) => route.abort())
  await page.context().route(YOUTUBE_EMBED_ORIGIN, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><html><body></body></html>',
    }),
  )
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
  if (name !== OUTSIDER) {
    const office = page.getByRole('main', { name: 'Office', exact: true })
    const setup = page.getByRole('form', { name: 'Initial profile setup', exact: true })
    if (options.completeSetup === false) {
      await setup.waitFor()
      return
    }
    await Promise.race([office.waitFor(), setup.waitFor()])
    if (await setup.isVisible()) {
      await setup.getByRole('button', { name: 'Enter office', exact: true }).click()
    }
    await office.waitFor()
    if (options.readUpdates !== false) {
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
}

export { OUTSIDER, TEAMMATES, displayNameOf, emailOf, signInAs }
