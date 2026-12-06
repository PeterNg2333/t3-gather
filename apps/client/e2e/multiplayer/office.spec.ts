import type { Page } from '@playwright/test'
import { TEAMMATES, displayNameOf, signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const floorOf = (page: Page) => page.getByLabel('Office floor', { exact: true })
const position = async (page: Page, axis: 'x' | 'y'): Promise<number> =>
  Number(await floorOf(page).getAttribute(`data-player-${axis}`))

const walkTo = async (page: Page, axis: 'x' | 'y', target: number): Promise<void> => {
  const before = await position(page, axis)
  if (Math.abs(before - target) < 0.05) return
  const forward = before < target
  const key =
    axis === 'x' ? (forward ? 'ArrowRight' : 'ArrowLeft') : forward ? 'ArrowDown' : 'ArrowUp'
  const stopped = page.evaluate(
    ({ axis, target, forward, key }) =>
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
          reject(new Error('Walking did not reach its destination'))
        }, 10_000)
        observer.observe(element, { attributes: true, attributeFilter: [attribute] })
      }),
    { axis, target, forward, key },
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
    await shooter.keyboard.press('Space')
    await expect(floorOf(victim)).toHaveAttribute('data-last-hit', 'snow')
    await expect(floorOf(victim)).toHaveAttribute('data-frozen', 'true')
    const frozenX = await position(victim, 'x')
    await victim.keyboard.down('ArrowRight')
    await victim.waitForTimeout(250)
    expect(await position(victim, 'x')).toBe(frozenX)
    await victim.keyboard.up('ArrowRight')
    await expect(floorOf(victim)).toHaveAttribute('data-frozen', 'false')
    console.info('Snow hit and freeze completed.')

    await alice.getByRole('button', { name: 'Chat', exact: true }).click()
    await alice.getByRole('button', { name: /general/ }).click()
    const generalMessage = `Eight-player office E2E ${Date.now()}`
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(generalMessage)
    const stoppedX = await position(alice, 'x')
    await alice.keyboard.press('d')
    expect(await position(alice, 'x')).toBe(stoppedX)
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(generalMessage)
    await alice.getByRole('button', { name: 'Send message' }).click()
    await bob.getByRole('button', { name: /^Chat/ }).click()
    await bob.getByRole('button', { name: /general/ }).click()
    await expect(bob.getByText(generalMessage, { exact: true })).toBeVisible()

    await alice.getByRole('button', { name: 'Close Chat', exact: true }).click()
    await alice.getByRole('button', { name: 'People', exact: true }).click()
    await alice
      .getByRole('article', { name: 'Bob', exact: true })
      .getByRole('button', { name: 'Message', exact: true })
      .click()
    const directMessage = `Private E2E ${Date.now()}`
    await alice.getByRole('textbox', { name: 'Message', exact: true }).fill(directMessage)
    await alice.getByRole('button', { name: 'Send message' }).click()
    await expect(bob.getByRole('button', { name: /^Chat/, includeHidden: true })).toContainText('1')
    await bob.getByRole('button', { name: 'Back to conversations' }).click()
    await bob.getByRole('button', { name: /Alice/ }).click()
    await expect(bob.getByText(directMessage, { exact: true })).toBeVisible()
    await expect(
      bob.getByRole('button', { name: 'Chat', exact: true, includeHidden: true }),
    ).not.toContainText('1')
    await carol.getByRole('button', { name: /^Chat/ }).click()
    await expect(carol.getByText(directMessage, { exact: true })).toHaveCount(0)

    expect(errors).toEqual([])
  } catch (error) {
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
