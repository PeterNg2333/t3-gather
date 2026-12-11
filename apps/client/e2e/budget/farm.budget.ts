import { setTimeout as delay } from 'node:timers/promises'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { BUDGET_FARM, BUDGET_RUN } from '#e2e/budget/budget.constants.ts'
import { joinCrowd, leaveCrowd } from '#e2e/budget/support/crowd.ts'
import { clearFarmCrowd, seedFarmCrowd, touchFarmer } from '#e2e/budget/support/farm-crowd.ts'
import { meterPage, saveUsage, settle, usageBetween } from '#e2e/budget/support/record.ts'

for (const crowd of BUDGET_RUN.crowdSizes) {
  test(`entering the Farm and watching other farmers act with ${crowd} farmers`, async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(3 * BUDGET_RUN.settleMaxMs + 120_000)
    const teammates = await joinCrowd(request, crowd - 1)
    try {
      await signInAs(page, 'alice')
      await openFarm(page)
      await seedFarmCrowd(request, 'Alice', teammates)
      const read = meterPage(page, baseURL!)
      await page.reload()
      await expect(page.getByLabel('Office status')).toBeVisible({
        timeout: BUDGET_RUN.settleMaxMs,
      })
      const lobby = await settle(read, Date.now())
      await openFarm(page)
      const entered = await settle(read, lobby.at)
      const entry = usageBetween({ scenario: 'farm-enter', crowd }, lobby, entered)
      const presenceBytes = ['status', 'roster', 'root'].reduce(
        (sum, path) => sum + (entry.rtdb.sentByPath[path] ?? 0),
        0,
      )
      expect(presenceBytes).toBeGreaterThan(0)
      await saveUsage(entry)
      for (let action = 0; action < BUDGET_FARM.foreignActions; action += 1) {
        const uid = teammates[action % teammates.length]!
        await touchFarmer(request, uid, BUDGET_FARM.firstCoins + action)
        await delay(BUDGET_FARM.actionGapMs)
      }
      const watched = await settle(read, Date.now())
      await saveUsage(
        usageBetween(
          { scenario: 'farm-fanout', crowd, actions: BUDGET_FARM.foreignActions },
          entered,
          watched,
        ),
      )
    } finally {
      await clearFarmCrowd(request, teammates)
      await leaveCrowd(request, teammates)
    }
  })
}
