import type { Locator, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { farmFixture } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const GAME = '鋤大D Big Two'
const ROOM = 'E2E Big Two'

const openBigTwo = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: GAME, exact: true }).click()
  return page.getByRole('region', { name: GAME, exact: true })
}

const gameRegion = (page: Page) => page.getByRole('region', { name: GAME, exact: true })

const seatOf = (game: Locator, name: string) =>
  game.getByRole('list', { name: 'Seats' }).getByRole('listitem').filter({ hasText: name })

const bind = async (game: Locator, name: string) => {
  const slot = game
    .getByRole('list', { name: 'Big Two tables' })
    .getByRole('listitem')
    .filter({ hasText: ROOM })
  await slot.getByRole('button', { name: 'Watch or join' }).click()
  await expect(game.getByRole('heading', { name: ROOM })).toBeVisible()
  await game.getByRole('button', { name: 'Sit here' }).first().click()
  await game.getByRole('button', { name: /^Sit in seat/ }).click()
  await expect(seatOf(game, name)).toContainText('52 coins')
}

const actIfTurn = async (page: Page): Promise<boolean> => {
  const hand = gameRegion(page).getByRole('region', { name: 'Your hand' })
  if (!(await hand.isVisible())) return false
  const hint = hand.getByRole('button', { name: 'Hint', exact: true })
  if (!(await hint.isEnabled())) return false
  await hint.click()
  const play = hand.getByRole('button', { name: 'Play', exact: true })
  if (await play.isEnabled()) {
    await play.click()
    return true
  }
  const pass = hand.getByRole('button', { name: 'Pass', exact: true })
  if (await pass.isEnabled()) {
    await pass.click()
    return true
  }
  return false
}

const driveUntilResults = async (pages: Page[]) => {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    for (const page of pages) {
      if (await gameRegion(page).getByRole('region', { name: 'Results' }).isVisible()) {
        return
      }
      await actIfTurn(page)
    }
    await pages[0].waitForTimeout(200)
  }
  throw new Error('The Big Two game did not finish in time.')
}

