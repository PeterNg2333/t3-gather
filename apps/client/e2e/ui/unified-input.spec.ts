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
  const message = page.getByRole('textbox', { name: 'Message', exact: true })
  await message.fill('@T3')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Choose recipient' })).toHaveText('@T3')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await message.fill('Hello 東京')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log')).toContainText('t3: Hello 東京')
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
  await expect(page.getByText('agent: Second question', { exact: true })).toHaveCount(0)
  await page.screenshot({ path: '../../output/playwright/unified-input.png' })
})
