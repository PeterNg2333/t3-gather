import type { APIRequestContext } from '@playwright/test'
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
  request: APIRequestContext,
  mutate: (fields: Record<string, FireValue>) => void,
) => {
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

test('farm pasture, workshop, pond and decorations persist through the real game UI', async ({
  page,
  request,
}) => {
  await signInAs(page, 'heidi')
  await openFarm(page)
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  await seedHeidi(request, (fields) => {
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
    })
  })
  await expect(farm.getByLabel('Coins: 30000', { exact: true })).toBeVisible()
  await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
  let panel = farm.getByRole('dialog', { name: 'Pasture', exact: true })
  await panel.getByRole('button', { name: 'Adopt · 600', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Feed · 20', exact: true })).toBeVisible()
  await panel.getByRole('button', { name: 'Adopt · 250', exact: true }).click()
  await panel.getByRole('button', { name: 'Feed · 20', exact: true }).click()
  await expect(panel).toContainText('Next milk:')
  await panel.getByRole('button', { name: 'Close', exact: true }).click()
  await seedHeidi(request, (fields) => {
    fields.production.mapValue!.fields.milkReadyAt = encoded(Date.now() - 1000)
  })
  await farm.getByRole('button', { name: 'Collect milk', exact: true }).click()
  await expect(farm.locator('.farm-toast[role="status"]')).toContainText('fresh milk')
  await farm.getByRole('button', { name: 'Pet cat', exact: true }).click()
  await expect(farm.locator('.farm-toast[role="status"]')).toContainText('Purr')
  await seedHeidi(request, (fields) => {
    fields.production.mapValue!.fields.milk = encoded(2)
  })
  await farm.getByRole('button', { name: 'Workshop', exact: true }).first().click()
  panel = farm.getByRole('dialog', { name: 'Workshop', exact: true })
  await panel
    .getByRole('button', { name: 'Build workshop · Lv.2 · 500 coins', exact: true })
    .click()
  const cream = panel.locator('.farm-row').filter({ hasText: 'Fresh cream' }).last()
  await cream.getByRole('button', { name: 'Make', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Collect', exact: true })).toBeDisabled()
  await seedHeidi(request, (fields) => {
    fields.production.mapValue!.fields.job.mapValue!.fields.readyAt = encoded(Date.now() - 1000)
  })
  await panel.getByRole('button', { name: 'Collect', exact: true }).click()
  await expect(cream).toContainText('Fresh cream · 1')
  await cream.getByRole('button', { name: 'Sell', exact: true }).click()
  await expect(cream).toContainText('Fresh cream · 0')
  await panel.getByRole('button', { name: 'Close', exact: true }).click()
  await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
  panel = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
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
  for (const viewport of [
    { name: 'full', width: 1440, height: 900 },
    { name: 'compact', width: 640, height: 480 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await expect(farm.getByRole('button', { name: 'Pet cat', exact: true })).toBeVisible()
    await page.screenshot({ path: `../../output/playwright/farm-production-${viewport.name}.png` })
  }
})
