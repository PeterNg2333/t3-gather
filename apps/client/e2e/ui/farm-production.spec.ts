import type { APIRequestContext, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

interface FireValue {
  integerValue?: string
  stringValue?: string
  booleanValue?: boolean
  nullValue?: null
  mapValue?: { fields: Record<string, FireValue> }
  arrayValue?: { values: FireValue[] }
}
const encoded = (value: unknown): FireValue => {
  if (value === null) return { nullValue: null }
  if (typeof value === 'number') return { integerValue: String(value) }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encoded) } }
  return {
    mapValue: {
      fields: Object.fromEntries(
        Object.entries(value as object).map(([key, item]) => [key, encoded(item)]),
      ),
    },
  }
}
const seedHeidi = async (
  page: Page,
  request: APIRequestContext,
  mutate: (fields: Record<string, FireValue>) => void,
) => {
  await expect(page.getByRole('group', { name: 'Farm interface', exact: true })).toHaveAttribute(
    'aria-busy',
    'false',
  )
  const url =
    'http://127.0.0.1:8080/v1/projects/demo-t3-gather/databases/(default)/documents/gameRooms/qq-farm__team-farm'
  const response = await request.get(url, { headers: { Authorization: 'Bearer owner' } })
  expect(response.ok()).toBe(true)
  const document = (await response.json()) as { fields: Record<string, FireValue> }
  const players = document.fields.state.mapValue!.fields.players.mapValue!.fields
  const uid = Object.keys(players).find(
    (key) => players[key].mapValue!.fields.displayName.stringValue === 'Heidi',
  )!
  expect(uid).toBeTruthy()
  mutate(players[uid].mapValue!.fields)
  const write = await request.patch(
    `${url}?updateMask.fieldPaths=${encodeURIComponent(`state.players.\`${uid}\``)}`,
    {
      headers: { Authorization: 'Bearer owner' },
      data: {
        fields: {
          state: {
            mapValue: { fields: { players: { mapValue: { fields: { [uid]: players[uid] } } } } },
          },
        },
      },
    },
  )
  expect(write.ok(), await write.text()).toBe(true)
}

const prepareFarm = async (
  page: Page,
  request: APIRequestContext,
  production: Record<string, unknown> = {},
) => {
  await seedHeidi(page, request, (fields) => {
    fields.level = encoded(8)
    fields.coins = encoded(30000)
    fields.production = encoded({
      cow: false,
      cat: false,
      fedUntil: 0,
      milkReadyAt: 0,
      milk: 0,
      catPettedAt: 0,
      workshop: 0,
      job: null,
      products: { cream: 0, jam: 0, bouquet: 0 },
      fish: { carp: 0, trout: 0, koi: 0 },
      fishBook: 0,
      casts: 0,
      nextFishingAt: 0,
      decorations: [],
      ...production,
    })
  })
  await expect(page.getByLabel('Coins: 30000', { exact: true })).toBeVisible()
}

test('farm pasture, workshop, pond and decorations persist through the real game UI', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  await prepareFarm(page, request)
  await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
  const pasture = farm.getByRole('region', { name: 'Pasture', exact: true })
  await expect(pasture).toBeVisible()
  await expect(farm.getByRole('dialog', { name: 'Pasture', exact: true })).toHaveCount(0)
  await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toHaveCount(0)
  await pasture.getByRole('button', { name: 'Dairy cow', exact: true }).click()
  const cowCare = farm.getByRole('dialog', { name: 'Dairy cow care', exact: true })
  await cowCare.getByRole('button', { name: 'Adopt cow', exact: true }).click()
  await cowCare.getByRole('button', { name: 'Feed cow', exact: true }).click()
  await cowCare.getByRole('button', { name: 'Close', exact: true }).click()
  await pasture.getByRole('button', { name: 'Farm cat', exact: true }).click()
  const catCare = farm.getByRole('dialog', { name: 'Farm cat care', exact: true })
  await catCare.getByRole('button', { name: 'Adopt cat', exact: true }).click()
  await catCare.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(pasture).toContainText('Next milk:')
  await pasture.getByRole('button', { name: 'Back to Farm', exact: false }).click()
  await seedHeidi(page, request, (fields) => {
    fields.production.mapValue!.fields.milkReadyAt = encoded(Date.now() - 1000)
  })
  await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
  await pasture.getByRole('button', { name: 'Dairy cow', exact: true }).click()
  await cowCare.getByRole('button', { name: 'Collect milk', exact: true }).click()
  await expect(pasture.getByRole('button', { name: 'Milk storage', exact: true })).toHaveText(
    '1 milk',
  )
  await expect(farm.locator('.farm-toast[role="status"]')).toContainText('fresh milk')
  await cowCare.getByRole('button', { name: 'Close', exact: true }).click()
  await pasture.getByRole('button', { name: 'Farm cat', exact: true }).click()
  await catCare.getByRole('button', { name: 'Pet cat', exact: true }).click()
  await expect(farm.locator('.farm-toast[role="status"]')).toContainText('Purr')
  await catCare.getByRole('button', { name: 'Close', exact: true }).click()
  await seedHeidi(page, request, (fields) => {
    fields.production.mapValue!.fields.milk = encoded(2)
  })
  await pasture.getByRole('button', { name: 'Workshop', exact: true }).click()
  const workshop = farm.getByRole('region', { name: 'Workshop', exact: true })
  await expect(workshop).toBeVisible()
  await expect(pasture).toHaveCount(0)
  await expect(farm.getByRole('dialog', { name: 'Workshop', exact: true })).toHaveCount(0)
  await workshop.getByRole('button', { name: 'Fresh cream', exact: true }).click()
  const cream = farm.getByRole('dialog', { name: 'Fresh cream', exact: true })
  await cream.getByRole('button', { name: 'Build workshop', exact: true }).click()
  await cream.getByRole('button', { name: 'Make Fresh cream', exact: true }).click()
  await expect(cream.getByRole('button', { name: 'Collect product', exact: true })).toBeDisabled()
  await page.reload()
  await openFarm(page)
  await farm.getByRole('button', { name: 'Workshop', exact: true }).first().click()
  await workshop.getByRole('button', { name: 'Fresh cream', exact: true }).click()
  await expect(
    cream.getByRole('progressbar', { name: 'Production progress', exact: true }),
  ).toBeVisible()
  await expect(cream.getByRole('button', { name: 'Collect product', exact: true })).toBeDisabled()
  await seedHeidi(page, request, (fields) => {
    fields.production.mapValue!.fields.job.mapValue!.fields.readyAt = encoded(Date.now() - 1000)
  })
  await cream.getByRole('button', { name: 'Collect product', exact: true }).click()
  await expect(cream).toContainText('Stock: 1')
  await cream.getByRole('button', { name: 'Sell Fresh cream', exact: true }).click()
  await expect(cream).toContainText('Stock: 0')
  await cream.getByRole('button', { name: 'Close', exact: true }).click()
  await workshop.getByRole('button', { name: 'Back to Farm', exact: false }).click()
  await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
  let panel = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
  await panel.getByRole('button', { name: 'Fish · 18 coins', exact: true }).click()
  await expect(panel.getByRole('button', { name: /^Resting/ })).toBeDisabled()
  await expect(panel).toContainText('✓')
  await panel.getByRole('button', { name: 'Close', exact: true }).click()
  await farm.getByRole('button', { name: 'Farm decorations', exact: true }).click()
  panel = farm.getByRole('dialog', { name: 'Farm decorations', exact: true })
  await panel
    .locator('.farm-item')
    .filter({ hasText: 'Garden windmill' })
    .getByRole('button', { name: 'Add to garden', exact: true })
    .click()
  await expect(panel.getByRole('button', { name: 'Placed', exact: true })).toBeVisible()
  await page.reload()
  await openFarm(page)
  await expect(farm.getByRole('button', { name: 'Pet cat', exact: true })).toBeVisible()
  await farm.getByRole('button', { name: 'Farm decorations', exact: true }).click()
  await expect(farm.getByRole('button', { name: 'Placed', exact: true })).toBeVisible()
  await farm
    .getByRole('dialog', { name: 'Farm decorations', exact: true })
    .getByRole('button', { name: 'Close', exact: true })
    .click()
})

for (const viewport of [
  { name: 'full', width: 1440, height: 900 },
  { name: 'compact', width: 640, height: 480 },
  { name: 'preview', width: 900, height: 500 },
]) {
  test(`farm production controls fit the ${viewport.name} viewport`, async ({ page, request }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.goto(viewport.name === 'preview' ? '/?display=preview' : '/')
    await signInAs(page, 'heidi')
    await openFarm(page)
    await prepareFarm(page, request, {
      cow: true,
      cat: true,
      fedUntil: Date.now() + 3_600_000,
      milkReadyAt: Date.now() + 900_000,
      milk: 1,
      workshop: 1,
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    const pasture = farm.getByRole('region', { name: 'Pasture', exact: true })
    const workshop = farm.getByRole('region', { name: 'Workshop', exact: true })
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    for (const area of [pasture, workshop]) {
      await expect(area).toBeVisible()
      const canvas = await farm.locator('.farm-canvas').boundingBox()
      const bounds = await area.boundingBox()
      expect(bounds).not.toBeNull()
      expect(bounds!.x).toBeCloseTo(canvas!.x, 0)
      expect(bounds!.y).toBeCloseTo(canvas!.y, 0)
      expect(bounds!.width).toBeCloseTo(canvas!.width, 0)
      expect(bounds!.height).toBeCloseTo(canvas!.height, 0)
      await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toHaveCount(0)
      const controls = [
        'Back to Farm',
        'Pasture',
        'Workshop',
        ...(area === pasture
          ? ['Dairy cow', 'Farm cat', 'Milk storage']
          : ['Fresh cream', 'Strawberry jam', 'Golden bouquet']),
      ]
      await expect(area.getByRole('button')).toHaveCount(controls.length)
      for (const name of controls) {
        const button = area.getByRole('button', { name, exact: true })
        const control = (await button.boundingBox())!
        expect(control.x).toBeGreaterThanOrEqual(bounds!.x)
        expect(control.y).toBeGreaterThanOrEqual(bounds!.y)
        expect(control.x + control.width).toBeLessThanOrEqual(bounds!.x + bounds!.width + 1)
        expect(control.y + control.height).toBeLessThanOrEqual(bounds!.y + bounds!.height + 1)
        if (await button.isEnabled()) await button.click({ trial: true })
      }
      await area.getByRole('button', { name: 'Back to Farm', exact: false }).click({ trial: true })
      await area
        .getByRole('button', {
          name: area === pasture ? 'Dairy cow' : 'Fresh cream',
          exact: true,
        })
        .click()
      const context = farm.getByRole('dialog', {
        name: area === pasture ? 'Dairy cow care' : 'Fresh cream',
        exact: true,
      })
      await expect(context).toBeVisible()
      const contextBounds = (await context.boundingBox())!
      expect(contextBounds.x).toBeGreaterThanOrEqual(canvas!.x)
      expect(contextBounds.y).toBeGreaterThanOrEqual(canvas!.y)
      expect(contextBounds.x + contextBounds.width).toBeLessThanOrEqual(
        canvas!.x + canvas!.width + 1,
      )
      expect(contextBounds.y + contextBounds.height).toBeLessThanOrEqual(
        canvas!.y + canvas!.height + 1,
      )
      expect(
        await context.evaluate(
          (element) =>
            Math.round(
              ((parseFloat(getComputedStyle(element).fontSize) *
                element.getBoundingClientRect().width) /
                parseFloat(getComputedStyle(element).width)) *
                10,
            ) / 10,
        ),
      ).toBeGreaterThanOrEqual(14)
      expect(await context.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
      if (viewport.name === 'full') {
        const nextObject = area.getByRole('button', {
          name: area === pasture ? 'Farm cat' : 'Golden bouquet',
          exact: true,
        })
        await nextObject.click()
        await page.keyboard.press('Escape')
        await expect(nextObject).toBeFocused()
      } else {
        await context.getByRole('button', { name: 'Close', exact: true }).click()
      }
      await expect(context).toHaveCount(0)
      await page.screenshot({
        path: `../../output/playwright/farm-production-${viewport.name}-${area === pasture ? 'pasture' : 'workshop'}.png`,
      })
      if (area === pasture)
        await pasture.getByRole('button', { name: 'Workshop', exact: true }).click()
    }
    await workshop.getByRole('button', { name: 'Back to Farm', exact: false }).click()
    await expect(farm.getByRole('group', { name: 'Choose a plot', exact: true })).toBeVisible()
  })
}
