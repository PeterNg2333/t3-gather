import { signInAs } from '#e2e/support/auth.ts'
import { expect, test } from '#e2e/support/fixtures.ts'

test('unified input receives real answers from the configured T3 conversation and ACP agent', async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  const config = await request.get('http://127.0.0.1:17879/qa/config', {
    headers: { Origin: baseURL! },
  })
  expect(config.ok(), 'Start the configured local helper and model service.').toBe(true)
  expect(await config.json()).toEqual({ t3: true, agent: true })
  const question =
    'What is the demo support code? Reply with the exact code from the project reference.'
  const expected = process.env.E2E_QA_EXPECTED ?? 'MAPLE-742'
  const evidence: unknown[] = []
  await signInAs(page, 'alice')
  await page.getByRole('button', { name: /^Chat/ }).click()
  const input = page.getByRole('textbox', { name: 'Message', exact: true })
  for (const target of ['T3', 'agent']) {
    await input.fill(`@${target}`)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Choose recipient' })).toHaveText(`@${target}`)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const answered = page.waitForResponse(
      (response) =>
        response.url() === 'http://127.0.0.1:17879/qa/ask' &&
        response.request().method() === 'POST',
      { timeout: 115_000 },
    )
    await input.fill(question)
    await page.getByRole('button', { name: 'Send message' }).click()
    const response = await answered
    const result = await response.json()
    expect(response.ok(), JSON.stringify(result)).toBe(true)
    expect(result.id).toBe(response.request().postDataJSON().id)
    expect(result.target).toBe(target.toLowerCase())
    expect(result.text).toContain(expected)
    await expect(page.getByRole('log')).toContainText(result.text)
    evidence.push({ request: response.request().postDataJSON(), result })
  }
  await testInfo.attach('live-question-answers', {
    body: JSON.stringify(evidence, null, 2),
    contentType: 'application/json',
  })
  await page.screenshot({ path: '../../output/playwright/live-question-answers.png' })
  await input.fill('@general')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('log')).toHaveCount(0)
  await expect(page.getByText(expected, { exact: true })).toHaveCount(0)
})
