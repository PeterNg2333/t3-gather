import type { Locator, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { farmFixture } from '#e2e/support/farm-fixture.ts'

const GAME = "Texas Hold'em"

const openHoldem = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: GAME, exact: true }).click()
  return page.getByRole('region', { name: GAME, exact: true })
}

const seatOf = (game: Locator, name: string) =>
  game.getByRole('list', { name: 'Seats' }).getByRole('listitem').filter({ hasText: name })

const expectNoHorizontalScroll = async (page: Page) => {
  const content = page.locator('.holdem')
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 900, height: 500 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    await expect
      .poll(async () => content.evaluate((element) => element.scrollWidth <= element.clientWidth))
      .toBe(true)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

const playOneAction = async (games: Locator[]) => {
  for (const game of games) {
    const turn = game.getByRole('region', { name: 'Your turn' })
    if (!(await turn.isVisible())) continue
    const check = turn.getByRole('button', { name: 'Check', exact: true })
    const button = (await check.isVisible()) ? check : turn.getByRole('button', { name: /^Call / })
    if (!(await button.isEnabled())) return false
    await expect(turn.getByRole('button', { name: /^All in/ })).toBeInViewport()
    const status = game.locator('.holdem-status')
    const previous = await status.innerText()
    await button.click()
    await expect(status).not.toHaveText(previous)
    return true
  }
  return false
}

test('two teammates buy in with farm coins, play a secret-card hand, and cash out', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(150_000)
  const other = await browser.newContext({ baseURL })
  try {
    const outsiderContext = await browser.newContext({ baseURL })
    try {
      const newcomer = await outsiderContext.newPage()
      await signInAs(newcomer, 'carol')
      const early = await openHoldem(newcomer)
      await expect(early.getByRole('status').filter({ hasText: 'No farm yet' })).toBeVisible()
      await expectNoHorizontalScroll(newcomer)
      await early.getByRole('button', { name: 'Open table' }).first().click()
      await expect(early.getByRole('button', { name: 'Open table and sit' })).toBeDisabled()
      await expectNoHorizontalScroll(newcomer)
      await early.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(early.getByRole('list', { name: 'Poker tables' })).toBeVisible()
    } finally {
      await outsiderContext.close()
    }

    const teammate = await other.newPage()
    await signInAs(page, 'alice')
    await signInAs(teammate, 'bob')
    for (const player of [page, teammate]) {
      await player.bringToFront()
      await openFarm(player)
      await player.getByRole('button', { name: 'Exit game', exact: true }).click()
    }
    const aliceFarm = await farmFixture(request, 'Alice')
    const bobFarm = await farmFixture(request, 'Bob')
    await aliceFarm.update((farm) => void (farm.coins = 1000))
    await bobFarm.update((farm) => void (farm.coins = 1000))

    const first = await openHoldem(page)
    const second = await openHoldem(teammate)
    await expect(first.getByText('Farm coins: 1000 🪙')).toBeVisible()
    await first.getByRole('button', { name: 'Open table' }).first().click()
    await first.getByLabel('Table name').fill('E2E table')
    await first.getByRole('button', { name: '5/10', exact: true }).click()
    await first.getByLabel(/Buy-in/).fill('300')
    await first.getByRole('button', { name: 'Open table and sit' }).click()
    await expect(first.getByRole('heading', { name: 'E2E table' })).toBeVisible()
    expect(await aliceFarm.read()).toMatchObject({ coins: 700 })

    await second.getByRole('button', { name: 'Watch or join' }).first().click()
    await second.getByRole('button', { name: 'Sit here' }).first().click()
    await second.getByLabel(/Buy-in/).fill('200')
    await second.getByRole('button', { name: /^Sit in seat/ }).click()
    await expect(seatOf(first, 'Bob')).toContainText('200 chips')
    expect(await bobFarm.read()).toMatchObject({ coins: 800 })

    await first.getByRole('button', { name: 'Deal', exact: true }).click()
    const ownCards = (game: Locator, name: string) =>
      seatOf(game, name).getByRole('img', { name: / of (clubs|diamonds|hearts|spades)$/ })
    await expect(ownCards(first, 'Alice')).toHaveCount(2, { timeout: 30_000 })
    await expect(ownCards(second, 'Bob')).toHaveCount(2, { timeout: 30_000 })
    await expect(seatOf(second, 'Alice').getByRole('img', { name: 'Hidden card' })).toHaveCount(2)
    await expect(seatOf(first, 'Bob').getByRole('img', { name: 'Hidden card' })).toHaveCount(2)

    const lines = first.getByRole('region', { name: 'Hand 1 action lines' })
    await expect(lines.getByRole('list', { name: 'Blinds actions' })).toContainText('SB 5')
    await expect(lines.getByRole('list', { name: 'Blinds actions' })).toContainText('BB 10')

    const board = first.getByLabel('Board cards')
    const history = first.getByRole('list', { name: 'Hand history' })
    for (let step = 0; step < 80; step += 1) {
      if ((await history.count()) > 0) break
      const acted = await playOneAction([first, second])
      if (!acted) await page.waitForTimeout(500)
    }
    await expect(history.getByRole('listitem').first()).toContainText('#1', { timeout: 30_000 })
    await expect(lines.getByRole('list', { name: 'Pre-flop actions' })).toContainText(/Call|Check/)
    await expect(lines.getByRole('heading', { name: /^River/ })).toContainText(/Pot \d+/)
    await history.getByText('#1').click()
    await expect(history.getByText(/wins \d+/)).toBeVisible()
    await expect(history.getByRole('img', { name: / of / }).first()).toBeVisible()
    await expect(
      second.getByRole('list', { name: 'Hand history' }).getByRole('listitem'),
    ).toHaveCount(1)
    await expect(board.getByRole('img')).toHaveCount(5)
    await expect(second.getByLabel('Board cards').getByRole('img')).toHaveCount(5)

    await first.getByRole('button', { name: 'Pause after this hand' }).click()
    const stacks = await Promise.all(
      ['Alice', 'Bob'].map(async (name) => {
        const text = await seatOf(first, name).innerText()
        return Number(/(\d+) chips/.exec(text)?.[1] ?? Number.NaN)
      }),
    )
    expect(stacks[0] + stacks[1]).toBe(500)

    await expectNoHorizontalScroll(teammate)

    await second.getByRole('button', { name: /^Leave and cash out/ }).click()
    await expect(second.getByRole('list', { name: 'Poker tables' })).toBeVisible()
    expect(await bobFarm.read()).toMatchObject({ coins: 800 + stacks[1] })

    await page.reload()
    const reloaded = await openHoldem(page)
    await reloaded.getByRole('button', { name: `Return (${stacks[0]} chips)` }).click()
    await reloaded.getByRole('button', { name: /^Leave and cash out/ }).click()
    await expect(reloaded.getByRole('list', { name: 'Poker tables' })).toBeVisible()
    expect(await aliceFarm.read()).toMatchObject({ coins: 700 + stacks[0] })
    await aliceFarm.restore()
    await bobFarm.restore()
  } finally {
    await other.close()
  }
})
