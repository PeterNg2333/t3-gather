import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { farmFixture, populateFarm } from '#e2e/ui/farm-fixture.helper.ts'
import { captureFarmScenes } from '#e2e/ui/farm-visual.helper.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test.describe.configure({ mode: 'parallel' })

for (const language of ['en', 'tc'] as const) {
  for (const viewport of ['desktop', 'preview'] as const) {
    test(`${language} populated farm scenes fit ${viewport} with readable recipes and orders`, async ({
      page,
      request,
    }) => {
      test.setTimeout(120_000)
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize(
        viewport === 'desktop' ? { width: 1280, height: 720 } : { width: 900, height: 500 },
      )
      await page.addInitScript(
        (locale) => localStorage.setItem('qq-farm.language', locale),
        language,
      )
      if (viewport === 'preview') await page.goto('/?display=preview')
      await signInAs(page, 'heidi')
      await openFarm(page)
      const fixture = await farmFixture(request, 'Heidi')
      try {
        await fixture.update(populateFarm)
        await expect(page.locator('.farm-ui')).toHaveAttribute(
          'lang',
          language === 'en' ? 'en' : 'zh-Hant',
        )
        await expect(
          page.getByLabel(language === 'en' ? 'Coins: 1000000' : '金幣: 1000000', { exact: true }),
        ).toBeVisible()
        await captureFarmScenes(page, language, viewport)
        await page.getByRole('button', { name: 'Exit game', exact: true }).click()
        await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
      } finally {
        await page.close()
        await fixture.restore()
      }
    })
  }
}
