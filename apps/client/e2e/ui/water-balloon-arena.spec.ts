import type { APIRequestContext, BrowserContext, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const openArena = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Water Balloon Arena', exact: true }).click()
  return page.getByRole('region', { name: 'Water Balloon Arena', exact: true })
}

test('two signed-in browsers move, reveal a power-up, and collect it in Coral Cove', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(75_000)
  const other = await browser.newContext({ baseURL })
  try {
    const teammate = await other.newPage()
    await signInAs(page, 'alice')
    await signInAs(teammate, 'bob')
    const first = await openArena(page)
    const second = await openArena(teammate)
    await expect(first.getByRole('img', { name: 'Coral Cove', exact: true })).toBeVisible()
    await first.getByRole('button', { name: 'Join room' }).click()
    await expect(first.getByRole('button', { name: 'Start match' })).toBeDisabled()
    await second.getByRole('button', { name: 'Join room' }).click()
    await first.getByRole('button', { name: 'Start match' }).click()
    await expect(first.getByRole('heading', { name: 'Match in progress' })).toBeVisible({
      timeout: 25_000,
    })
    await expect(second.getByRole('heading', { name: 'Match in progress' })).toBeVisible()
    const firstControls = first.getByRole('region', { name: 'Arena controls' })
    const secondControls = second.getByRole('region', { name: 'Arena controls' })
    await expect(
      firstControls.getByRole('img', { name: /Alice, Tide, row 1, column 1/i }),
    ).toBeVisible()
    await Promise.all([firstControls.press('ArrowRight'), secondControls.press('ArrowLeft')])
    for (const arena of [first, second]) {
      const board = arena.getByRole('img', {
        name: /Alice, Tide, row 1, column 2.*Bob, Reef, row 7, column 8/i,
      })
      await expect(board).toBeVisible()
    }

    await firstControls.press('Space')
    await expect(first.locator('.water-arena-balloon')).toBeVisible()
    await expect(second.locator('.water-arena-balloon')).toBeVisible()
    await secondControls.press('ArrowRight')
    await expect(first.getByRole('img', { name: /Bob, Reef, row 7, column 9/i })).toBeVisible()
    await firstControls.press('ArrowLeft')
    await expect(first.getByRole('img', { name: /Alice, Tide, row 1, column 1/i })).toBeVisible()
    await firstControls.press('ArrowDown')
    await expect(first.getByRole('img', { name: /Alice, Tide, row 2, column 1/i })).toBeVisible()
    const starterPickup = /(Extra balloon|Wider splash|Speed boost), row 1, column 3/i
    for (const arena of [first, second]) {
      await expect(arena.getByRole('img', { name: starterPickup })).toBeVisible()
    }
    const powerUps = first.getByRole('list', { name: 'Power-ups' })
    const startingPower = await powerUps.innerText()
    await firstControls.press('ArrowUp')
    await expect(first.getByRole('img', { name: /Alice, Tide, row 1, column 1/i })).toBeVisible()
    await firstControls.press('ArrowRight')
    await expect(first.getByRole('img', { name: /Alice, Tide, row 1, column 2/i })).toBeVisible()
    await firstControls.press('ArrowRight')
    await expect(first.getByRole('img', { name: /Alice, Tide, row 1, column 3/i })).toBeVisible()
    await expect(second.getByRole('img', { name: starterPickup })).toHaveCount(0)
    await expect(powerUps).not.toHaveText(startingPower)

    await firstControls.press('Space')
    await expect(second.locator('.water-arena-balloon')).toHaveCount(1)
    await expect(first.getByRole('status')).toHaveText('Trapped. A teammate can free you.')
    await expect(second.getByRole('heading', { name: 'Reef wins' })).toBeVisible()

    const content = second.locator('.water-arena')
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 900, height: 500 },
      { width: 640, height: 480 },
      { width: 390, height: 320 },
    ]) {
      await teammate.setViewportSize(viewport)
      expect(await content.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
        await content.evaluate((element) => element.clientWidth),
      )
    }
    await second.getByRole('button', { name: 'Open room for next match' }).click()
    await expect(first.getByRole('heading', { name: 'Ready room' })).toBeVisible()
    await expect(second.getByRole('heading', { name: 'Ready room' })).toBeVisible()
    await second.getByRole('button', { name: 'Leave seat', exact: true }).click()
    await expect(second.getByRole('button', { name: 'Join room' })).toBeEnabled()
    await first.getByRole('button', { name: 'Leave seat', exact: true }).click()
    await expect(first.getByRole('button', { name: 'Join room' })).toBeEnabled()
  } finally {
    await other.close()
  }
})

