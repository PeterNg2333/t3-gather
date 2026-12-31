import { expect, type Locator, type Page } from '@playwright/test'

const dismissFarmSummary = async (page: Page): Promise<void> => {
  await expect(page.getByRole('group', { name: /^(Farm interface|農場介面)$/ })).toHaveAttribute(
    'aria-busy',
    'false',
  )
  const summary = page.getByRole('dialog', { name: /^(While you were away|你離開之後)$/ })
  if (await summary.isVisible())
    await summary.getByRole('button', { name: /^(Start farming|開始種田)$/ }).click()
}

const openFarm = async (page: Page, options: { readSummary?: boolean } = {}): Promise<void> => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Games', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Farm', exact: true }).click()
  if (options.readSummary !== false) await dismissFarmSummary(page)
}

const unobstructedCentre = (animal: Locator): Promise<{ x: number; y: number } | null> =>
  animal.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    const x = bounds.left + bounds.width / 2
    const y = bounds.top + bounds.height / 2
    const margin = Math.min(4, bounds.width / 4, bounds.height / 4)
    const points: [number, number][] = [
      [x, y],
      [x - margin, y],
      [x + margin, y],
      [x, y - margin],
      [x, y + margin],
    ]
    const clear = points.every(([px, py]) => element.contains(document.elementFromPoint(px, py)))
    return clear ? { x, y } : null
  })

const pointAtRoamingAnimal = async (animal: Locator): Promise<void> => {
  const { mouse } = animal.page()
  await expect(async () => {
    const point = await unobstructedCentre(animal)
    expect(point, 'the animal centre is behind another animal').not.toBeNull()
    await mouse.move(point!.x, point!.y)
    const hovered = await animal.evaluate(
      (element, { x, y }) =>
        element.matches(':hover') && element.contains(document.elementFromPoint(x, y)),
      point!,
    )
    expect(hovered).toBe(true)
  }).toPass({ timeout: 30_000, intervals: [50] })
}

const isAnimalSelected = async (animal: Locator, attr: string): Promise<boolean> => {
  try {
    await expect(animal).toHaveAttribute(attr, 'true', { timeout: 400 })
    return true
  } catch {
    return false
  }
}

const clickRoamingAnimal = async (animal: Locator): Promise<void> => {
  const page = animal.page()
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  const attr = (await animal.getAttribute('data-species')) ? 'data-selected' : 'aria-pressed'
  await expect(async () => {
    await pointAtRoamingAnimal(animal)
    await page.mouse.down()
    await page.mouse.up()
    if (await isAnimalSelected(animal, attr)) return
    const dialog = farm.getByRole('dialog')
    if (await dialog.isVisible()) {
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }
    throw new Error('roaming animal click was intercepted by a passing target')
  }).toPass({ timeout: 30_000, intervals: [100] })
}

export { clickRoamingAnimal, dismissFarmSummary, openFarm, pointAtRoamingAnimal }
