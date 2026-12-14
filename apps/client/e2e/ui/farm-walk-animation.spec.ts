import { resolve } from 'node:path'
import { signInAs } from '#e2e/support/auth.ts'
import { openFarm } from '#e2e/support/farm.ts'
import { farmFixture, populateFarm } from '#e2e/support/farm-fixture.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test.use({ video: { mode: 'on', size: { width: 1280, height: 800 } } })

test('all twelve animals have eight distinct bitmap leg poses and play them while walking', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await signInAs(page, 'heidi')
  await openFarm(page)
  const fixture = await farmFixture(request, 'Heidi')
  const video = page.video()
  try {
    await fixture.update(populateFarm)
    const farm = page.getByRole('region', { name: 'Farm', exact: true })
    await expect(farm.getByLabel('Coins: 1000000', { exact: true })).toBeVisible()
    await farm.getByRole('button', { name: 'Pasture', exact: true }).click()
    const animals = farm.locator('.farm-world-animal[data-species]')
    await expect(animals).toHaveCount(12)
    const poses = await animals.evaluateAll(async (buttons) => {
      const result: {
        species: string
        frames: number
        legPoses: number
        minimumInk: number
        borderInk: number
        actionFrames: number
        actionPoses: number
        actionBorderInk: number
        actionMinimumClearRatio: number
      }[] = []
      for (const button of buttons) {
        const image = button.querySelector('.farm-animal-sprite > img')
        if (!(image instanceof HTMLImageElement)) throw new Error('Missing animal bitmap strip')
        await image.decode()
        const cell = image.naturalHeight
        const frames = image.naturalWidth / cell
        const canvas = document.createElement('canvas')
        canvas.width = 128
        canvas.height = 128
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Canvas context unavailable')
        const hashes = new Set<number>()
        let minimumInk = Infinity
        let borderInk = 0
        for (let frame = 0; frame < frames; frame++) {
          context.clearRect(0, 0, 128, 128)
          context.drawImage(image, frame * cell, 0, cell, cell, 0, 0, 128, 128)
          const pixels = context.getImageData(0, 72, 128, 56).data
          const whole = context.getImageData(0, 0, 128, 128).data
          for (let y = 0; y < 128; y++) {
            for (let x = 0; x < 128; x++) {
              if ((x < 3 || x >= 125 || y < 3 || y >= 125) && whole[(y * 128 + x) * 4 + 3] > 64) {
                borderInk++
              }
            }
          }
          let hash = 2166136261
          let ink = 0
          for (let index = 0; index < pixels.length; index++) {
            hash = Math.imul(hash ^ pixels[index], 16777619) >>> 0
            if (index % 4 === 3 && pixels[index] > 64) ink++
          }
          hashes.add(hash)
          minimumInk = Math.min(minimumInk, ink)
        }
        const actions = button.querySelector('[data-animal-sheet="action"]')
        if (!(actions instanceof HTMLImageElement)) throw new Error('Missing animal action poses')
        await actions.decode()
        const actionFrames = actions.naturalWidth / actions.naturalHeight
        const actionHashes = new Set<number>()
        let actionBorderInk = 0
        let actionMinimumClearRatio = 1
        for (let frame = 0; frame < actionFrames; frame++) {
          context.clearRect(0, 0, 128, 128)
          context.drawImage(
            actions,
            frame * actions.naturalHeight,
            0,
            actions.naturalHeight,
            actions.naturalHeight,
            0,
            0,
            128,
            128,
          )
          const pixels = context.getImageData(0, 0, 128, 128).data
          let hash = 2166136261
          let clearPixels = 0
          for (let index = 0; index < pixels.length; index++) {
            hash = Math.imul(hash ^ pixels[index], 16777619) >>> 0
            if (index % 4 === 3 && pixels[index] < 16) clearPixels++
          }
          actionMinimumClearRatio = Math.min(actionMinimumClearRatio, clearPixels / (128 * 128))
          actionHashes.add(hash)
          for (let y = 0; y < 128; y++)
            for (let x = 0; x < 128; x++)
              if ((x < 3 || x >= 125 || y < 3 || y >= 125) && pixels[(y * 128 + x) * 4 + 3] > 64)
                actionBorderInk++
        }
        result.push({
          species: button.getAttribute('data-species') ?? '',
          frames,
          legPoses: hashes.size,
          minimumInk,
          borderInk,
          actionFrames,
          actionPoses: actionHashes.size,
          actionBorderInk,
          actionMinimumClearRatio,
        })
      }
      return result
    })
    for (const pose of poses) {
      expect(pose.frames, pose.species).toBe(8)
      expect(pose.legPoses, `${pose.species} lower-body poses`).toBe(8)
      expect(pose.minimumInk, `${pose.species} has no empty walk frames`).toBeGreaterThan(100)
      expect(pose.borderInk, `${pose.species} frames retain transparent outer margins`).toBe(0)
      expect(pose.actionFrames, `${pose.species} action atlas`).toBe(4)
      expect(pose.actionPoses, `${pose.species} genuinely different action poses`).toBe(4)
      expect(pose.actionBorderInk, `${pose.species} action margins`).toBe(0)
      expect(pose.actionMinimumClearRatio, `${pose.species} has no paper matte`).toBeGreaterThan(
        0.45,
      )
    }
    await page.mouse.move(1, 1)
    const cow = farm.locator('.farm-world-animal[data-species="cow"]')
    const positions = await cow.evaluate(
      (element) =>
        new Promise<string[]>((resolve) => {
          const bitmap = element.querySelector('.farm-animal-sprite > img')
          if (!bitmap) throw new Error('Missing live animal bitmap')
          const frames = new Map<string, string>()
          const sample = () => {
            const frame = element.getAttribute('data-frame')
            if (element.getAttribute('data-animation-state') === 'walk' && frame !== null) {
              frames.set(frame, getComputedStyle(bitmap).transform)
            }
            if (frames.size === 8) finish()
          }
          const finish = () => {
            observer.disconnect()
            clearTimeout(timeout)
            resolve([...frames.values()])
          }
          const observer = new MutationObserver(sample)
          const timeout = setTimeout(finish, 16_000)
          observer.observe(element, {
            attributes: true,
            attributeFilter: ['data-frame', 'data-animation-state'],
          })
          sample()
        }),
    )
    expect(positions).toHaveLength(8)
    expect(new Set(positions).size).toBe(8)
    console.log(
      `Verified ${poses.length} bitmap sheets with eight leg poses and eight live cow frames`,
    )
    await page.screenshot({ path: '../../output/playwright/farm-walk-eight-frames.png' })
    await cow.hover()
    await expect(cow).toHaveAttribute('data-animation-state', 'paused')
    const frozenFrame = await cow.getAttribute('data-frame')
    const frozenPosition = await cow.boundingBox()
    await page.waitForTimeout(350)
    expect(await cow.getAttribute('data-frame')).toBe(frozenFrame)
    expect(await cow.boundingBox()).toEqual(frozenPosition)
    await cow.click()
    const care = farm.getByRole('dialog', { name: 'Dairy cow', exact: true })
    await expect(care).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(cow).toBeFocused()
    await page.mouse.move(1, 1)
    await expect(cow).not.toHaveAttribute('data-animation-state', 'paused')
    await expect(cow).toBeFocused()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(cow).not.toHaveAttribute('data-animation-state', 'paused')
    const reducedFrames = await cow.evaluate(
      (element) =>
        new Promise<number>((resolve) => {
          const seen = new Set<string>()
          const sample = () => {
            const frame = element.getAttribute('data-frame')
            if (frame !== null) seen.add(frame)
            if (seen.size >= 3) finish()
          }
          const finish = () => {
            observer.disconnect()
            clearTimeout(timeout)
            resolve(seen.size)
          }
          const observer = new MutationObserver(sample)
          const timeout = setTimeout(finish, 12_000)
          observer.observe(element, { attributes: true, attributeFilter: ['data-frame'] })
          sample()
        }),
    )
    expect(reducedFrames).toBeGreaterThanOrEqual(3)
  } finally {
    await page.close()
    if (video) await video.saveAs(resolve(process.cwd(), '../../output/playwright/farm-walk.webm'))
    await fixture.restore()
  }
})
