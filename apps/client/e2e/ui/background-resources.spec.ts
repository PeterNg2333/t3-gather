import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { farmFixture } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('visible idle freezes GPU drawing after 360 seconds and input resumes the existing canvas', async ({
  page,
}) => {
  await page.addInitScript(() => {
    let draws = 0
    for (const Context of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const drawElements = Context.prototype.drawElements
      const drawArrays = Context.prototype.drawArrays
      Context.prototype.drawElements = function (...args) {
        draws += 1
        return drawElements.apply(this, args)
      }
      Context.prototype.drawArrays = function (...args) {
        draws += 1
        return drawArrays.apply(this, args)
      }
    }
    document.addEventListener('test:sample-draws', () => {
      document.documentElement.dataset.testGpuDraws = String(draws)
    })
  })
  await signInAs(page, 'alice')
  await openFarm(page)
  const pixels = page.locator('.farm-scene-canvas canvas')
  await expect(pixels).toBeVisible()
  const original = await pixels.elementHandle()
  const sample = () =>
    page.evaluate(() => {
      document.dispatchEvent(new Event('test:sample-draws'))
      return Number(document.documentElement.dataset.testGpuDraws)
    })
  await page.clock.install()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.clock.runFor(100)
  expect(await sample()).toBeGreaterThan(0)
  await page.clock.fastForward(360_000)
  await expect(page.locator('html')).toHaveAttribute('data-view-activity', 'idle')
  const idle = await sample()
  await page.clock.runFor(1000)
  expect(await sample()).toBe(idle)
  await expect(pixels).toBeVisible()
  await page.mouse.move(250, 250)
  await expect(page.locator('html')).toHaveAttribute('data-view-activity', 'active')
  await page.clock.runFor(100)
  expect(await sample()).toBeGreaterThan(idle)
  expect(await original?.evaluate((canvas) => canvas.isConnected)).toBe(true)
  await original?.dispose()
})

test('hidden scenes release canvases and return without leaving or re-entering the farm', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000)
  await signInAs(page, 'alice')
  await openFarm(page)
  const game = page.getByRole('region', { name: 'Farm', exact: true })
  const pixels = game.locator('.farm-scene-canvas canvas')
  await expect(pixels).toBeVisible()
  const contexts = await page.evaluateHandle(() =>
    Array.from(document.querySelectorAll('canvas')).map(
      (canvas) => canvas.getContext('webgl2') ?? canvas.getContext('webgl'),
    ),
  )
  expect(await contexts.evaluate((values) => values.filter(Boolean).length)).toBeGreaterThan(0)
  const fixture = await farmFixture(request, 'Alice')
  const before = await fixture.read()
  await game.getByRole('button', { name: 'Market', exact: true }).first().click()
  const market = game.getByRole('dialog', { name: 'Market', exact: true })
  await expect(market).toBeVisible()
  await page.clock.install()
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
  await page.evaluate(() => {
    Object.defineProperties(document, {
      hidden: { configurable: true, value: true },
      visibilityState: { configurable: true, value: 'hidden' },
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.fastForward(179_999)
  await expect(pixels).toHaveCount(1)
  await page.clock.fastForward(1)
  await expect(page.locator('canvas')).toHaveCount(0)
  expect(await contexts.evaluate((values) => values.every((gl) => !gl || gl.isContextLost()))).toBe(
    true,
  )
  await contexts.dispose()
  await expect(game).toBeVisible()
  const hidden = await fixture.read()
  expect(hidden.social).toEqual(before.social)
  await fixture.update((farm) => {
    farm.coins = 4321
  })
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.resume()
  await expect(pixels).toBeVisible()
  await expect(market).toBeVisible()
  await market.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(game.getByRole('dialog', { name: /^Plot \d+/ })).toHaveCount(0)
  await expect(game.locator('[aria-label="Coins: 4321"]')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'While you were away', exact: true })).toBeHidden()
  expect((await fixture.read()).social).toEqual(before.social)
  await fixture.restore()
  await game.getByRole('button', { name: 'Exit game', exact: true }).click()
  await expect(
    page.getByRole('main', { name: 'Office', exact: true }).locator('canvas'),
  ).toBeVisible()
})
