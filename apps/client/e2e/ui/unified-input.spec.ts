import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('one input selects T3 and agent without opening a panel or sending to team chat', async ({
  page,
}) => {
  const requests: { id: string; target: string; text: string }[] = []
  await page.route('http://127.0.0.1:17879/qa/ask', async (route) => {
    const request = route.request().postDataJSON()
    requests.push(request)
    await route.fulfill({ json: { ...request, text: `${request.target}: ${request.text}` } })
  })
  await signInAs(page, 'alice')
  const bar = page.getByRole('region', { name: 'Gather bar', exact: true })
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await expect(bar.getByRole('region', { name: 'Unified input' })).toBeVisible()
  await expect(bar.getByRole('navigation', { name: 'Dock' })).toBeVisible()
  await expect(page.getByLabel('Recent messages')).toHaveCount(0)
  await expect(message).toHaveCount(0)
  const collapsed = (await bar.boundingBox())!
  await bar.getByRole('button', { name: /^Chat/ }).click()
  await expect(message).toHaveCSS('font-size', '18px')
  const expanded = (await bar.boundingBox())!
  expect(expanded.height).toBe(collapsed.height)
  expect(expanded.width).toBeGreaterThan(collapsed.width)
  const chatBounds = (await bar.getByRole('button', { name: /^Chat/ }).boundingBox())!
  const inputBounds = (await message.boundingBox())!
  expect(Math.abs(chatBounds.y - inputBounds.y)).toBeLessThanOrEqual(2)
  await expect(bar.getByRole('listbox', { name: 'Recipients' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await message.fill('@T3')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Choose recipient' })).toHaveText('@T3')
  await expect(page.getByRole('complementary', { name: 'Conversation preview' })).toContainText(
    'Ask @T3',
  )
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await message.fill('Hello 東京')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log')).toContainText('t3: Hello 東京')
  await expect(bar.getByRole('log')).toBeVisible()
  await bar.getByRole('button', { name: 'Collapse conversation' }).click()
  await expect(page.getByRole('log')).toHaveCount(0)
  await expect(message).toBeVisible()
  await message.fill('@agent')
  await page.getByRole('option', { name: /@agent/ }).click()
  await message.fill('Second question')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByRole('log')).toContainText('agent: Second question')
  expect(requests.map(({ target, text }) => ({ target, text }))).toEqual([
    { target: 't3', text: 'Hello 東京' },
    { target: 'agent', text: 'Second question' },
  ])
  await message.fill('@general')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log')).toHaveCount(0)
  await expect(bar.getByLabel('Recent messages')).toBeVisible()
  await expect(page.getByText('agent: Second question', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
    'data-scene-ready',
    'true',
  )
  await page.screenshot({ path: '../../output/playwright/unified-input.png' })
})

test('the original chat button opens an inline input with translucent history on desktop and mobile', async ({
  browser,
  page,
}) => {
  const teammate = await browser.newContext()
  try {
    const bob = await teammate.newPage()
    await signInAs(page, 'alice')
    await signInAs(bob, 'bob')
    await bob.getByRole('button', { name: /^Chat/ }).click()
    await bob.getByRole('option', { name: /@general/ }).click()
    const prefix = `Bar ${Date.now()}`
    for (let i = 1; i <= 4; i++) {
      await bob
        .getByRole('textbox', { name: 'Message', exact: true })
        .fill(`${prefix} message ${i}`)
      await bob.getByRole('button', { name: 'Send message' }).click()
      await expect(bob.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('')
    }
    const bar = page.getByRole('region', { name: 'Gather bar', exact: true })
    const recent = bar.getByLabel('Recent messages')
    await expect(recent).toHaveCount(0)
    await bar.getByRole('button', { name: /^Chat/ }).click()
    await bar.getByRole('option', { name: /@general/ }).click()
    await expect(recent).toContainText(`${prefix} message 4`)
    await expect(recent.locator('p')).toHaveCount(3)
    await expect(recent).not.toContainText(`${prefix} message 1`)
    const hint = page.getByRole('complementary', { name: 'Conversation preview' })
    const hintBounds = (await hint.boundingBox())!
    const barBounds = (await bar.boundingBox())!
    expect(hintBounds.y + hintBounds.height).toBeLessThanOrEqual(barBounds.y)
    await expect(hint).toHaveCSS('background-color', 'rgba(48, 52, 60, 0.76)')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByLabel('Office floor', { exact: true })).toHaveAttribute(
      'data-scene-ready',
      'true',
    )
    await page.screenshot({ path: '../../output/playwright/gather-bar-expanded.png' })
    for (const viewport of [
      { width: 844, height: 390 },
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(viewport)
      const bounds = (await bar.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(0)
      expect(bounds.y).toBeGreaterThanOrEqual(0)
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width)
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height)
      await expect(bar.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
      await bar.getByRole('textbox', { name: 'Message', exact: true }).fill('Layout check')
      await bar.getByRole('button', { name: 'Send message' }).click({ trial: true })
      await bar.getByRole('textbox', { name: 'Message', exact: true }).fill('')
    }
    await page.screenshot({ path: '../../output/playwright/gather-bar-mobile.png' })
    await bar.getByRole('button', { name: 'Collapse conversation' }).click()
    await expect(recent).toHaveCount(0)
    await expect(bar.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible()
    await bar.getByRole('textbox', { name: 'Message', exact: true }).fill('Keep this draft')
    await bar.getByRole('button', { name: /^Chat/ }).click()
    await expect(bar.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0)
    await expect(hint).toHaveCount(0)
    await bar.getByRole('button', { name: /^Chat/ }).click()
    await bar.getByRole('option', { name: /@general/ }).click()
    await expect(bar.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(
      'Keep this draft',
    )
  } finally {
    await teammate.close()
  }
})
