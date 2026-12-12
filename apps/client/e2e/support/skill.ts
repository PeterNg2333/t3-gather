import type { APIRequestContext, Page } from '@playwright/test'
import * as z from 'zod/mini'
import { expect } from '#e2e/support/fixtures.ts'
import { officeFloor } from '#e2e/support/lobby.ts'

const FrameSchema = z.object({
  t: z.literal('d'),
  d: z.object({ a: z.string(), b: z.object({ p: z.string() }) }),
})

const skillNetwork = (page: Page) => {
  const firestoreTargets: string[] = []
  const reads: { action: string; path: string }[] = []
  page.on('request', (request) => {
    if (!request.url().includes('/Listen/')) return
    const values = [...new URLSearchParams(request.postData() ?? '').values()].join('\n')
    for (const match of values.matchAll(/documents\/skills\/([^"\\\s]+)/g))
      firestoreTargets.push(match[1]!)
  })
  page.on('websocket', (socket) => {
    if (!socket.url().includes('ns=demo-t3-gather')) return
    socket.on('framesent', ({ payload }) => {
      const parsed = FrameSchema.safeParse(JSON.parse(payload.toString()) as unknown)
      if (parsed.success && ['g', 'q'].includes(parsed.data.d.a))
        reads.push({ action: parsed.data.d.a, path: parsed.data.d.b.p })
    })
  })
  return { firestoreTargets, reads }
}

const firestoreField = (value: unknown): object => {
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'number') return { integerValue: String(value) }
  if (typeof value === 'object' && value !== null)
    return {
      mapValue: {
        fields: Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key, firestoreField(item)]),
        ),
      },
    }
  throw new Error('Unsupported skill fixture value')
}

const seedSkill = async (
  request: APIRequestContext,
  uid: string,
  spec: Record<string, unknown>,
  revision: number,
) => {
  const port = Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT ?? 8080)
  const response = await request.patch(
    `http://127.0.0.1:${port}/v1/projects/demo-t3-gather/databases/(default)/documents/skills/${uid}`,
    {
      headers: { Authorization: 'Bearer owner' },
      data: {
        fields: {
          revision: { integerValue: String(revision) },
          generatedAt: { timestampValue: new Date(Date.now() - 600_000).toISOString() },
          spec: firestoreField({ ...spec, phases: JSON.stringify(spec.phases) }),
        },
      },
    },
  )
  expect(response.ok(), await response.text()).toBe(true)
}

const castSkill = async (page: Page) => {
  await page.bringToFront()
  await officeFloor(page).locator('canvas').focus()
  await page.keyboard.press('4')
}

const waitForSkillReady = async (page: Page) => {
  await page.bringToFront()
  const effects = page.getByRole('button', { name: 'Effect shortcuts', exact: true })
  await effects.click()
  await expect(page.getByRole('button', { name: '4 Skill', exact: true })).toBeEnabled({
    timeout: 25_000,
  })
  await effects.click()
}

const muteSkills = async (page: Page, muted: boolean) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Effects', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Hide effects from others' }).setChecked(muted)
  await page.getByRole('button', { name: 'Close Effects', exact: true }).click()
}

export { castSkill, muteSkills, seedSkill, skillNetwork, waitForSkillReady }