const blockDirectConnections = (context: BrowserContext) =>
  context.addInitScript(() => {
    const Native = globalThis.RTCPeerConnection
    globalThis.RTCPeerConnection = class extends Native {
      constructor(config?: RTCConfiguration) {
        super({ ...config, iceServers: [], iceTransportPolicy: 'relay' })
      }
    }
  })

const relayedSequence = async (request: APIRequestContext) => {
  const port = Number(process.env.VITE_FIREBASE_DATABASE_EMULATOR_PORT ?? 9000)
  const response = await request.get(
    `http://127.0.0.1:${port}/relay.json?ns=demo-t3-gather-default-rtdb`,
    { headers: { Authorization: 'Bearer owner' } },
  )
  const channels = (await response.json()) as Record<
    string,
    Record<string, Record<string, string>>
  > | null
  const packets = Object.entries(channels ?? {})
    .filter(([channel]) => channel.endsWith('~net'))
    .flatMap(([, inboxes]) => Object.values(inboxes))
    .flatMap((senders) => Object.values(senders))
  return Math.max(0, ...packets.map((packet) => (JSON.parse(packet) as { s: number }).s))
}

test('two players whose network blocks direct connections still play through the relay', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  test.setTimeout(75_000)
  const other = await browser.newContext({ baseURL })
  try {
    await Promise.all([blockDirectConnections(page.context()), blockDirectConnections(other)])
    const teammate = await other.newPage()
    await signInAs(page, 'alice')
    await signInAs(teammate, 'bob')
    const first = await openArena(page)
    const second = await openArena(teammate)
    await first.getByRole('button', { name: 'Join room' }).click()
    await second.getByRole('button', { name: 'Join room' }).click()
    await first.getByRole('button', { name: 'Start match' }).click()
    await expect(second.getByRole('heading', { name: 'Match in progress' })).toBeVisible({
      timeout: 25_000,
    })
    await expect(first.getByRole('heading', { name: 'Match in progress' })).toBeVisible()
    const firstControls = first.getByRole('region', { name: 'Arena controls' })
    const secondControls = second.getByRole('region', { name: 'Arena controls' })
    await Promise.all([firstControls.press('ArrowRight'), secondControls.press('ArrowLeft')])
    for (const arena of [first, second]) {
      await expect(
        arena.getByRole('img', {
          name: /Alice, Tide, row 1, column 2.*Bob, Reef, row 7, column 8/i,
        }),
      ).toBeVisible()
    }
    await secondControls.press('Space')
    await expect(first.locator('.water-arena-balloon')).toBeVisible()
    await expect.poll(() => relayedSequence(request)).toBeGreaterThan(20)
    await first.getByRole('button', { name: 'Forfeit and leave seat' }).click()
    await expect(second.getByRole('button', { name: 'Open room for next match' })).toBeVisible()
    await second.getByRole('button', { name: 'Leave seat', exact: true }).click()
    await expect(second.getByRole('button', { name: 'Join room' })).toBeEnabled()
  } finally {
    await other.close()
  }
})

test('a signed-in player can practice against the computer in Coral Cove', async ({ page }) => {
  await signInAs(page, 'alice')
  const arena = await openArena(page)
  await arena.getByRole('button', { name: 'Play vs Computer' }).click()
  await expect(arena.getByRole('heading', { name: 'You vs Computer' })).toBeVisible()
  const controls = arena.getByRole('region', { name: 'Arena controls' })
  await expect(
    controls.getByRole('img', { name: /Alice, Tide, row 1, column 1.*Computer, Reef/i }),
  ).toBeVisible()
  await controls.press('ArrowRight')
  await expect(controls.getByRole('img', { name: /Alice, Tide, row 1, column 2/i })).toBeVisible()
  await expect(controls.getByRole('img', { name: /Computer, Reef, row 7, column 9/i })).toHaveCount(
    0,
  )
  if (process.env.ARENA_SCREENSHOT) {
    await controls.press('Space')
    await page.waitForTimeout(400)
    await arena.screenshot({ path: process.env.ARENA_SCREENSHOT })
  }
  await arena.getByRole('button', { name: 'Quit practice' }).click()
  await expect(arena.getByRole('button', { name: 'Join room' })).toBeVisible()
})
