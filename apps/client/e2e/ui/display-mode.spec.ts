import type { Locator, Page } from '@playwright/test'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

type Bounds = { x: number; y: number; width: number; height: number }

const expectInside = async (element: Locator, area: Bounds): Promise<void> => {
  await expect
    .poll(
      async () => {
        const box = await element.boundingBox()
        return (
          box !== null &&
          box.width > 0 &&
          box.height > 0 &&
          box.x >= area.x - 1 &&
          box.y >= area.y - 1 &&
          box.x + box.width <= area.x + area.width + 1 &&
          box.y + box.height <= area.y + area.height + 1
        )
      },
      { message: `${element} fits its visible content area` },
    )
    .toBe(true)
}

const expectUsable = async (control: Locator, area: Bounds): Promise<void> => {
  await expectInside(control, area)
  await expect
    .poll(
      () =>
        control.evaluate((element) => {
          const box = element.getBoundingClientRect()
          const centerX = box.left + box.width / 2
          const centerY = box.top + box.height / 2
          return [
            [centerX, centerY],
            [box.left + 2, centerY],
            [box.right - 2, centerY],
            [centerX, box.top + 2],
            [centerX, box.bottom - 2],
          ].every(([x, y]) => element.contains(document.elementFromPoint(x!, y!)))
        }),
      { message: `${control} receives input throughout its visible target` },
    )
    .toBe(true)
}

const expectLandscape = async (page: Page, area: Bounds): Promise<Bounds> => {
  const frame = page.getByRole('region', { name: 'Gather landscape', exact: true })
  await expectInside(frame, area)
  await expect
    .poll(async () => {
      const box = (await frame.boundingBox())!
      return Math.abs(box.width / box.height - 16 / 9)
    })
    .toBeLessThan(0.001)
  const box = (await frame.boundingBox())!
  expect(Math.abs(box.x + box.width / 2 - area.width / 2)).toBeLessThan(1)
  expect(Math.abs(box.y + box.height / 2 - area.height / 2)).toBeLessThan(1)
  expect(
    Math.min(Math.abs(box.width - area.width), Math.abs(box.height - area.height)),
  ).toBeLessThan(1)
  return box
}

