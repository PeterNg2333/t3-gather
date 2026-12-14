import {
  officeFloor as floorOf,
  lobbyPosition as position,
  walkLobbyTo as walkTo,
} from '#e2e/support/lobby.ts'
import { TEAMMATES, displayNameOf, signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('eight Google players walk, throw, and exchange group and private messages', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const contexts = await Promise.all(
    TEAMMATES.map(() => browser.newContext({ viewport: { width: 640, height: 480 } })),
  )
  const pages = await Promise.all(contexts.map((context) => context.newPage()))
  const errors: string[] = []
  pages.forEach((page, index) => {
    page.on('pageerror', (error) => errors.push(`${TEAMMATES[index]}: ${error.message}`))
    page.on('console', (message) => {
      if (/WebGL.*(lost|fail|error)/i.test(message.text())) console.warn(message.text())
    })
  })
  try {
    for (const [index, page] of pages.entries()) {
      await page.goto(baseURL!)
      await signInAs(page, TEAMMATES[index])
      await expect(floorOf(page)).toHaveAttribute('data-player-x', /\d/, { timeout: 30_000 })
      console.info(`${TEAMMATES[index]} entered the office.`)
    }
    for (const page of pages) {
      await expect
        .poll(async () => (await floorOf(page).getAttribute('data-players'))?.split(',').length)
        .toBe(8)
    }

    const [alice, bob, carol] = pages
    console.info('All eight players see each other.')
    const rows = await Promise.all(pages.map((page) => position(page, 'y')))
    const shooterIndex = rows.findIndex((row, index) =>
      rows.some((other, peer) => peer !== index && row === other),
    )
    const victimIndex = rows.findIndex(
      (row, index) => index !== shooterIndex && row === rows[shooterIndex],
    )
    const shooter = pages[shooterIndex]
    const victim = pages[victimIndex]
    await walkTo(shooter, 'y', 17)
    await walkTo(victim, 'y', 17)
    await walkTo(shooter, 'x', 26)
    await walkTo(victim, 'x', 31)
    const shooterX = Math.round(await position(shooter, 'x'))
    const shooterY = Math.round(await position(shooter, 'y'))
    console.info('Multiplayer movement completed.')
    await victim.getByRole('button', { name: 'Settings', exact: true }).click()
    await victim.getByRole('button', { name: 'People', exact: true }).click()
    const shooterCard = victim.getByRole('article', {
      name: displayNameOf(TEAMMATES[shooterIndex]),
      exact: true,
    })
    await shooterCard.getByRole('button', { name: 'Locate', exact: true }).click()
    await expect(victim.getByLabel('Located teammate')).toHaveText(
      `${displayNameOf(TEAMMATES[shooterIndex])}: ${shooterX}, ${shooterY}`,
    )
    await victim.getByRole('button', { name: 'Close People' }).click()
    console.info('Remote locate completed.')

    await shooter.keyboard.press('3')
    const shortcuts = shooter.getByRole('button', { name: 'Shortcuts', exact: true })
    await expect(shortcuts).toHaveAccessibleDescription('snow')
    await expect(shortcuts).toHaveAttribute('aria-pressed', 'true')
    const freezeProbe = await victim.evaluateHandle(() => {
      const floor = globalThis.document.querySelector('[aria-label="Office floor"]')!
      let observed = false
      let startedAt: number | null = null
      let moved = false
      let frozenX = 0
      let resolve!: (result: { observed: boolean; durationMs: number; moved: boolean }) => void
      const finished = new Promise<{ observed: boolean; durationMs: number; moved: boolean }>(
        (done) => {
          resolve = done
        },
      )
      const end = () => {
        observer.disconnect()
        globalThis.clearTimeout(timeout)
        globalThis.dispatchEvent(
          new globalThis.KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }),
        )
        resolve({
          observed,
          durationMs: startedAt === null ? 0 : globalThis.performance.now() - startedAt,
          moved,
        })
      }
      const observer = new globalThis.MutationObserver(() => {
        const frozen = floor.getAttribute('data-frozen') === 'true'
        const x = Number(floor.getAttribute('data-player-x'))
        if (startedAt === null && floor.getAttribute('data-last-hit') === 'snow')
          startedAt = globalThis.performance.now()
        if (frozen && !observed) {
          observed = true
          frozenX = x
          globalThis.dispatchEvent(
            new globalThis.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
          )
        }
        if (frozen) {
          moved ||= x !== frozenX
        }
        if (observed && !frozen) end()
      })
      const timeout = globalThis.setTimeout(end, 10_000)
      observer.observe(floor, {
        attributes: true,
        attributeFilter: ['data-frozen', 'data-player-x', 'data-last-hit'],
      })
      return { finished, cancel: end }
    })
    try {
      await shooter.keyboard.press('Space')
      const freeze = await freezeProbe.evaluate((probe) => probe.finished)
      expect(freeze).toMatchObject({ observed: true, moved: false })
      expect(freeze.durationMs).toBeGreaterThanOrEqual(500)
      expect(freeze.durationMs).toBeLessThan(3000)
      await expect(floorOf(victim)).toHaveAttribute('data-last-hit', 'snow')
      await expect(floorOf(victim)).toHaveAttribute('data-frozen', 'false')
    } finally {
      await freezeProbe.evaluate((probe) => probe.cancel())
      await freezeProbe.dispose()
    }
    console.info('Snow hit and freeze completed.')

    await expect.poll(async () => Number.isInteger(await position(victim, 'x'))).toBe(true)
    const beforePush = await position(victim, 'x')
    await shooter.keyboard.press('1')
    await expect(shortcuts).toHaveAccessibleDescription('fire')
    await shooter.keyboard.press('Space')
    await expect(floorOf(victim)).toHaveAttribute('data-last-hit', 'fire')
    await shooter.keyboard.press('2')
    await expect(shortcuts).toHaveAccessibleDescription('water')
    await shooter.keyboard.press('Space')
    await expect(floorOf(victim)).toHaveAttribute('data-last-hit', 'water')
    await expect(floorOf(victim)).toHaveAttribute('data-hit-count', '3')
    await expect.poll(() => position(victim, 'x')).toBe(beforePush + 1)
    console.info('Fire and water hit; knockback completed.')

    await alice.getByRole('textbox', { name: 'Message', exact: true }).click()
    const generalMessage = `Eight-player office E2E ${Date.now()}`
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(generalMessage)
    const stoppedX = await position(alice, 'x')
    await alice.keyboard.press('d')
    expect(await position(alice, 'x')).toBe(stoppedX)
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(generalMessage)
    await alice.getByRole('button', { name: 'Send message' }).click()
    await expect(alice.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('')
    await bob.getByRole('textbox', { name: 'Message', exact: true }).click()
    await expect(bob.getByLabel('Recent messages')).toContainText(generalMessage)

    await alice.getByRole('button', { name: 'Collapse conversation', exact: true }).click()
    await alice.getByRole('button', { name: 'Settings', exact: true }).click()
    await alice.getByRole('button', { name: 'People', exact: true }).click()
    await alice
      .getByRole('article', { name: 'Bob', exact: true })
      .getByRole('button', { name: 'Message', exact: true })
      .click()
    const directMessage = `Private E2E ${Date.now()}`
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(directMessage)
    await alice.getByRole('button', { name: 'Send message' }).click()
    await expect(alice.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('')
    await bob.getByRole('textbox', { name: 'Message', exact: true }).fill('@')
    await bob.getByRole('option', { name: /@Alice/ }).click()
    await expect(bob.getByLabel('Recent messages')).toContainText(directMessage)
    await carol.getByRole('textbox', { name: 'Message', exact: true }).click()
    await expect(carol.getByRole('region', { name: 'Gather bar' })).not.toContainText(directMessage)

    expect(errors).toEqual([])
  } catch (error) {
    console.error('Office page errors:', errors)
    console.info(
      await Promise.all(pages.map((page) => page.getByRole('article').allTextContents())),
    )
    console.error(error)
    throw error
  } finally {
    await Promise.all(contexts.map((context) => context.close()))
  }
})
