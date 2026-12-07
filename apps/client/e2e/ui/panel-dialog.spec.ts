import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

const PANELS = ['People', 'Link to T3'] as const

for (const label of PANELS) {
  test(`${label} opens as a bounded dialog and closes with X, Escape, and backdrop`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 480, height: 320 })
    await signInAs(page, 'alice')
    const floor = page.getByLabel('Office floor', { exact: true })
    await expect(floor).toHaveAttribute('data-player-x', /\d/)
    await page.getByRole('button', { name: /^Chat/ }).click()
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('')
    const canvas = page.getByRole('main', { name: 'Office', includeHidden: true }).locator('canvas')
    const originalBounds = await canvas.boundingBox()
    const position = await floor.getAttribute('data-player-x')
    const trigger = page.getByRole('button', { name: new RegExp(`^${label}`), includeHidden: true })
    const menu = page.getByRole('button', { name: 'Gather menu' })
    const dialog = page.getByRole('dialog', { name: label, exact: true })

    await menu.click()
    await trigger.click()
    await expect(dialog).toBeVisible()
    const bounds = await dialog.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.x).toBeGreaterThanOrEqual(8)
    expect(bounds!.y).toBeGreaterThanOrEqual(8)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(472)
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(312)
    expect(await canvas.boundingBox()).toEqual(originalBounds)
    await expect(page.locator('aside')).toHaveCount(0)

    await dialog.getByRole('heading', { name: label, exact: true }).first().click()
    await expect(dialog).toBeVisible()
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Input stays available')
    await expect(dialog).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeFocused()
    await page.keyboard.down('ArrowRight')
    await page.waitForTimeout(250)
    await page.keyboard.up('ArrowRight')
    await expect(floor).toHaveAttribute('data-player-x', position!)

    await dialog.getByRole('button', { name: `Close ${label}`, exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toHaveAttribute('aria-pressed', 'false')

    await menu.click()
    await trigger.click()
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(menu).toBeFocused()

    await menu.click()
    await trigger.click()
    await expect(dialog).toBeVisible()
    await page.mouse.click(2, 2)
    await expect(dialog).toHaveCount(0)
    expect(await canvas.boundingBox()).toEqual(originalBounds)
  })
}

test('the sign-in card fits a small preview with no secondary prose', async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.goto('/')
  const title = page.getByRole('heading', { name: 'T3 Gather', exact: true })
  const signIn = page.getByRole('button', { name: 'Sign in with Google', exact: true })
  await expect(title).toBeVisible()
  await expect(signIn).toBeVisible()
  await expect(page.getByRole('img', { name: 'Emulator mode', exact: true })).toBeVisible()
  await expect(page.getByRole('main').locator('p')).toHaveCount(0)
  const buttonBounds = await signIn.boundingBox()
  expect(buttonBounds!.y + buttonBounds!.height).toBeLessThanOrEqual(304)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

test('a 640 by 480 preview keeps the close button visible while panel contents scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 480 })
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Gather menu' }).click()
  await page.getByRole('button', { name: 'People', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'People', exact: true })
  const close = dialog.getByRole('button', { name: 'Close People', exact: true })
  await expect(close).toBeVisible()
  const bounds = await dialog.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(8)
  expect(bounds!.y).toBeGreaterThanOrEqual(8)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(632)
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(472)
  await dialog.evaluate((element) => {
    const scrollable = Array.from(element.querySelectorAll<HTMLElement>('*')).find(
      (node) => node.scrollHeight > node.clientHeight,
    )
    if (scrollable) scrollable.scrollTop = scrollable.scrollHeight
  })
  await expect(close).toBeVisible()
  await close.click()
  await expect(dialog).toHaveCount(0)
})