for (const viewport of [
  { width: 900, height: 500 },
  { width: 1280, height: 800 },
  { width: 320, height: 568 },
]) {
  for (const preview of [false, true]) {
    const mode = preview ? 'preview' : 'webpage'
    test(`${mode} keeps the lobby, dialogs and Farm usable at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      test.setTimeout(120_000)
      await page.setViewportSize(viewport)
      await page.goto(preview ? '/?display=preview' : '/')
      await signInAs(page, 'frank')
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByRole('button', { name: 'Update log', exact: true }).click()
      const area = {
        x: 0,
        y: 0,
        width: viewport.width,
        height: viewport.height - (preview ? Math.max(56, viewport.height * 0.18) : 0),
      }
      const log = page.getByRole('dialog', { name: 'Update log', exact: true })
      await expect(log).toBeVisible()
      await expectInside(log, area)
      await expectUsable(log.getByRole('button', { name: 'Close Update log', exact: true }), area)
      const markRead = log.getByRole('button', { name: 'Got it', exact: true })
      await markRead.scrollIntoViewIfNeeded()
      await expectUsable(markRead, area)
      await markRead.click()
      await expect(log).toHaveCount(0)
      const frame = await expectLandscape(page, area)
      const map = page.getByRole('application', { name: 'Office map', exact: true })
      const bar = page.getByRole('region', { name: 'Gather bar', exact: true })
      await expectInside(map, frame)
      await expectInside(bar, frame)
      await expect
        .poll(() =>
          map.evaluate((element) => {
            const canvas = element as HTMLCanvasElement
            const bounds = element.getBoundingClientRect()
            return Math.abs(canvas.width - bounds.width) + Math.abs(canvas.height - bounds.height)
          }),
        )
        .toBeLessThan(2)
      const mapBounds = (await map.boundingBox())!
      const barBounds = (await bar.boundingBox())!
      expect(Math.abs(mapBounds.y + mapBounds.height - frame.y - frame.height)).toBeLessThan(1.5)
      expect(barBounds.y + barBounds.height).toBeLessThan(mapBounds.y + mapBounds.height)
      expect(barBounds.x).toBeGreaterThan(mapBounds.x)
      expect(barBounds.x + barBounds.width).toBeLessThan(mapBounds.x + mapBounds.width)
      const message = page.getByRole('textbox', { name: 'Message', exact: true })
      const send = page.getByRole('button', { name: 'Send message', exact: true })
      const settings = page.getByRole('button', { name: 'Settings', exact: true })
      for (const control of [message, send, settings]) await expectUsable(control, frame)
      await message.click()
      await expect(message).toBeFocused()
      await message.fill('@')
      const everyone = page.getByRole('option', { name: /@All/ })
      await expectUsable(everyone, area)
      await everyone.click()
      await message.fill('Display mode draft')
      await send.click({ trial: true })
      const toolbar = page.getByRole('region', { name: 'Office controls' })
      const bottom = (await toolbar.boundingBox())!.height
      await map.click({ position: { x: 3, y: bottom + 3 } })
      await expect(page.getByRole('complementary', { name: 'Conversation preview' })).toHaveCount(0)
      await expect(message).not.toBeFocused()
      await settings.click()
      const menu = page.getByRole('navigation', { name: 'Settings', exact: true })
      await expectInside(menu, area)
      const lastSetting = menu.getByRole('button', { name: 'Sign out', exact: true })
      await lastSetting.scrollIntoViewIfNeeded()
      await expectUsable(lastSetting, area)
      await lastSetting.click({ trial: true })
      const modeToggle = menu.getByRole('button', { name: 'Preview mode', exact: true })
      await modeToggle.scrollIntoViewIfNeeded()
      await expectUsable(modeToggle, area)
      await expect(modeToggle).toHaveAttribute('aria-pressed', String(preview))
      await settings.click()

      await openFarm(page)
      const farm = page.getByRole('region', { name: 'Farm', exact: true })
      await expect(bar).toHaveCount(0)
      await expect(message).toHaveCount(0)
      await expectInside(farm, frame)
      const scene = farm.locator('.farm-scene-canvas canvas')
      const hud = farm.locator('.farm-canvas')
      await expect(scene).toHaveAttribute('width', '1280')
      await expect(scene).toHaveAttribute('height', '720')
      await expectInside(scene, frame)
      await expectInside(hud, frame)
      await expect
        .poll(async () => {
          const a = (await scene.boundingBox())!
          const b = (await hud.boundingBox())!
          return (
            Math.abs(a.x - b.x) +
            Math.abs(a.y - b.y) +
            Math.abs(a.width - b.width) +
            Math.abs(a.height - b.height)
          )
        })
        .toBeLessThan(1)
      const hudBounds = (await hud.boundingBox())!
      expect(hudBounds.width / hudBounds.height).toBeCloseTo(16 / 9, 3)
      const tools = farm.locator('.farm-bottom-tools')
      await expect(tools.getByRole('button')).toHaveCount(9)
      for (const name of [
        'Shovel',
        'Backpack',
        'Water',
        'Spray',
        'Weed',
        'Harvest',
        'Harvest all',
        'Warehouse',
        'Toolbox',
      ]) {
        const tool = tools.getByRole('button', { name, exact: true })
        await tool.scrollIntoViewIfNeeded()
        await expectUsable(tool, hudBounds)
      }
      const backpack = tools.getByRole('button', { name: 'Backpack', exact: true })
      await backpack.scrollIntoViewIfNeeded()
      await backpack.click()
      const seeds = farm.getByRole('dialog', { name: 'Choose a seed', exact: true })
      await expectInside(seeds, area)
      if (viewport.width === 320) {
        await expect
          .poll(async () => (await seeds.boundingBox())!.height)
          .toBeGreaterThan(frame.height)
      }
      const firstSeed = seeds.locator('.farm-market-select').first()
      await expectUsable(firstSeed, area)
      const closeSeeds = seeds.getByRole('button', { name: 'Close', exact: true })
      await expectUsable(closeSeeds, area)
      await closeSeeds.click()
      const friends = farm.getByRole('button', { name: 'Show or hide friends', exact: true })
      await expectUsable(friends, hudBounds)
      await expect(friends).toHaveAttribute('aria-expanded', 'false')
      await friends.click()
      await expect(friends).toHaveAttribute('aria-expanded', 'true')
      const rail = farm.getByRole('complementary', { name: 'Friends quick bar', exact: true })
      await expectInside(rail, hudBounds)
      const allFriends = rail.getByRole('button', { name: 'All friends', exact: true })
      await allFriends.scrollIntoViewIfNeeded()
      await expectUsable(allFriends, hudBounds)
      await allFriends.click()
      const friendsDialog = farm.getByRole('dialog', { name: 'Friends', exact: true })
      await expect(friendsDialog).toBeVisible()
      await expectInside(friendsDialog, area)
      const closeFriends = friendsDialog.getByRole('button', { name: 'Close', exact: true })
      await expectUsable(closeFriends, area)
      await closeFriends.click()
      const exit = farm.getByRole('button', { name: 'Exit game', exact: true })
      await expectUsable(exit, frame)
      await exit.click()
      await expectUsable(message, frame)
      await expect(page.getByRole('region', { name: 'Farm', exact: true })).toHaveCount(0)
      await expect(settings).toHaveAttribute('aria-expanded', 'false')
      await settings.click()
      await expectInside(menu, area)
      await expectUsable(settings, frame)
      await menu.getByRole('button', { name: 'People', exact: true }).click()
      const people = page.getByRole('dialog', { name: 'People', exact: true })
      await expectInside(people, frame)
      await expect
        .poll(async () => {
          const panel = (await people.boundingBox())!
          const chat = (await bar.boundingBox())!
          return panel.y + panel.height <= chat.y
        })
        .toBe(true)
      await message.fill('Draft while People is open')
      await expectUsable(send, frame)
      await send.click({ trial: true })
      await people.getByRole('button', { name: 'Close People', exact: true }).click()
    })
  }
}

test('compact Preview keeps Animal market and feeding controls above the reserved strip', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 320 })
  await page.goto('/?display=preview')
  await signInAs(page, 'grace')
  await openFarm(page)
  const farm = page.getByRole('region', { name: 'Farm', exact: true })
  const area = { x: 0, y: 0, width: 390, height: 320 * 0.82 }
  await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
  await farm.getByRole('button', { name: 'Animal market', exact: true }).click()
  const shop = farm.getByRole('dialog', { name: 'Animal market', exact: true })
  await expectInside(shop, area)
  const hen = shop.getByRole('button', { name: 'Hen', exact: true })
  await expectUsable(hen, area)
  await hen.click()
  const cancel = shop.getByRole('button', { name: 'Cancel', exact: true })
  await expectUsable(shop.getByRole('button', { name: 'Buy', exact: true }), area)
  await expectUsable(cancel, area)
  await cancel.click()
  await page.keyboard.press('Escape')
  await expect(shop).toBeHidden()
  await farm.locator('.farm-trough').click()
  const feed = farm.getByRole('dialog', { name: 'Add fodder', exact: true })
  await expectInside(feed, area)
  const close = feed.getByRole('button', { name: 'Close', exact: true })
  await expectUsable(close, area)
  await close.click()
  await expect(feed).toBeHidden()
})

test('Settings switches display modes and the URL restores each mode after reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInAs(page, 'frank')
  for (const preview of [true, false]) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const toggle = page.getByRole('button', { name: 'Preview mode', exact: true })
    await expect(toggle).toHaveAttribute('aria-pressed', String(!preview))
    await toggle.click()
    await expect(page).toHaveURL(preview ? /[?&]display=preview(?:&|$)/ : /^http:\/\/[^/]+\/$/)
    const area = { x: 0, y: 0, width: 1280, height: preview ? 656 : 800 }
    const beforeReload = await expectLandscape(page, area)
    await page.reload()
    const afterReload = await expectLandscape(page, area)
    expect(afterReload).toEqual(beforeReload)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(toggle).toHaveAttribute('aria-pressed', String(preview))
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
  }
})

test('Settings Reset all cache clears stale local caches and reloads while staying signed in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await signInAs(page, 'frank')
  await page.evaluate(async () => {
    window.localStorage.setItem('firebase:previous_websocket_failure', 'true')
    window.localStorage.setItem('t3-gather:cache-probe', 'stale')
    window.sessionStorage.setItem('t3-gather:session-probe', 'stale')
    if ('caches' in window) {
      const cache = await window.caches.open('t3-gather-probe-cache')
      await cache.put('/probe', new Response('stale'))
    }
  })
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const reset = page.getByRole('button', { name: 'Reset all cache', exact: true })
  await reset.scrollIntoViewIfNeeded()
  await expect(reset).toBeVisible()
  await Promise.all([page.waitForNavigation(), reset.click()])
  await expect(page.getByRole('application', { name: 'Office map', exact: true })).toBeVisible()
  const remaining = await page.evaluate(async () => ({
    wsFailure: window.localStorage.getItem('firebase:previous_websocket_failure'),
    localProbe: window.localStorage.getItem('t3-gather:cache-probe'),
    sessionProbe: window.sessionStorage.getItem('t3-gather:session-probe'),
    cacheKeys: 'caches' in window ? await window.caches.keys() : [],
  }))
  expect(remaining).toEqual({
    wsFailure: null,
    localProbe: null,
    sessionProbe: null,
    cacheKeys: [],
  })
})
