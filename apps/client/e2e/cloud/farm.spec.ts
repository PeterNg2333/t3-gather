import { expect, test } from '@playwright/test'
import { clearCloudTestCrop, openCloudFarm } from './farm.helper.ts'
import { readSavedSession, savedSessions } from './sessions.ts'

for (const name of savedSessions()) {
  test(`saved Google account ${name} plants, syncs and reloads a cloud farm`, async ({
    browser,
    baseURL,
  }) => {
    const storageState = readSavedSession(name, baseURL!)
    const contexts = await Promise.all([
      browser.newContext({ storageState, viewport: { width: 640, height: 480 } }),
      browser.newContext({ storageState, viewport: { width: 640, height: 480 } }),
    ])
    await Promise.all(
      contexts.map((context) =>
        context.addInitScript(() => {
          localStorage.setItem('qq-farm.language', 'en')
        }),
      ),
    )
    const [page, observer] = await Promise.all(contexts.map((context) => context.newPage()))
    const errors: string[] = []
    for (const browserPage of [page, observer])
      browserPage.on('pageerror', (error) => errors.push(error.message))
    let plot: number | null = null
    try {
      await openCloudFarm(page, baseURL!)
      await openCloudFarm(observer, baseURL!)
      const game = page.getByRole('region', { name: 'Farm', exact: true })
      await game.getByRole('button', { name: 'Market', exact: true }).first().click()
      const market = game.getByRole('dialog', { name: 'Market', exact: true })
      await expect(market.getByRole('button', { name: 'White Radish', exact: true })).toBeVisible()
      await market.getByRole('button', { name: 'Close', exact: true }).click()
      const empty = game.getByRole('button', { name: /^Plot \d+: Empty$/ }).first()
      await expect(empty, 'Live farm acceptance needs one unlocked empty plot.').toBeVisible()
      plot = Number((await empty.getAttribute('aria-label'))!.match(/^Plot (\d+):/)![1])
      console.info(`Cloud farm acceptance selected empty plot ${plot}.`)
      await empty.click()
      await game.getByRole('button', { name: 'White Radish', exact: true }).click()
      const cropName = new RegExp(`^Plot ${plot}: White Radish`)
      const planted = game.getByRole('button', { name: cropName })
      const purchase = game.getByRole('alertdialog', { name: 'Confirm purchase', exact: true })
      await expect(planted.or(purchase)).toBeVisible()
      if (await purchase.isVisible())
        await purchase.getByRole('button', { name: 'Buy', exact: true }).click()
      await expect(planted).toBeVisible()
      await expect(observer.getByRole('button', { name: cropName })).toBeVisible()
      await page.mouse.move(10, 100)
      await expect(game.locator(`#farm-plot-status-${plot - 1}`)).toBeHidden()
      await game.getByRole('button', { name: cropName }).hover()
      await observer.getByRole('button', { name: cropName }).hover()
      const status = game.getByRole('group', { name: `Plot ${plot} status`, exact: true })
      await expect(status).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(status.locator('.farm-plot-status-stage')).toHaveText('Planted')
      await expect(status.getByRole('progressbar', { name: 'Crop growth' })).toBeVisible()
      const countdown = status.locator('.farm-plot-status-time')
      await expect(countdown).toHaveText(/^\d+:\d{2}:\d{2}$/)
      const previousTime = (await countdown.textContent())!
      await expect(countdown).not.toHaveText(previousTime)
      await expect(
        observer
          .getByRole('group', { name: `Plot ${plot} status`, exact: true })
          .locator('.farm-plot-status-time'),
      ).toHaveText(/^\d+:\d{2}:\d{2}$/)
      await openCloudFarm(page, baseURL!)
      await expect(game.getByRole('button', { name: cropName })).toBeVisible()
      await game.getByRole('button', { name: cropName }).hover()
      await expect(status.locator('.farm-plot-status-time')).toHaveText(/^\d+:\d{2}:\d{2}$/)
      await expect(game.locator('.farm-plot-status')).toHaveCount(
        await game
          .getByRole('group', { name: 'Choose a plot', exact: true })
          .getByRole('button')
          .count(),
      )
      await page.screenshot({
        path: `../../output/playwright/cloud-farm-${name.replace('.json', '')}.png`,
      })
      expect(errors).toEqual([])
    } finally {
      await clearCloudTestCrop(page, observer, baseURL!, plot).finally(() =>
        Promise.all(contexts.map((context) => context.close())),
      )
    }
  })
}
