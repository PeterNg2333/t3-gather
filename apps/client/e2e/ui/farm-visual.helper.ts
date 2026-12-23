import { expect, type Locator, type Page } from '@playwright/test'
import { clickRoamingAnimal } from '#e2e/support/farm.ts'

const contained = async (child: Locator, parent: Locator): Promise<void> => {
  const a = await child.boundingBox()
  const b = await parent.boundingBox()
  expect(a).not.toBeNull()
  expect(b).not.toBeNull()
  expect(a!.x).toBeGreaterThanOrEqual(b!.x - 1)
  expect(a!.y).toBeGreaterThanOrEqual(b!.y - 1)
  expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x + b!.width + 1)
  expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y + b!.height + 1)
}
const productionLayout = async (farm: Locator, selector: string): Promise<void> => {
  const canvas = farm.locator('.farm-canvas')
  for (const button of await farm.locator(selector).all()) {
    if (await button.evaluate((element) => element.closest('.farm-more-content') !== null)) continue
    await contained(button, canvas)
    const movingAnimal = (await button.getAttribute('data-species')) !== null
    if (!movingAnimal && (await button.isEnabled())) await button.click({ trial: true })
  }
  const more = farm.locator('.farm-scene-rail .farm-more-tools')
  if (await more.count()) {
    const toggle = more.locator('summary')
    await contained(toggle, canvas)
    await toggle.click()
    await expect(more).toHaveAttribute('open', '')
    for (const button of await more.getByRole('button').all()) {
      await contained(button, canvas)
      if (await button.isEnabled()) await button.click({ trial: true })
    }
    await toggle.click()
    await expect(more).not.toHaveAttribute('open', '')
  }
}
const contextLayout = async (panel: Locator, farm: Locator): Promise<void> => {
  await expect(farm.locator('.farm-friend-rail')).toBeHidden()
  await contained(panel, farm.locator('.farm-canvas'))
  expect(await panel.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  const physicalFont = await panel.evaluate((element) => {
    const css = getComputedStyle(element)
    return (
      (parseFloat(css.fontSize) * element.getBoundingClientRect().width) / parseFloat(css.width)
    )
  })
  expect(physicalFont).toBeGreaterThanOrEqual(15.9)
}
const captureFarmScenes = async (
  page: Page,
  language: 'en' | 'tc',
  viewport: 'desktop' | 'preview',
): Promise<void> => {
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  const tc = language === 'tc'
  const name = (en: string, chinese: string) => (tc ? chinese : en)
  const screenshot = async (scene: string) => {
    await expect
      .poll(() =>
        farm
          .locator('img')
          .evaluateAll((nodes) =>
            nodes.every(
              (node) => node instanceof HTMLImageElement && node.complete && node.naturalWidth > 0,
            ),
          ),
      )
      .toBe(true)
    await page.screenshot({
      path: `../../output/playwright/cp5-${language}-${viewport}-${scene}.png`,
    })
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await screenshot('farm')
  await farm.getByRole('button', { name: name('Pasture', '牧場'), exact: true }).click()
  await expect(farm.locator('.farm-world-animal[data-species]')).toHaveCount(12)
  await productionLayout(
    farm,
    '.farm-world-animal, .farm-enclosure-badge, .farm-trough, .farm-scene-rail button',
  )
  await screenshot('pasture')
  await clickRoamingAnimal(farm.locator('.farm-world-animal[data-species="cow"]'))
  const cow = farm.getByRole('dialog', { name: name('Dairy cow', '乳牛'), exact: true })
  await contextLayout(cow, farm)
  const collect = cow.getByRole('button', {
    name: name('Collect produce', '收集產物'),
    exact: true,
  })
  await collect.scrollIntoViewIfNeeded()
  await contained(collect, cow)
  await screenshot('pasture-care')
  await page.keyboard.press('Escape')
  await expect(farm.locator('.farm-world-animal[data-species="cow"]')).toBeFocused()
  await farm.getByRole('button', { name: name('Workshop', '加工坊'), exact: true }).click()
  await productionLayout(farm, '.farm-world-machine, .farm-orders-toggle, .farm-scene-rail button')
  const ordersBounds = (await farm.locator('.farm-orders-toggle').boundingBox())!
  const friendsBounds = (await farm.locator('.farm-friend-rail').boundingBox())!
  expect(ordersBounds.x + ordersBounds.width).toBeLessThanOrEqual(friendsBounds.x)
  await screenshot('workshop')
  await farm.locator('.farm-world-machine[data-machine="5"]').click()
  const machine = farm.getByRole('dialog', { name: name('Machine 6', '機台 6'), exact: true })
  await contextLayout(machine, farm)
  for (const [tab, count, label] of [
    [name('Items', '加工道具'), 4, 'items'],
    [name('Seeds', '合成種子'), 5, 'seeds'],
    [name('Goods', '加工成品'), 11, 'goods'],
  ] as const) {
    await machine.getByRole('button', { name: tab, exact: true }).click()
    await expect(machine.locator('.farm-recipe-choice')).toHaveCount(count)
    await screenshot(`recipes-${label}`)
  }
  await machine.getByRole('button', { name: name('Close', '關閉'), exact: true }).click()
  await farm.locator('.farm-orders-toggle').click()
  const orders = farm.getByRole('dialog', { name: name('Hot orders', '熱訂清單'), exact: true })
  await contextLayout(orders, farm)
  await expect(orders.locator('.farm-order')).toHaveCount(3)
  await screenshot('orders')
  await orders.getByRole('button', { name: name('Close', '關閉'), exact: true }).click()
  await farm.getByRole('button', { name: name('Back to Farm', '返回農場'), exact: true }).click()
  await farm.getByRole('button', { name: name('Fishing pond', '釣魚池塘'), exact: true }).click()
  const pond = farm.getByRole('dialog', { name: name('Fishing pond', '釣魚池塘'), exact: true })
  await expect(pond.locator('.farm-pond-swimmer[data-state="ready"]')).toHaveCount(6)
  for (const label of await pond.locator('.farm-pond-fish-status').all()) {
    await label.scrollIntoViewIfNeeded()
    const corners = await label.evaluate((element) => {
      const fish = element.closest('.farm-pond-fish')
      const box = element.getBoundingClientRect()
      return [
        [box.left + 2, box.top + 2],
        [box.right - 2, box.top + 2],
        [box.left + 2, box.bottom - 2],
        [box.right - 2, box.bottom - 2],
      ].map(([x, y]) => fish?.contains(document.elementFromPoint(x, y)) === true)
    })
    expect(corners).toEqual([true, true, true, true])
  }
  await contained(pond, farm)
  expect(await pond.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await screenshot('pond')
  await pond.getByRole('button', { name: name('Close', '關閉'), exact: true }).click()
  await farm
    .getByRole('button', { name: name('Show or hide friends', '展開或收起好友'), exact: true })
    .click()
  await contained(farm.locator('.farm-friend-rail'), farm.locator('.farm-canvas'))
  const rail = (await farm.locator('.farm-friend-rail').boundingBox())!
  const dock = (await farm.locator('.farm-bottom-tools').boundingBox())!
  expect(rail.y + rail.height).toBeLessThanOrEqual(dock.y)
  await screenshot('friends')
}
export { contained, productionLayout, captureFarmScenes }
