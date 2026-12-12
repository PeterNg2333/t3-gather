import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('the single input opens history on focus and selects T3 and agent only after typing @', async ({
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
  const history = page.getByRole('complementary', { name: 'Conversation preview' })
  await expect(message).toBeVisible()
  await expect(bar.getByRole('navigation', { name: 'Settings' })).toBeHidden()
  await expect(bar.getByRole('button', { name: /^Chat/ })).toHaveCount(0)
  await expect(bar.getByRole('button', { name: 'Choose recipient' })).toHaveCount(0)
  await expect(history).toHaveCount(0)
  const collapsed = (await bar.boundingBox())!
  await message.click()
  await expect(history).toBeVisible()
  await expect(page.getByRole('listbox', { name: 'Recipients' })).toHaveCount(0)
  expect((await bar.boundingBox())!.height).toBe(collapsed.height)
  await message.fill('@T3')
  await expect(page.getByRole('listbox', { name: 'Recipients' })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Message recipient')).toHaveText('@T3')
  await expect(history).toContainText('Ask @T3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await message.fill('Hello 東京')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log')).toContainText('t3: Hello 東京')
  await bar.getByRole('button', { name: 'Collapse conversation' }).click()
  await expect(page.getByRole('log')).toHaveCount(0)
  await message.fill('@agent')
  await page.getByRole('option', { name: /@agent/ }).click()
  await message.fill('Second question')
  await page.getByRole('button', { name: 'Send message' }).click()
  await expect(page.getByRole('log')).toContainText('agent: Second question')
  expect(requests.map(({ target, text }) => ({ target, text }))).toEqual([
    { target: 't3', text: 'Hello 東京' },
    { target: 'agent', text: 'Second question' },
  ])
  await message.fill('@All')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log')).toHaveCount(0)
  await expect(bar.getByLabel('Recent messages')).toBeVisible()
  await expect(page.getByLabel('Message recipient')).toHaveCount(0)
})

test('history and mentions collapse on map movement or focus leaving the input without losing a draft', async ({
  browser,
  page,
}) => {
  test.setTimeout(120_000)
  const teammate = await browser.newContext()
  try {
    const bob = await teammate.newPage()
    await signInAs(page, 'alice')
    await signInAs(bob, 'bob')
    const prefix = `Bar ${Date.now()}`
    for (let i = 1; i <= 4; i++) {
      await bob
        .getByRole('textbox', { name: 'Message', exact: true })
        .fill(`${prefix} message ${i}`)
      await bob.getByRole('button', { name: 'Send message' }).click()
      await expect(bob.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('', {
        timeout: 30_000,
      })
    }
    const bar = page.getByRole('region', { name: 'Gather bar', exact: true })
    const message = bar.getByRole('textbox', { name: 'Message', exact: true })
    const history = page.getByRole('complementary', { name: 'Conversation preview' })
    await message.click()
    await expect(bar.getByLabel('Recent messages')).toContainText(`${prefix} message 1`)
    await expect(bar.getByLabel('Recent messages')).toContainText(`${prefix} message 4`)
    const latest = bar.getByLabel('Recent messages').getByText(`${prefix} message 4`)
    await expect(latest.locator('time')).toHaveText(/^\d{2}:\d{2}$/)
    await expect(latest.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
    await expect(history).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.76)')
    const historyBounds = (await history.boundingBox())!
    expect(historyBounds.y + historyBounds.height).toBeLessThanOrEqual((await bar.boundingBox())!.y)
    await message.fill('Keep this draft')
    await page
      .getByLabel('Office floor', { exact: true })
      .locator('canvas')
      .click({ position: { x: 15, y: 100 } })
    await expect(history).toHaveCount(0)
    await expect(message).toHaveValue('Keep this draft')
    await expect(message).not.toBeFocused()
    await message.fill('@')
    await expect(page.getByRole('option', { name: /@All/ })).toBeVisible()
    await expect(page.getByRole('option', { name: /@Bob/ })).toBeVisible()
    await page.getByRole('button', { name: 'Settings', exact: true }).focus()
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(history).toHaveCount(0)
    await message.fill('')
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
      await message.fill('Layout check')
      await bar.getByRole('button', { name: 'Send message' }).click({ trial: true })
      await message.fill('')
    }
    await message.press('Escape')
    await expect(history).toHaveCount(0)
    await expect(message).toBeVisible()
  } finally {
    await teammate.close()
  }
})
