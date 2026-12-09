import type { APIRequestContext, Page } from '@playwright/test'
import * as z from 'zod/mini'
import { signInAs } from './auth.ts'
import { expect } from './fixtures.ts'
import { officeFloor } from './lobby.ts'

const linkWithMockedHelper = async (
  page: Page,
  onAsk: (body: Record<string, unknown>) => unknown,
  user: Parameters<typeof signInAs>[1] = 'alice',
) => {
  await page.route('http://127.0.0.1:17879/activity', (route) =>
    route.fulfill({ json: { active: false, at: Date.now() } }),
  )
  await page.route('http://127.0.0.1:17879/authorize', (route) => route.abort())
  await page.route('http://127.0.0.1:17879/gen/ask', async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>
    const result = onAsk(body)
    await route.fulfill(
      typeof result === 'object' && result && 'status' in result && !('kind' in result)
        ? { status: Number(result.status), json: { error: 'T3_NEEDS_INPUT' } }
        : { json: { id: body.id, kind: body.kind, payload: result } },
    )
  })
  await signInAs(page, user)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Link to T3', exact: true }).click()
  const popupOpened = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  await (await popupOpened).close()
  await expect(page.getByLabel('T3 link status')).toHaveText('Connected · no active provider run')
  await page.getByRole('button', { name: 'Close Link to T3', exact: true }).click()
  await expect(officeFloor(page)).toHaveAttribute('data-player-x', /\d/)
}

const emulatorUid = async (request: APIRequestContext, email: string): Promise<string> => {
  const port = Number(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT ?? 9099)
  const response = await request.get(
    `http://127.0.0.1:${port}/identitytoolkit.googleapis.com/v1/projects/demo-t3-gather/accounts:batchGet`,
    { headers: { Authorization: 'Bearer owner' }, params: { maxResults: 1000 } },
  )
  expect(response.ok()).toBe(true)
  const accounts = z
    .object({
      users: z.array(z.object({ localId: z.string(), email: z.optional(z.string()) })),
    })
    .parse(await response.json())
  const uid = accounts.users.find((account) => account.email === email)?.localId
  if (!uid) throw new Error(`No emulator account for ${email}`)
  return uid
}

export { emulatorUid, linkWithMockedHelper }
