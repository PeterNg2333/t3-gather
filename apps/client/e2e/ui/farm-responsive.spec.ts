import { openFarm } from '#e2e/support/farm.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { farmFixture, objects, record } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { captureVerificationViews } from '#e2e/support/verification.ts'

interface FireValue {
  integerValue?: string
  stringValue?: string
  mapValue?: { fields: Record<string, FireValue> }
  arrayValue?: { values: FireValue[] }
}

test('farm controls, flowers and dialogs fit phone, landscape and desktop sizes', async ({
  page,
  request,
}) => {
  await signInAs(page, 'grace')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Grace')
  try {
    await fixture.update((state) => {
      state.coins = 500
      record(state.seeds).daisy = 2
      Object.assign(objects(state.plots)[0], { cropId: null, plantedAt: 0, withered: false })
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toBeVisible()
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 360, height: 800 },
      { width: 844, height: 390 },
      { width: 1366, height: 768 },
      { width: 1280, height: 720 },
      { width: 900, height: 500 },
    ]) {
      await page.setViewportSize(viewport)
      await page.screenshot({
        path: `../../output/playwright/farm-responsive-${viewport.width}.png`,
      })
      for (const name of ['Market', 'Barn', 'Menu']) {
        const button = farm.getByRole('button', { name, exact: true }).first()
        await expect(button).toBeVisible()
        await button.click({ trial: true })
        const bounds = await button.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(0)
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width)
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height)
      }
      await farm.getByRole('button', { name: 'Market', exact: true }).first().click()
      const market = farm.getByRole('dialog', { name: 'Market', exact: true })
      await market.getByRole('button', { name: 'Daisy', exact: true }).click()
      await expect(market.getByRole('alertdialog')).toHaveAccessibleName('Confirm purchase')
      const buy = market.getByRole('alertdialog').getByRole('button', { name: 'Buy', exact: true })
      await expect(buy).toBeEnabled()
      await buy.click({ trial: true })
      const bounds = await market.boundingBox()
      expect(bounds!.x).toBeGreaterThanOrEqual(8)
      expect(bounds!.y).toBeGreaterThanOrEqual(8)
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width - 8)
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(viewport.height - 8)
      await expect
        .poll(() => market.evaluate((element) => element.scrollWidth <= element.clientWidth))
        .toBe(true)
      await page.screenshot({ path: `../../output/playwright/farm-flower-${viewport.width}.png` })
      await market.getByRole('button', { name: 'Close', exact: true }).click()
    }
    const plot = farm.locator('.farm-plot-hit[data-plot="0"]')
    const status = farm.locator('#farm-plot-status-0')
    await plot.click()
    await farm.getByRole('button', { name: 'Daisy', exact: true }).click()
    await expect(status).toHaveAttribute('data-stage', 'seed')
    const host = process.env.FIRESTORE_EMULATOR_HOST
    const project = process.env.GCLOUD_PROJECT
    if (!host?.startsWith('127.0.0.1:') || !project?.startsWith('demo-')) {
      throw new Error('Crop fixtures require a local demo Firestore emulator.')
    }
    const url = `http://${host}/v1/projects/${project}/databases/(default)/documents/gameRooms/qq-farm__team-farm`
    const response = await request.get(url, { headers: { Authorization: 'Bearer owner' } })
    expect(response.ok()).toBe(true)
    const document = (await response.json()) as { fields: Record<string, FireValue> }
    const players = document.fields.state.mapValue!.fields.players.mapValue!.fields
    const uid = Object.keys(players).find(
      (key) => players[key].mapValue!.fields.displayName.stringValue === 'Grace',
    )!
    expect(uid).toBeTruthy()
    const plots = players[uid].mapValue!.fields.plots
    expect(plots.arrayValue!.values[0].mapValue!.fields.cropId.stringValue).toBe('daisy')
    plots.arrayValue!.values[0].mapValue!.fields.plantedAt = {
      integerValue: String(Date.now() - 31 * 60_000),
    }
    const write = await request.patch(
      `${url}?updateMask.fieldPaths=${encodeURIComponent(`state.players.\`${uid}\`.plots`)}`,
      {
        headers: { Authorization: 'Bearer owner' },
        data: {
          fields: {
            state: {
              mapValue: {
                fields: {
                  players: { mapValue: { fields: { [uid]: { mapValue: { fields: { plots } } } } } },
                },
              },
            },
          },
        },
      },
    )
    expect(write.ok(), await write.text()).toBe(true)
    await expect(status).toHaveAttribute('data-stage', 'mature')
    await page.setViewportSize({ width: 360, height: 800 })
    await page.screenshot({ path: '../../output/playwright/farm-flower-harvest.png' })
    await plot.click()
    await expect(status).toHaveAttribute('data-stage', 'withered')
    await page.reload()
    await openFarm(page)
    await expect(status).toHaveAttribute('data-stage', 'withered')
    await captureVerificationViews(page, 'farm-responsive')
  } finally {
    await page.close()
    await fixture.restore()
  }
})
