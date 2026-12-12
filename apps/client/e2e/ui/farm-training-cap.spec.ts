import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { farmFixture, establishFarm, record } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('pasture and workshop training stop at Farm level and resume after Farm advances', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      state.level = 3
      state.pastureProgress = { level: 2, xp: 289 }
      state.workshopProgress = { level: 3, xp: 0 }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await farm.getByRole('button', { name: 'Training', exact: true }).click()
    let training = farm.getByRole('dialog', { name: 'Training', exact: true })
    await training.getByRole('spinbutton', { name: 'White Radish', exact: true }).fill('1')
    await training.getByRole('button', { name: 'Training', exact: true }).click()
    await expect(
      training.getByRole('button', { name: 'Confirm training', exact: true }),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(
      training.getByRole('spinbutton', { name: 'White Radish', exact: true }),
    ).toHaveValue('1')
    expect((await fixture.read()).coins).toBe(1_000_000)
    await training.getByRole('button', { name: 'Training', exact: true }).click()
    await training.getByRole('button', { name: 'Confirm training', exact: true }).click()
    await expect.poll(async () => record((await fixture.read()).pastureProgress).level).toBe(3)
    expect(record((await fixture.read()).pastureProgress).xp).toBe(0)
    await expect(training).toContainText('Raise Farm to level 4 before advancing Pasture.')
    await expect(training.getByRole('button', { name: 'Training', exact: true })).toBeDisabled()
    await expect(farm.locator('.farm-xp-value')).toHaveText('Farm Lv.3 cap')
    await training.getByRole('button', { name: 'Close', exact: true }).click()
    await farm.getByRole('button', { name: 'Workshop', exact: true }).click()
    await farm.getByRole('button', { name: 'Training', exact: true }).click()
    training = farm.getByRole('dialog', { name: 'Training', exact: true })
    await expect(training).toContainText('Raise Farm to level 4 before advancing Workshop.')
    await expect(training.getByRole('button', { name: 'Training', exact: true })).toBeDisabled()
    const capped = await fixture.read()
    expect(capped.coins).toBe(1_000_000 - 1)
    expect(record(capped.barn).radish).toBe(99)
    await fixture.update((state) => {
      state.level = 4
    })
    await expect(training.getByRole('button', { name: 'Training', exact: true })).toBeEnabled()
    await training.getByRole('button', { name: 'Training', exact: true }).click()
    await training.getByRole('button', { name: 'Confirm training', exact: true }).click()
    await expect.poll(async () => record((await fixture.read()).workshopProgress).xp).toBe(3)
    const saved = await fixture.read()
    expect(saved.level).toBe(4)
    expect(saved.xp).toBe(0)
    expect(saved.coins).toBe(1_000_000 - 4)
    expect(record(saved.barn).radish).toBe(99)
    await page.reload()
    await openFarm(page)
    expect(record((await fixture.read()).pastureProgress)).toEqual(record(saved.pastureProgress))
    expect(record((await fixture.read()).workshopProgress)).toEqual(record(saved.workshopProgress))
  } finally {
    await page.close()
    await fixture.restore()
  }
})

test('legacy progress above Farm remains intact while training waits for Farm to catch up', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  try {
    await fixture.update((state) => {
      establishFarm(state)
      state.level = 2
      state.pastureProgress = { level: 5, xp: 47 }
    })
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await farm.getByRole('button', { name: 'Training', exact: true }).click()
    const training = farm.getByRole('dialog', { name: 'Training', exact: true })
    await expect(training).toContainText('Raise Farm to level 6 before advancing Pasture.')
    await expect(training.getByRole('button', { name: 'Training', exact: true })).toBeDisabled()
    expect(record((await fixture.read()).pastureProgress)).toEqual({ level: 5, xp: 47 })
    expect((await fixture.read()).coins).toBe(1_000_000)
    await fixture.update((state) => {
      state.level = 6
    })
    await expect(
      training.getByRole('spinbutton', { name: 'White Radish', exact: true }),
    ).toBeEnabled()
    await training.getByRole('spinbutton', { name: 'White Radish', exact: true }).fill('1')
    await training.getByRole('button', { name: 'Training', exact: true }).click()
    await training.getByRole('button', { name: 'Confirm training', exact: true }).click()
    await expect.poll(async () => record((await fixture.read()).pastureProgress).xp).toBe(51)
    expect(record((await fixture.read()).pastureProgress).level).toBe(5)
    expect((await fixture.read()).coins).toBe(999996)
    expect(record((await fixture.read()).barn).radish).toBe(99)
  } finally {
    await page.close()
    await fixture.restore()
  }
})
