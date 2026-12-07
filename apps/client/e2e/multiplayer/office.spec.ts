import type { Page } from '@playwright/test'
import { TEAMMATES, displayNameOf, signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const floorOf = (page: Page) => page.getByLabel('Office floor', { exact: true })
const position = async (page: Page, axis: 'x' | 'y'): Promise<number> =>
  Number(await floorOf(page).getAttribute(`data-player-${axis}`))

const walkTo = async (page: Page, axis: 'x' | 'y', target: number): Promise<void> => {
  await page.bringToFront()
  await floorOf(page).locator('canvas').focus()
  const before = await position(page, axis)
  if (Math.abs(before - target) < 0.05) return
  const forward = before < target
  const key =
    axis === 'x' ? (forward ? 'ArrowRight' : 'ArrowLeft') : forward ? 'ArrowDown' : 'ArrowUp'
  const stopped = page.evaluate(
    ({ axis, target, forward, key, before }) =>
      new Promise<void>((resolve, reject) => {
        const element = globalThis.document.querySelector('[aria-label="Office floor"]')!
        const attribute = `data-player-${axis}`
        const observer = new globalThis.MutationObserver(() => {
          const current = Number(element.getAttribute(attribute))
          const reached = forward ? current >= target - 0.75 : current <= target + 0.75
          if (!reached) return
          globalThis.dispatchEvent(new globalThis.KeyboardEvent('keyup', { key, bubbles: true }))
          observer.disconnect()
          globalThis.clearTimeout(timeout)
          resolve()
        })
        const timeout = globalThis.setTimeout(() => {
          observer.disconnect()
          reject(
            new Error(
              `Walking ${axis} from ${before} to ${target} stopped at ${element.getAttribute(attribute)}`,
            ),
          )
        }, 30_000)
        observer.observe(element, { attributes: true, attributeFilter: [attribute] })
      }),
    { axis, target, forward, key, before },
  )
  await page.keyboard.down(key)
  try {
    await stopped
  } finally {
    await page.keyboard.up(key)
  }
  await expect.poll(async () => Number.isInteger(await position(page, axis))).toBe(true)
}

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
    await walkTo(shooter, 'x', 20)
    await walkTo(victim, 'x', 23)
    const shooterX = Math.round(await position(shooter, 'x'))
    const shooterY = Math.round(await position(shooter, 'y'))
    console.info('Multiplayer movement completed.')
    await victim.getByRole('button', { name: 'Gather menu', exact: true }).click()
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
    await expect(shooter.getByRole('button', { name: '3 snow' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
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
      expect(freeze.durationMs).toBeGreaterThanOrEqual(800)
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
    await shooter.keyboard.press('Space')
    await expect(floorOf(victim)).toHaveAttribute('data-last-hit', 'fire')
    await shooter.keyboard.press('2')
    await shooter.keyboard.press('Space')
    await expect(floorOf(victim)).toHaveAttribute('data-last-hit', 'water')
    await expect.poll(() => position(victim, 'x')).toBe(beforePush + 1)
    console.info('Fire and water hit; knockback completed.')

    await alice.getByRole('button', { name: 'Chat', exact: true }).click()
    await alice.getByRole('option', { name: /@general/ }).click()
    const generalMessage = `Eight-player office E2E ${Date.now()}`
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(generalMessage)
    const stoppedX = await position(alice, 'x')
    await alice.keyboard.press('d')
    expect(await position(alice, 'x')).toBe(stoppedX)
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(generalMessage)
    await alice.getByRole('button', { name: 'Send message' }).click()
    await bob.getByRole('button', { name: /^Chat/ }).click()
    await bob.getByRole('option', { name: /@general/ }).click()
    await expect(bob.getByLabel('Recent messages')).toContainText(generalMessage)

    await alice.getByRole('button', { name: 'Collapse conversation', exact: true }).click()
    await alice.getByRole('button', { name: 'Gather menu', exact: true }).click()
    await alice.getByRole('button', { name: 'People', exact: true }).click()
    await alice
      .getByRole('article', { name: 'Bob', exact: true })
      .getByRole('button', { name: 'Message', exact: true })
      .click()
    const directMessage = `Private E2E ${Date.now()}`
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(directMessage)
    await alice.getByRole('button', { name: 'Send message' }).click()
    await expect(bob.getByRole('button', { name: /^Chat/, includeHidden: true })).toContainText('1')
    await bob.getByRole('button', { name: 'Choose recipient' }).click()
    await bob.getByRole('option', { name: /@Alice/ }).click()
    await expect(bob.getByLabel('Recent messages')).toContainText(directMessage)
    await expect(
      bob.getByRole('button', { name: 'Chat', exact: true, includeHidden: true }),
    ).not.toContainText('1')
    await carol.getByRole('button', { name: /^Chat/ }).click()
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
    await Promise.race([
      Promise.all(contexts.map((context) => context.close())),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ])
  }
})
