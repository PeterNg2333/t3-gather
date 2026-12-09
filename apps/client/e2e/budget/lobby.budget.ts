import { setTimeout as delay } from 'node:timers/promises'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { BUDGET_RUN } from '#e2e/budget/budget.constants.ts'
import { joinCrowd, leaveCrowd } from '#e2e/budget/support/crowd.ts'
import { readFirestore, saveUsage, usageBetween, type Reading } from '#e2e/budget/support/record.ts'
import { meterWire } from '#e2e/budget/support/wire.ts'

for (const crowd of BUDGET_RUN.crowdSizes) {
  test(`a cold load and one idle minute with ${crowd} people online`, async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(BUDGET_RUN.settleMaxMs + BUDGET_RUN.idleMs + 120_000)
    const teammates = await joinCrowd(request, crowd - 1)
    try {
      await signInAs(page, 'alice')
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      const wire = meterWire(page, baseURL!)
      const read = async (): Promise<Reading> => ({
        at: Date.now(),
        firestore: await readFirestore(page),
        wire: await wire.read(),
      })
      const before: Reading = {
        ...(await read()),
        firestore: { reads: 0, writes: 0, deletes: 0, listeners: 0 },
      }
      await page.reload()
      await expect(page.getByLabel('Office status')).toHaveText(
        new RegExp(`Office · (${crowd - 1}|${crowd}) here`),
        { timeout: BUDGET_RUN.settleMaxMs },
      )
      let loaded = await read()
      for (
        let quiet = 0;
        quiet < BUDGET_RUN.settleQuietMs && Date.now() - before.at < BUDGET_RUN.settleMaxMs;
      ) {
        await delay(500)
        const next = await read()
        quiet = next.firestore.reads === loaded.firestore.reads ? quiet + 500 : 0
        loaded = next
      }
      await saveUsage(usageBetween('cold-load', crowd, before, loaded))
      await delay(BUDGET_RUN.idleMs)
      await saveUsage(usageBetween('lobby-idle', crowd, loaded, await read()))
    } finally {
      await leaveCrowd(request, teammates)
    }
  })
}
