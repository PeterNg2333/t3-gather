import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openTomatoKingdom = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Tomato Kingdom', exact: true }).click()
  const controls = page.getByRole('region', { name: 'Tomato Kingdom controls', exact: true })
  await expect(controls).toBeVisible()
  return controls
}

test('two teammates share a Tomato Kingdom pomodoro sprint, seats, ambient audio, reload sync, and compact layout', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000)
  const other = await browser.newContext({ baseURL })
  try {
    const teammate = await other.newPage()
    await signInAs(page, 'alice')
    await signInAs(teammate, 'bob')

    const aliceControls = await openTomatoKingdom(page)
    await expect(aliceControls.getByText('Ready', { exact: true })).toBeVisible()
    await expect(
      aliceControls.getByRole('button', { name: 'Stop timer', exact: true }),
    ).toBeDisabled()
    await expect(
      aliceControls.getByLabel('Seated sprinters: 1 of 6', { exact: true }),
    ).toBeVisible()
    await expect(aliceControls.getByRole('button', { name: 'Stand up', exact: true })).toBeVisible()

    await aliceControls.getByRole('button', { name: 'Start 25m focus', exact: true }).click()
    await expect(aliceControls.getByText('Focus', { exact: true })).toBeVisible()
    await expect(
      aliceControls.getByRole('button', { name: 'Stop timer', exact: true }),
    ).toBeEnabled()

    const bobControls = await openTomatoKingdom(teammate)
    await expect(bobControls.getByText('Focus', { exact: true })).toBeVisible()
    await expect(bobControls.getByRole('button', { name: 'Stop timer', exact: true })).toBeEnabled()
    await expect(
      aliceControls.getByLabel('Seated sprinters: 2 of 6', { exact: true }),
    ).toBeVisible()
    await expect(bobControls.getByLabel('Seated sprinters: 2 of 6', { exact: true })).toBeVisible()

    const ambientGroup = bobControls.getByRole('group', { name: 'Ambient sound', exact: true })
    await ambientGroup.getByRole('button', { name: 'Forest', exact: true }).click()
    await expect(ambientGroup.getByRole('button', { name: 'Forest', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await ambientGroup.getByRole('button', { name: 'Off', exact: true }).click()
    await expect(ambientGroup.getByRole('button', { name: 'Off', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    await bobControls.getByRole('button', { name: 'Stand up', exact: true }).click()
    await expect(bobControls.getByRole('button', { name: 'Stand up', exact: true })).toHaveCount(0)
    await expect(
      aliceControls.getByLabel('Seated sprinters: 1 of 6', { exact: true }),
    ).toBeVisible()
    await teammate.getByRole('button', { name: 'Exit game', exact: true }).click()

    await page.reload()
    const reloadedControls = await openTomatoKingdom(page)
    await expect(reloadedControls.getByText('Focus', { exact: true })).toBeVisible()
    await expect(
      reloadedControls.getByRole('button', { name: 'Stop timer', exact: true }),
    ).toBeEnabled()

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 640, height: 480 },
      { width: 390, height: 320 },
    ]) {
      await page.setViewportSize(viewport)
      expect(await reloadedControls.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
        await reloadedControls.evaluate((el) => el.clientWidth),
      )
      await expect(
        reloadedControls.getByRole('button', { name: 'Start 25m focus', exact: true }),
      ).toBeInViewport()
    }
    await page.setViewportSize({ width: 1440, height: 900 })

    await reloadedControls.getByRole('button', { name: 'Stop timer', exact: true }).click()
    await expect(reloadedControls.getByText('Ready', { exact: true })).toBeVisible()
    await expect(
      reloadedControls.getByRole('button', { name: 'Stop timer', exact: true }),
    ).toBeDisabled()
    await page.getByRole('button', { name: 'Exit game', exact: true }).click()
  } finally {
    await other.close()
  }
})
