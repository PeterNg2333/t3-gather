import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { openFarm, dismissFarmSummary } from '#e2e/support/farm.ts'
import {
  establishFarm,
  farmFixture,
  populateFarm,
  record,
  objects,
} from '#e2e/support/farm-fixture.ts'

test('two Google players visit, plant, and reload a shared farm', async ({ browser, baseURL }) => {
  test.setTimeout(90_000)
  const aliceContext = await browser.newContext()
  const bobContext = await browser.newContext()
  try {
    const alice = await aliceContext.newPage()
    const bob = await bobContext.newPage()
    await alice.goto(baseURL!)
    await bob.goto(baseURL!)
    await signInAs(alice, 'alice')
    await signInAs(bob, 'bob')
    await openFarm(alice, { readSummary: false })
    const aliceFarm = alice.getByRole('region', { name: 'Farm', exact: true })
    const aliceSummary = alice.getByRole('dialog', { name: 'While you were away', exact: true })
    await expect(aliceSummary).toBeVisible()
    await dismissFarmSummary(alice)
    await expect(aliceFarm.getByRole('group', { name: 'Choose a plot' })).toBeVisible()
    const farmingPlayers = bob.getByLabel('Farming players', { exact: true })
    await expect(farmingPlayers).toContainText('Alice is farming in the garden')
    await aliceFarm.getByRole('button', { name: 'Plot 1: Empty' }).click()
    await aliceFarm.getByRole('button', { name: 'White Radish', exact: true }).click()
    await aliceFarm.getByRole('button', { name: 'Plant', exact: true }).click()
    await expect(aliceFarm.getByRole('button', { name: /Plot 1:.*radish/i })).toBeVisible()
    await expect(farmingPlayers).toContainText('Alice is planting crops in the garden')
    await expect(farmingPlayers).toContainText('Alice is farming in the garden', {
      timeout: 15_000,
    })
    await expect(alice.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0)
    await alice.getByRole('button', { name: 'Exit game', exact: true }).click()
    await expect(bob.getByLabel('Farming players', { exact: true })).not.toContainText('Alice')
    await openFarm(alice)
    await expect(aliceSummary).toHaveCount(0)
    await expect(aliceFarm.getByRole('button', { name: /Plot 1:.*radish/i })).toBeVisible()
    await alice.getByRole('button', { name: 'Exit game', exact: true }).click()
    await bob.getByRole('button', { name: 'Settings', exact: true }).click()
    await bob.getByRole('button', { name: 'People', exact: true }).click()
    await bob
      .getByRole('article', { name: 'Alice', exact: true })
      .getByRole('button', { name: 'Visit farm' })
      .click()
    await expect(bob.getByRole('dialog', { name: 'People', exact: true })).toHaveCount(0)
    const bobFarm = bob.getByRole('region', { name: 'Farm', exact: true })
    await dismissFarmSummary(bob)
    await expect(bob.getByRole('dialog', { name: 'While you were away', exact: true })).toHaveCount(
      0,
    )
    await expect(bobFarm.getByText('Visiting Alice', { exact: true }).first()).toBeVisible()
    await expect(bobFarm.getByRole('button', { name: /Plot 1:.*radish/i })).toBeVisible()
    await expect(bobFarm.getByRole('button', { name: 'Clear', exact: true })).toHaveCount(0)
    await expect(bobFarm.getByRole('button', { name: /^Plot \d+: Locked$/ })).toHaveCount(0)
    await bobFarm.getByRole('button', { name: 'Toolbox', exact: true }).click()
    const visitorTools = bobFarm.getByRole('dialog', { name: 'Tools', exact: true })
    for (const name of ['Water', 'Weed', 'Spray'])
      await expect(visitorTools.getByRole('button', { name, exact: true })).toBeVisible()
    for (const name of ['Clear', 'Harvest'])
      await expect(visitorTools.getByRole('button', { name, exact: true })).toHaveCount(0)
    await expect(
      visitorTools.getByRole('button', { name: /^(Fertilizer|Fast fertilizer|Instant grow)/ }),
    ).toHaveCount(0)
    await visitorTools.getByRole('button', { name: 'Close', exact: true }).click()
    await bobFarm.getByRole('button', { name: 'Show or hide friends', exact: true }).click()
    await bobFarm.getByRole('button', { name: 'All friends', exact: true }).click()
    const visitorFriends = bobFarm.getByRole('dialog', { name: 'Friends', exact: true })
    await expect(visitorFriends.getByRole('button', { name: 'Activity', exact: true })).toHaveCount(
      0,
    )
    await visitorFriends.getByRole('button', { name: 'Close', exact: true }).click()
    await alice.reload()
    await openFarm(alice, { readSummary: false })
    const summary = alice.getByRole('dialog', { name: 'While you were away', exact: true })
    await expect(summary).toContainText('1 visits since you last left.')
    await expect(summary).toContainText('Bob visited your farm.')
    await dismissFarmSummary(alice)
    await expect(alice.getByRole('button', { name: /Plot 1:.*radish/i })).toBeVisible()
    await alice.getByRole('button', { name: 'Exit game', exact: true }).click()
    await expect(alice.getByLabel('Office floor', { exact: true }).locator('canvas')).toHaveCount(1)
    await alice.getByRole('button', { name: 'Settings', exact: true }).click()
    await alice.getByRole('button', { name: 'Sign out', exact: true }).click()
    await bob.getByRole('button', { name: 'Exit game', exact: true }).click()
    await bob.getByRole('button', { name: 'Settings', exact: true }).click()
    await bob.getByRole('button', { name: 'Sign out', exact: true }).click()
    await expect(alice.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
    await expect(bob.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
  } finally {
    await Promise.all([aliceContext.close(), bobContext.close()])
  }
})

test('friends quick bar supports pasture help, protected stealing and pond scooping across two players', async ({
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(120_000)
  const ownerContext = await browser.newContext()
  const visitorContext = await browser.newContext()
  let ownerFixture: Awaited<ReturnType<typeof farmFixture>> | undefined
  let visitorFixture: Awaited<ReturnType<typeof farmFixture>> | undefined
  try {
    const owner = await ownerContext.newPage()
    const visitor = await visitorContext.newPage()
    const errors: string[] = []
    owner.on('pageerror', (error) => errors.push(error.message))
    visitor.on('pageerror', (error) => errors.push(error.message))
    await owner.goto(baseURL!)
    await visitor.goto(baseURL!)
    await signInAs(owner, 'alice')
    await signInAs(visitor, 'bob')
    await openFarm(owner)
    await openFarm(visitor)
    ownerFixture = await farmFixture(request, 'Alice')
    visitorFixture = await farmFixture(request, 'Bob')
    await ownerFixture.update((state) => {
      populateFarm(state)
      const stock = record(state.production)
      stock.poopClearedAt = Date.now() - 3_600_000
      stock.mosquitoClearedAt = Date.now() - 3_600_000
    })
    await visitorFixture.update(establishFarm)
    const cropsBeforePastureActions = (await ownerFixture.read()).plots
    const farm = visitor.getByRole('region', { name: 'Farm', exact: true })
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    await farm.getByRole('button', { name: 'Show or hide friends', exact: true }).click()
    await farm.locator('.farm-friend-shortcut').filter({ hasText: 'Alice' }).click()
    await expect(farm.getByText('Visiting Alice', { exact: true }).first()).toBeVisible()
    await dismissFarmSummary(visitor)
    await expect(farm.getByRole('region', { name: 'Pasture', exact: true })).toBeVisible()
    await expect(farm.getByRole('button', { name: 'Animal market', exact: true })).toHaveCount(0)
    await farm.locator('.farm-world-animal[data-species="cow"]').click()
    const cow = farm.getByRole('dialog', { name: 'Dairy cow', exact: true })
    await expect(cow.getByRole('button', { name: 'Whole harvest', exact: true })).toHaveCount(0)
    await cow.getByRole('button', { name: 'Collect produce', exact: true }).click()
    await expect(cow.getByRole('button', { name: 'Collect produce', exact: true })).toBeDisabled()
    await expect(cow).toContainText('The remaining produce is reserved for the owner.')
    await expect.poll(async () => record((await visitorFixture!.read()).production).milk).toBe(101)
    await cow.getByRole('button', { name: 'Close', exact: true }).click()
    const tools = farm.locator('.farm-scene-rail')
    await tools.getByRole('button', { name: 'Swat mosquito', exact: true }).click()
    await expect(farm.locator('.farm-pasture-hazard[aria-label="Swat mosquito"]')).toHaveCount(2)
    await tools.getByRole('button', { name: 'Sweep poop', exact: true }).click()
    await expect.poll(async () => record((await ownerFixture!.read()).production).poop).toBe(101)
    await farm.locator('.farm-trough').click()
    const trough = farm.getByRole('dialog', { name: 'Add fodder', exact: true })
    await expect(farm.locator('.farm-ui')).toHaveAttribute('aria-busy', 'false')
    await expect(trough.getByRole('button', { name: 'Close', exact: true })).toBeFocused()
    await trough.getByRole('button', { name: 'Give 10 farm fodder', exact: true }).click()
    await expect(farm.locator('.farm-toast')).toContainText('Added fodder')
    await expect.poll(async () => record((await visitorFixture!.read()).barn).fodder).toBe(90)
    await expect(farm.getByRole('region', { name: 'Pasture', exact: true })).toBeVisible()
    await expect(trough).toBeVisible()
    expect((await ownerFixture.read()).plots).toEqual(cropsBeforePastureActions)
    await trough.getByRole('button', { name: 'Close', exact: true }).click()
    await tools.getByRole('button', { name: 'Back to Farm', exact: true }).click()
    await farm.getByRole('button', { name: 'Fishing pond', exact: true }).click()
    const pond = farm.getByRole('dialog', { name: 'Fishing pond', exact: true })
    const slot = pond.locator('.farm-pond-slot').first()
    await slot.getByRole('button', { name: 'Scoop one fish', exact: true }).click()
    await expect(slot.getByRole('button', { name: 'Scoop one fish', exact: true })).toBeDisabled()
    await expect
      .poll(async () => record(record((await visitorFixture!.read()).production).fish).carp)
      .toBe(101)
    expect(objects(record((await ownerFixture.read()).production).pondSlots)[0].stolenCount).toBe(1)
    await visitor.reload()
    await openFarm(visitor)
    expect(record((await visitorFixture.read()).production).milk).toBe(101)
    expect(errors).toEqual([])
  } finally {
    await Promise.all([ownerContext.close(), visitorContext.close()])
    await ownerFixture?.restore()
    await visitorFixture?.restore()
  }
})
