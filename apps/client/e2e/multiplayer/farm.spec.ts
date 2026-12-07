import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { openFarm, dismissFarmSummary } from '#e2e/support/farm.ts'

test('two Google players visit, plant, and reload a shared farm', async ({ browser, baseURL }) => {
  const aliceContext = await browser.newContext()
  const bobContext = await browser.newContext()
  try {
    const alice = await aliceContext.newPage()
    const bob = await bobContext.newPage()
    await alice.goto(baseURL!)
    await bob.goto(baseURL!)
    await signInAs(alice, 'alice')
    await signInAs(bob, 'bob')
    await openFarm(alice)
    const aliceFarm = alice.getByRole('region', { name: 'Farm', exact: true })
    await expect(aliceFarm.getByRole('group', { name: 'Choose a plot' })).toBeVisible()
    await aliceFarm.getByRole('button', { name: 'Plot 1: Empty' }).click()
    await aliceFarm.getByRole('button', { name: 'White Radish', exact: true }).click()
    await aliceFarm.getByRole('button', { name: 'Plant', exact: true }).click()
    await expect(aliceFarm.getByRole('button', { name: /Plot 1:.*radish/i })).toBeVisible()
    await expect(bob.getByLabel('Farming players', { exact: true })).toContainText(
      'Alice is farming in the garden',
    )
    await expect(alice.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0)
    await alice.getByRole('button', { name: 'Exit game', exact: true }).click()
    await expect(bob.getByLabel('Farming players', { exact: true })).not.toContainText('Alice')
    await bob.getByRole('button', { name: 'Settings', exact: true }).click()
    await bob.getByRole('button', { name: 'People', exact: true }).click()
    await bob
      .getByRole('article', { name: 'Alice', exact: true })
      .getByRole('button', { name: 'Visit farm' })
      .click()
    await expect(bob.getByRole('dialog', { name: 'People', exact: true })).toHaveCount(0)
    const bobFarm = bob.getByRole('region', { name: 'Farm', exact: true })
    await dismissFarmSummary(bob)
    await expect(bobFarm.getByText('Visiting Alice', { exact: true }).first()).toBeVisible()
    await expect(bobFarm.getByRole('button', { name: /Plot 1:.*radish/i })).toBeVisible()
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