const expectNoHorizontalScroll = async (page: Page) => {
  const content = page.locator('.big-two')
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 900, height: 500 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
  ]) {
    await page.setViewportSize(viewport)
    const overflow = await content.evaluate((element) => element.scrollWidth - element.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

const collectOwnCoins = async (game: Locator) => {
  const collect = game.getByRole('button', { name: /^Collect / })
  if ((await collect.count()) > 0) await collect.first().click()
}

test('four teammates play a secret-card game, pause on a drop, resume, and collect coins', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(240_000)
  const contexts = []
  try {
    const outsiderContext = await browser.newContext({ baseURL })
    try {
      const newcomer = await outsiderContext.newPage()
      await signInAs(newcomer, 'carol')
      const early = await openBigTwo(newcomer)
      await expect(early.getByRole('status').filter({ hasText: 'No farm yet' })).toBeVisible()
      await early.getByRole('button', { name: 'Open room' }).first().click()
      await expect(early.getByRole('button', { name: 'Open room and sit' })).toBeDisabled()
    } finally {
      await outsiderContext.close()
    }

    const bobContext = await browser.newContext({ baseURL })
    const legacyContext = await browser.newContext({ baseURL })
    const maxedContext = await browser.newContext({ baseURL })
    contexts.push(bobContext, legacyContext, maxedContext)
    const bobPage = await bobContext.newPage()
    const legacyPage = await legacyContext.newPage()
    const maxedPage = await maxedContext.newPage()
    await signInAs(page, 'alice')
    await signInAs(bobPage, 'bob')
    await signInAs(legacyPage, 'Legacy Player', { email: 'legacy@team.example.com' })
    await signInAs(maxedPage, 'Maxed Boundary Tester Name', { email: 'maxed@team.example.com' })

    for (const player of [page, bobPage, legacyPage, maxedPage]) {
      await player.bringToFront()
      await openFarm(player)
      await player.getByRole('button', { name: 'Exit game', exact: true }).click()
    }

    const aliceFarm = await farmFixture(request, 'Alice')
    const bobFarm = await farmFixture(request, 'Bob')
    const legacyFarm = await farmFixture(request, 'Legacy Player')
    const maxedFarm = await farmFixture(request, 'Maxed Boundary Tester Name')
    for (const farm of [aliceFarm, bobFarm, legacyFarm, maxedFarm]) {
      await farm.update((entry) => void (entry.coins = 1000))
    }

    const host = await openBigTwo(page)
    const guestOne = await openBigTwo(bobPage)
    const guestTwo = await openBigTwo(legacyPage)
    const guestThree = await openBigTwo(maxedPage)
    await expect(page.getByText('Farm coins: 1000 🪙')).toBeVisible()
    await host.getByRole('button', { name: 'Open room' }).first().click()
    await host.getByLabel('Room name').fill(ROOM)
    await host.getByRole('button', { name: '1', exact: true }).click()
    await host.getByRole('button', { name: 'Open room and sit' }).click()
    await expect(host.getByRole('heading', { name: ROOM })).toBeVisible()
    expect((await aliceFarm.read()).coins).toBe(948)

    await bind(guestOne, 'Bob')
    await bind(guestTwo, 'Legacy Player')
    await bind(guestThree, 'Maxed Boundary Tester Name')
    expect((await bobFarm.read()).coins).toBe(948)
    expect((await legacyFarm.read()).coins).toBe(948)
    expect((await maxedFarm.read()).coins).toBe(948)

    await host.getByRole('button', { name: 'Start game', exact: true }).click()
    for (const player of [page, bobPage, legacyPage, maxedPage]) {
      await expect(gameRegion(player).getByRole('region', { name: 'Your hand' })).toBeVisible({
        timeout: 45_000,
      })
    }
    await expect(
      gameRegion(bobPage).getByRole('region', { name: 'Your hand' }).getByRole('img'),
    ).toHaveCount(13)
    await expect(seatOf(gameRegion(bobPage), 'Alice').getByRole('img')).toHaveCount(0)

    await legacyPage.close()
    await expect(host.getByRole('alert', { name: 'Game paused' })).toBeVisible({
      timeout: 30_000,
    })
    await expect(host.getByRole('alert', { name: 'Game paused' })).toContainText('Legacy Player')

    const legacyBack = await legacyContext.newPage()
    await legacyBack.goto('/')
    await expect(legacyBack.getByRole('main', { name: 'Office', exact: true })).toBeVisible({
      timeout: 30_000,
    })
    const legacyGame = await openBigTwo(legacyBack)
    await legacyGame.getByRole('button', { name: /^Return \(/ }).click()
    await expect(legacyGame.getByRole('region', { name: 'Your hand' })).toBeVisible({
      timeout: 30_000,
    })
    await expect(host.getByRole('alert', { name: 'Game paused' })).toBeHidden({ timeout: 30_000 })

    await expectNoHorizontalScroll(bobPage)

    await driveUntilResults([page, bobPage, legacyBack, maxedPage])
    const results = host.getByRole('region', { name: 'Results' })
    await expect(results).toContainText('wins')
    await host.getByRole('button', { name: 'End room', exact: true }).click()
    for (const player of [page, bobPage, legacyBack, maxedPage]) {
      await expect(
        gameRegion(player).getByText('This room has ended. Collect your coins in the lobby.'),
      ).toBeVisible({ timeout: 15_000 })
    }
    for (const player of [page, bobPage, legacyBack, maxedPage]) {
      await gameRegion(player).getByRole('button', { name: 'Back to lobby' }).click()
      await expect(gameRegion(player).getByRole('list', { name: 'Big Two tables' })).toBeVisible()
      await collectOwnCoins(gameRegion(player))
    }
    await expect
      .poll(async () => {
        const farms = await Promise.all([
          aliceFarm.read(),
          bobFarm.read(),
          legacyFarm.read(),
          maxedFarm.read(),
        ])
        return farms.reduce((sum, farm) => sum + Number(farm.coins ?? 0), 0)
      })
      .toBe(4000)
    await Promise.all([aliceFarm, bobFarm, legacyFarm, maxedFarm].map((farm) => farm.restore()))
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})
