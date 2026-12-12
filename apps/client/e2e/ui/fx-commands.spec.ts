import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'
import { linkWithMockedHelper } from '#e2e/support/fx.ts'

test('an unlinked user typing /ai sees the Link to T3 card, keeps the text, and sends nothing to chat', async ({
  page,
}) => {
  await page.route('http://127.0.0.1:17879/**', (route) => route.abort())
  await signInAs(page, 'alice')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('status', { name: 'Command status' })
  const marker = `fireworks ${Date.now()}`
  await message.fill('/')
  await expect(page.getByRole('complementary', { name: 'Command hints' })).toContainText('/skill')
  await message.fill(`/ai ${marker}`)
  await page.keyboard.press('Enter')
  await expect(card).toContainText('Creating effects needs Link to T3')
  await expect(card).toContainText('Teammates can still see effects without a link')
  await expect(message).toHaveValue(`/ai ${marker}`)
  await card.getByRole('button', { name: 'How to link' }).click()
  await expect(card).toContainText('pnpm t3-link')
  await card.getByRole('button', { name: 'Dismiss' }).click()
  await expect(card).toHaveCount(0)
  await expect(message).toHaveValue(`/ai ${marker}`)
  await expect(page.getByText(marker).and(page.locator(':not(textarea)'))).toHaveCount(0)
})

