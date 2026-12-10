import { setTimeout as delay } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { BUDGET_RUN } from '#e2e/budget/budget.constants.ts'
import { joinCrowd, leaveCrowd } from '#e2e/budget/support/crowd.ts'
import {
  EMPTY_FIRESTORE,
  meterPage,
  saveUsage,
  settle,
  usageBetween,
  type Reading,
} from '#e2e/budget/support/record.ts'

const reloadOffice = async (page: Page, crowd: number): Promise<void> => {
  await page.reload()
  await expect(page.getByLabel('Office status')).toHaveText(
    new RegExp(`Office · (${crowd - 1}|${crowd}) here`),
    { timeout: BUDGET_RUN.settleMaxMs },
  )
}

for (const crowd of BUDGET_RUN.crowdSizes) {
  test(`a cold load, one idle minute, and a warm reload with ${crowd} people online`, async ({
    page,
    request,
    baseURL,
  }) => {
    test.setTimeout(3 * BUDGET_RUN.settleMaxMs + BUDGET_RUN.idleMs + 120_000)
    const teammates = await joinCrowd(request, crowd - 1)
    try {
      await signInAs(page, 'alice')
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
      const read = meterPage(page, baseURL!)
      const before: Reading = { ...(await read()), firestore: EMPTY_FIRESTORE }
      await reloadOffice(page, crowd)
      const loaded = await settle(read, before.at)
      await saveUsage(usageBetween({ scenario: 'cold-load', crowd }, before, loaded))
      await delay(BUDGET_RUN.idleMs)
      const idle = await read()
      await saveUsage(usageBetween({ scenario: 'lobby-idle', crowd }, loaded, idle))
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: false })
      await reloadOffice(page, crowd)
      await settle(read, Date.now())
      const warmStart: Reading = { ...(await read()), firestore: EMPTY_FIRESTORE }
      await reloadOffice(page, crowd)
      const warm = await settle(read, warmStart.at)
      await saveUsage(usageBetween({ scenario: 'warm-reload', crowd }, warmStart, warm))
    } finally {
      await leaveCrowd(request, teammates)
    }
  })
}
