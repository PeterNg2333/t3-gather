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

const pointAtRoamingAnimal = async (animal: Locator): Promise<void> => {
  const { mouse } = animal.page()
  await expect(async () => {
    const point = await animal.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const x = bounds.left + bounds.width / 2
      const y = bounds.top + bounds.height / 2
      return element.contains(document.elementFromPoint(x, y)) ? { x, y } : null
    })
    expect(point, 'the animal centre is behind another animal').not.toBeNull()
    await mouse.move(point!.x, point!.y)
    expect(await animal.evaluate((element) => element.matches(':hover'))).toBe(true)
  }).toPass({ timeout: 30_000, intervals: [50] })
}

const clickRoamingAnimal = async (animal: Locator): Promise<void> => {
  const { mouse } = animal.page()
  await pointAtRoamingAnimal(animal)
  await mouse.down()
  await mouse.up()
}

export { clickRoamingAnimal, dismissFarmSummary, openFarm, pointAtRoamingAnimal }