test('the link card stays usable in a compact viewport and Link now opens the Link to T3 panel', async ({
  page,
}) => {
  await page.route('http://127.0.0.1:17879/**', (route) => route.abort())
  await page.setViewportSize({ width: 390, height: 320 })
  await signInAs(page, 'alice')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await message.fill('/skill golden card storm')
  await page.keyboard.press('Enter')
  const card = page.getByRole('status', { name: 'Command status' })
  const linkNow = card.getByRole('button', { name: 'Link now' })
  await expect(linkNow).toBeVisible()
  const box = (await card.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  await linkNow.click()
  await expect(page.getByRole('region', { name: 'Link to T3' })).toBeVisible()
})

test('empty and over-long commands show guidance instead of posting', async ({ page }) => {
  await signInAs(page, 'alice')
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('status', { name: 'Command status' })
  await message.fill('/ai')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('Add a short description')
  await message.fill(`/ai ${'a'.repeat(281)}`)
  await page.keyboard.press('Enter')
  await expect(card).toContainText('280 characters')
})

const VALID_EFFECT = {
  v: 1,
  kind: 'effect',
  name: 'Aurora Bloom',
  palette: { primary: '#66ffcc', secondary: '#9966ff', glow: '#ffffff', gradient: 'radial' },
  durationMs: 6000,
  shake: 0,
  flash: 0,
  layers: [
    {
      piece: 'magicCircle',
      anchor: 'caster',
      depth: 'ground',
      motion: 'static',
      motif: 'runes',
      sprite: 'none',
      color: 'primary',
      blend: 'add',
      scale: 1.2,
      count: 1,
      startMs: 0,
      durationMs: 5000,
      spin: 0.5,
    },
    {
      piece: 'pillar',
      anchor: 'caster',
      depth: 'body',
      motion: 'rise',
      motif: 'none',
      sprite: 'none',
      color: 'glow',
      blend: 'add',
      scale: 1,
      count: 1,
      startMs: 300,
      durationMs: 4000,
      spin: 0,
    },
  ],
}

test('a linked user turns /ai into an effect, retries once after an invalid reply, and posts nothing to chat', async ({
  page,
}) => {
  const asks: Record<string, unknown>[] = []
  await linkWithMockedHelper(
    page,
    (body) => {
      asks.push(body)
      return asks.length === 1 ? { v: 1, kind: 'effect', layers: 'bad' } : VALID_EFFECT
    },
    'bob',
  )
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('status', { name: 'Command status' })
  const marker = `aurora ${Date.now()}`
  await message.fill(`/ai ${marker}`)
  await page.keyboard.press('Enter')
  await expect(card).toContainText("'Aurora Bloom' is playing")
  expect(asks).toHaveLength(2)
  expect(asks[0]).toMatchObject({ kind: 'effect', prompt: marker, attempt: 1 })
  expect(asks[1]).toMatchObject({ attempt: 2 })
  expect(String(asks[1]!.id)).toBe(`${String(asks[0]!.id)}-2`)
  expect(asks[1]!.repairHints).toEqual(expect.arrayContaining([expect.stringMatching(/^[\w.]+: /)]))
  await expect(message).toHaveValue('')
  await expect(page.getByText(marker).and(page.locator(':not(textarea)'))).toHaveCount(0)
})

test('a helper that needs setup shows a clear error and keeps the prompt for a retry', async ({
  page,
}) => {
  await linkWithMockedHelper(page, () => ({ status: 503 }))
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await message.fill('/ai snowfall')
  await page.keyboard.press('Enter')
  const card = page.getByRole('status', { name: 'Command status' })
  await expect(card).toContainText('T3 is waiting for your answer')
  await expect(message).toHaveValue('/ai snowfall')
  await expect(card.getByRole('button', { name: 'Retry' })).toBeVisible()
  await card.getByRole('button', { name: 'Dismiss' }).click()
  await expect(card).toHaveCount(0)
})

test('after casting, the card shows the effect cooldown and blocks a second request', async ({
  page,
}) => {
  const asks: Record<string, unknown>[] = []
  await linkWithMockedHelper(
    page,
    (body) => {
      asks.push(body)
      return VALID_EFFECT
    },
    'carol',
  )
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('status', { name: 'Command status' })
  await message.fill('/ai first')
  await page.keyboard.press('Enter')
  await expect(card).toContainText("'Aurora Bloom' is playing for everyone")
  await expect(card).toContainText(/Next effect in \d:\d\d/)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await message.fill('/ai second')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('60 second cooldown')
  expect(asks).toHaveLength(1)
})

test('a new /ai effect is saved only to the slot the user picks, survives reload, and replays with key 5 under the shared cooldown', async ({
  page,
}) => {
  const asks: Record<string, unknown>[] = []
  await linkWithMockedHelper(
    page,
    (body) => {
      asks.push(body)
      return VALID_EFFECT
    },
    'alice',
  )
  const slots = page.getByRole('region', { name: 'Saved effects' })
  const effects = page.getByRole('button', { name: 'Effect shortcuts', exact: true })
  const emptySlots = async () => {
    await effects.click()
    await expect(slots.getByRole('button')).toHaveText(['5', '6', '7'])
    for (const key of [5, 6, 7]) {
      await expect(slots.getByRole('button', { name: key + ' Empty effect slot' })).toBeVisible()
    }
    await effects.click()
  }
  await expect(slots).toHaveCount(0)
  await emptySlots()
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('status', { name: 'Command status' })
  await message.fill('/ai northern lights')
  await page.keyboard.press('Enter')
  const choice = card.getByRole('group', { name: 'Save this effect' })
  await expect(choice.getByRole('button')).toHaveText(['Save to 5', 'Save to 6', 'Save to 7'])
  await emptySlots()
  await message.click()
  await choice.getByRole('button', { name: 'Save to 5' }).click()
  await expect(card).toContainText('Saved to slot 5. Press 5 to play it again.')
  await expect(choice).toHaveCount(0)
  const replay = slots.getByRole('button', { name: '5 Replay Aurora Bloom' })
  await effects.click()
  await expect(replay).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
    'data-scene-ready',
    'true',
  )
  await effects.click()
  await expect(replay).toBeVisible()
  await expect(slots.getByRole('button', { name: '6 Empty effect slot' })).toBeVisible()
  await effects.click()
  await page.getByRole('application', { name: 'Office map', exact: true }).click({
    position: { x: 12, y: 100 },
  })
  await page.keyboard.press('5')
  await expect(page.getByText('Effects have a 60 second cooldown')).toBeVisible()
  await effects.click()
  await slots.getByRole('button', { name: '6 Empty effect slot' }).click()
  await effects.click()
  await expect(page.getByText('Slot 6 is empty.')).toBeVisible()
  expect(asks).toHaveLength(1)
  for (const size of [
    { width: 390, height: 320 },
    { width: 900, height: 500 },
  ]) {
    await page.setViewportSize(size)
    const box = (await slots.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(size.width)
  }
})

test('the Effects panel keeps reduce flashing and hide effects per user', async ({ page }) => {
  await page.route('http://127.0.0.1:17879/**', (route) => route.abort())
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  const mute = page.getByRole('checkbox', { name: 'Hide effects from others' })
  await mute.check()
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Hide effects from others' })).toBeChecked()
})

const VALID_SKILL = {
  v: 1,
  kind: 'skill',
  name: 'Frost Ring',
  flavor: 'A ring of cold that slows the bold.',
  skillKind: 'debuff',
  element: 'snow',
  shape: 'circle',
  rangeTiles: 4,
  radiusTiles: 2,
  delivery: 'groundBurst',
  castMs: 300,
  hits: 1,
  tickMs: 300,
  damage: 8,
  status: { type: 'slow', magnitude: 20, durationMs: 2000 },
  stacking: 'refresh',
  cooldownMs: 8000,
  palette: { primary: '#bfe6ff', secondary: '#ffffff', glow: '#f2fbff', gradient: 'radial' },
  damageText: 'plain',
  statusIcon: 'snowflakes',
  shake: 0,
  flash: 0,
  phases: {
    windup: [],
    impact: [{ ...VALID_EFFECT.layers[0], durationMs: 1000 }],
    linger: [],
  },
}

test('a linked user previews a /skill, rerolls once, saves it, and then sees the skill cooldown', async ({
  page,
}) => {
  const asks: Record<string, unknown>[] = []
  await linkWithMockedHelper(
    page,
    (body) => {
      asks.push(body)
      return asks.length === 1 ? VALID_SKILL : { ...VALID_SKILL, name: 'Glacier Wheel' }
    },
    'dave',
  )
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  const card = page.getByRole('status', { name: 'Command status' })
  const skillButton = page.getByRole('button', { name: /^4 Skill/ })
  const effects = page.getByRole('button', { name: 'Effect shortcuts', exact: true })
  await effects.click()
  await expect(skillButton).toHaveCount(0)
  await expect(page.getByRole('button', { name: '4 Empty skill slot' })).toBeVisible()
  await effects.click()
  await message.fill('/skill frost ring')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('Frost Ring')
  await expect(card).toContainText('Saving starts a 10 minute cooldown')
  await card.getByRole('button', { name: 'Reroll' }).click()
  await expect(card).toContainText('Glacier Wheel')
  expect(asks).toHaveLength(2)
  expect(asks[1]).toMatchObject({ kind: 'skill', prompt: 'frost ring' })
  await card.getByRole('button', { name: 'Save' }).click()
  await expect(card).toContainText('Saved')
  await expect(card).toContainText(/Next skill in \d+:\d\d/)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  const details = page.getByRole('tooltip')
  await effects.click()
  await expect(skillButton).toBeVisible()
  await expect(details).toBeHidden()
  await skillButton.hover()
  await expect(details).toBeVisible()
  await expect(details).toContainText('Glacier Wheel')
  await expect(details).toContainText('Slows targets by 20% for 2 s.')
  await expect(details).toContainText('Deals 5 damage.')
  await expect(details).toContainText('Cooldown 9.2 s.')
  await expect(skillButton).toHaveAccessibleDescription(/Glacier Wheel/)
  await skillButton.click()
  await effects.click()
  await expect(skillButton).toHaveAccessibleName(/^4 Skill · ([1-9]|10) s$/)
  const toolbar = page.getByRole('region', { name: 'Office controls' })
  for (const size of [page.viewportSize()!, { width: 390, height: 320 }]) {
    await page.setViewportSize(size)
    const box = (await toolbar.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(size.width)
    expect(box.height).toBeLessThanOrEqual(64)
  }
  await message.fill('/skill another idea')
  await page.keyboard.press('Enter')
  await expect(card).toContainText('not ready yet')
  expect(asks).toHaveLength(2)
  await page.getByRole('button', { name: 'Dismiss' }).click()
  const landscape = page.getByRole('region', { name: 'Gather landscape', exact: true })
  for (const url of ['/', '/?display=preview']) {
    await page.goto(url)
    await effects.click()
    await expect(skillButton).toBeEnabled()
    await skillButton.focus()
    await expect(details).toBeVisible()
    await expect(details.locator('span').last()).toBeInViewport({ ratio: 1 })
    const frame = (await landscape.boundingBox())!
    const tip = (await details.boundingBox())!
    expect(tip.x).toBeGreaterThanOrEqual(frame.x)
    expect(tip.y).toBeGreaterThanOrEqual(frame.y)
    expect(tip.x + tip.width).toBeLessThanOrEqual(frame.x + frame.width)
    expect(tip.y + tip.height).toBeLessThanOrEqual(frame.y + frame.height)
  }
})
