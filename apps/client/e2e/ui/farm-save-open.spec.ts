import { clickRoamingAnimal, openFarm } from '#e2e/support/farm.ts'
import { signInAs } from '#e2e/support/auth.ts'
import { farmFixture, objects, populateFarm, record } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const FED_BEFORE_THE_SHORTER_CYCLE_MS = 5 * 3_600_000

test('a save fed for longer than the shortened cycle opens and keeps producing', async ({
  page,
  request,
}) => {
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  try {
    await fixture.update((state) => {
      populateFarm(state)
      const stock = record(state.production)
      stock.animals = objects(stock.animals).map((animal) => ({
        ...animal,
        timingVersion: 2,
        fedMs: animal.species === 'chicken' ? FED_BEFORE_THE_SHORTER_CYCLE_MS : 0,
      }))
    })
    await page.reload()
    await openFarm(page)
    await expect(farm.getByText('Opening your farm…', { exact: true })).toHaveCount(0)
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await expect(farm.locator('.farm-world-animal[data-species]')).toHaveCount(12)
    await clickRoamingAnimal(farm.locator('.farm-world-animal[data-species="chicken"]'))
    await farm
      .getByRole('dialog', { name: 'Hen', exact: true })
      .getByRole('button', { name: 'Collect produce', exact: true })
      .click()
    await expect
      .poll(async () => record(record((await fixture.read()).production).byproducts).egg)
      .toBeGreaterThan(100)
    const hen = objects(record((await fixture.read()).production).animals).find(
      ({ species }) => species === 'chicken',
    )!
    expect(Number(hen.fedMs)).toBeLessThan(2 * 3_600_000)
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('a save that cannot be read shows its error instead of loading forever', async ({
  page,
  request,
}) => {
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  try {
    await fixture.update((state) => {
      populateFarm(state)
      record(state.production).animals = 'unreadable'
    })
    await page.reload()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Games', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
    await expect(farm.getByRole('alert')).toContainText('does not match its schema')
    await expect(farm.getByText('Opening your farm…', { exact: true })).toHaveCount(0)
    await expect(farm.getByRole('group', { name: 'Farm interface', exact: true })).toHaveAttribute(
      'aria-busy',
      'false',
    )
    expect(record((await fixture.read()).production).animals).toBe('unreadable')
  } finally {
    await page.close()
    await fixture.restore()
  }
})
