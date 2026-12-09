import * as z from 'zod/mini'
import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { emulatorUid, linkWithMockedHelper } from '#e2e/support/fx.ts'
import { officeFloor } from '#e2e/support/lobby.ts'

const picture = {
  size: 8,
  colors: ['#ff0044', '#ffffff'],
  rows: [
    '11111111',
    '12222221',
    '12222221',
    '12222221',
    '12222221',
    '12222221',
    '.122221.',
    '..1111..',
  ],
}
const blank = { ...picture, rows: Array.from({ length: 8 }, () => '........') }
const layer = {
  piece: 'summon',
  anchor: 'caster',
  depth: 'overhead',
  motion: 'static',
  motif: 'none',
  sprite: 'custom2',
  color: 'primary',
  blend: 'normal',
  scale: 2,
  count: 1,
  startMs: 0,
  durationMs: 6000,
  spin: 0,
}
const effect = {
  v: 1,
  kind: 'effect',
  name: 'Drawn Cup',
  durationMs: 10000,
  shake: 0,
  flash: 0,
  palette: { primary: '#ffffff', secondary: '#ffffff', glow: '#ffffff', gradient: 'none' },
  layers: [layer],
  pictures: [blank, picture],
}
const headers = { Authorization: 'Bearer owner' }

test('a drawn effect reaches another browser with pictures only in the lazy body', async ({
  page,
  browser,
  baseURL,
  request,
}, testInfo) => {
  const remoteContext = await browser.newContext({ baseURL })
  const remote = await remoteContext.newPage()
  const remoteErrors: string[] = []
  remote.on('pageerror', (error) => remoteErrors.push(error.message))
  try {
    await signInAs(remote, 'heidi')
    await expect(officeFloor(remote)).toHaveAttribute('data-scene-ready', 'true')
    await linkWithMockedHelper(page, () => effect, 'erin')
    const message = page.getByRole('textbox', { name: 'Message', exact: true })
    await message.fill('/ai draw a coffee cup')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status', { name: 'Command status' })).toContainText(
      "'Drawn Cup' is playing",
    )
    const uid = await emulatorUid(request, 'erin@example.com')
    const port = Number(process.env.VITE_FIREBASE_DATABASE_EMULATOR_PORT ?? 9000)
    const base = `http://127.0.0.1:${port}`
    const query = '?ns=demo-t3-gather-default-rtdb'
    const pointerResponse = await request.get(`${base}/aifx/${uid}.json${query}`, { headers })
    expect(pointerResponse.ok()).toBe(true)
    const pointer: unknown = await pointerResponse.json()
    expect(pointer).toEqual({ t: expect.any(Number), x: expect.any(Number), y: expect.any(Number) })
    const bodyResponse = await request.get(`${base}/aifxBody/${uid}.json${query}`, { headers })
    expect(bodyResponse.ok()).toBe(true)
    const body = z
      .object({
        spec: z.object({
          pictures: z.array(z.unknown()),
          layers: z.array(z.object({ sprite: z.string() })),
        }),
      })
      .parse(await bodyResponse.json())
    expect(body.spec.pictures).toEqual([picture])
    expect(body.spec.layers[0]?.sprite).toBe('custom1')
    await page.screenshot({ path: testInfo.outputPath('picture-caster.png') })
    await remote.screenshot({ path: testInfo.outputPath('picture-teammate.png') })
    expect(remoteErrors).toEqual([])
    await expect
      .poll(
        async () => {
          const response = await request.get(`${base}/aifxBody/${uid}.json${query}`, { headers })
          return response.json()
        },
        { timeout: 15000 },
      )
      .toBeNull()
  } finally {
    await remoteContext.close()
  }
})

test('a drawn skill keeps its picture after Save and reload in a compact browser', async ({
  page,
  request,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 320 })
  const skill = {
    v: 1,
    kind: 'skill',
    name: 'Coffee Lob',
    flavor: 'A small cup with a clear landing.',
    skillKind: 'attack',
    element: 'fire',
    shape: 'single',
    rangeTiles: 1,
    radiusTiles: 0,
    delivery: 'projectile',
    castMs: 100,
    hits: 1,
    tickMs: 300,
    damage: 8,
    status: { type: 'none', magnitude: 0, durationMs: 0 },
    stacking: 'refresh',
    cooldownMs: 4000,
    palette: effect.palette,
    damageText: 'plain',
    statusIcon: 'none',
    shake: 0,
    flash: 0,
    phases: { windup: [], impact: [{ ...layer, durationMs: 1000 }], linger: [] },
    pictures: [blank, picture],
  }
  await linkWithMockedHelper(page, () => skill, 'grace')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await message.fill('/skill throw a coffee cup')
  await page.keyboard.press('Enter')
  const card = page.getByRole('status', { name: 'Command status' })
  await expect(card).toContainText('Coffee Lob')
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('Saved')
  const uid = await emulatorUid(request, 'grace@example.com')
  const port = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
  const url = `http://127.0.0.1:${port}/v1/projects/demo-t3-gather/databases/(default)/documents/skills/${uid}`
  const read = async () => {
    const response = await request.get(url, { headers })
    expect(response.ok()).toBe(true)
    return z
      .object({
        fields: z.object({
          spec: z.object({
            mapValue: z.object({
              fields: z.object({
                pictures: z.object({ stringValue: z.string() }),
                phases: z.object({ stringValue: z.string() }),
              }),
            }),
          }),
        }),
      })
      .parse(await response.json())
  }
  const saved = await read()
  const stored = saved.fields.spec.mapValue.fields
  expect(JSON.parse(stored.pictures.stringValue) as unknown).toEqual([picture])
  expect(JSON.parse(stored.phases.stringValue) as unknown).toMatchObject({
    impact: [{ sprite: 'custom1' }],
  })
  expect(stored.pictures.stringValue.length).toBeLessThanOrEqual(900)
  await page.reload()
  await expect(officeFloor(page)).toHaveAttribute('data-scene-ready', 'true')
  await message.fill('/skill another cup')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('not ready yet')
  expect(await read()).toEqual(saved)
  await page.screenshot({ path: testInfo.outputPath('picture-skill-compact.png') })
})
