import { setTimeout as delay } from 'node:timers/promises'
import type { Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { BUDGET_ARENA, BUDGET_RUN } from '#e2e/budget/budget.constants.ts'
import {
  combineUsage,
  meterPage,
  saveUsage,
  settle,
  usageBetween,
} from '#e2e/budget/support/record.ts'

const ARENA_PLAYERS = 2

const openArena = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Water Balloon Arena', exact: true }).click()
  return page.getByRole('region', { name: 'Water Balloon Arena', exact: true })
}

test('one two-player Arena match from room join to the end of play', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(BUDGET_RUN.settleMaxMs + BUDGET_ARENA.connectMs + BUDGET_ARENA.matchMs + 120_000)
  const other = await browser.newContext({ baseURL })
  try {
    const guest = await other.newPage()
    await signInAs(page, 'alice')
    await signInAs(guest, 'bob')
    const readHost = meterPage(page, baseURL!)
    const readGuest = meterPage(guest, baseURL!)
    const [hostStart, guestStart] = await Promise.all([
      settle(readHost, Date.now()),
      settle(readGuest, Date.now()),
    ])
    const host = await openArena(page)
    const joined = await openArena(guest)
    await host.getByRole('button', { name: 'Join room' }).click()
    await joined.getByRole('button', { name: 'Join room' }).click()
    await host.getByRole('button', { name: 'Start match' }).click()
    for (const arena of [host, joined])
      await expect(arena.getByRole('heading', { name: 'Match in progress' })).toBeVisible({
        timeout: BUDGET_ARENA.connectMs,
      })
    const controls = [host, joined].map((arena) =>
      arena.getByRole('region', { name: 'Arena controls' }),
    )
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'] as const
    for (let step = 0; step * BUDGET_ARENA.moveGapMs < BUDGET_ARENA.matchMs; step += 1) {
      await Promise.all(controls.map((control) => control.press(keys[step % keys.length]!)))
      await delay(BUDGET_ARENA.moveGapMs)
    }
    const [hostEnd, guestEnd] = await Promise.all([readHost(), readGuest()])
    const span = { scenario: 'arena-match' as const, crowd: ARENA_PLAYERS }
    await saveUsage(
      combineUsage(
        usageBetween(span, hostStart, hostEnd),
        usageBetween(span, guestStart, guestEnd),
      ),
    )
  } finally {
    await other.close()
  }
})
