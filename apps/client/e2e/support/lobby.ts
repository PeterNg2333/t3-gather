import { expect, type Page } from '@playwright/test'

const officeFloor = (page: Page) => page.getByLabel('Office floor', { exact: true })
const lobbyPosition = async (page: Page, axis: 'x' | 'y'): Promise<number> =>
  Number(await officeFloor(page).getAttribute(`data-player-${axis}`))

const walkLobbyTo = async (page: Page, axis: 'x' | 'y', target: number): Promise<void> => {
  await page.bringToFront()
  await officeFloor(page).locator('canvas').focus()
  const before = await lobbyPosition(page, axis)
  if (Math.abs(before - target) < 0.05) {
    await expect.poll(() => lobbyPosition(page, axis)).toBe(target)
    return
  }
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
          if (!(forward ? current >= target - 0.75 : current <= target + 0.75)) return
          globalThis.dispatchEvent(new globalThis.KeyboardEvent('keyup', { key, bubbles: true }))
          observer.disconnect()
          globalThis.clearTimeout(timeout)
          resolve()
        })
        const timeout = globalThis.setTimeout(() => {
          globalThis.dispatchEvent(new globalThis.KeyboardEvent('keyup', { key, bubbles: true }))
          observer.disconnect()
          reject(
            new Error(
              `Walking ${axis} from ${before} to ${target} stopped at ${element.getAttribute(attribute)}`,
            ),
          )
        }, 30_000)
        observer.observe(element, { attributes: true, attributeFilter: [attribute] })
        globalThis.dispatchEvent(new globalThis.KeyboardEvent('keydown', { key, bubbles: true }))
      }),
    { axis, target, forward, key, before },
  )
  try {
    await stopped
  } finally {
    await page.keyboard.up(key)
  }
  await expect.poll(() => lobbyPosition(page, axis)).toBe(target)
}

const enterArena = async (page: Page): Promise<void> => {
  await walkLobbyTo(page, 'x', 22)
  await walkLobbyTo(page, 'y', 24)
  await walkLobbyTo(page, 'x', 23)
  await walkLobbyTo(page, 'y', 27)
  await expect(officeFloor(page)).toHaveAttribute('data-arena', 'true')
}

const openArtWorkshop = async (page: Page): Promise<void> => {
  await page.bringToFront()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const settings = page.getByRole('navigation', { name: 'Settings', exact: true })
  await expect(settings).toBeVisible()
  const artwork = settings.getByRole('button', { name: 'Scene artwork', exact: true })
  await expect(artwork).toBeEnabled()
  await artwork.click()
  await expect(page.getByRole('dialog', { name: 'Scene artwork', exact: true })).toBeVisible()
}

export { enterArena, officeFloor, lobbyPosition, walkLobbyTo, openArtWorkshop }
