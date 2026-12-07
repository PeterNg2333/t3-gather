import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { BrowserContextOptions } from '@playwright/test'

const sessionDirectory = resolve(import.meta.dirname, '../../../../.state/cloud')
const savedSessions = (): string[] =>
  existsSync(sessionDirectory)
    ? readdirSync(sessionDirectory)
        .filter((name) => name.endsWith('.json'))
        .sort()
    : []

const readSavedSession = (
  name: string,
  baseURL: string,
): Exclude<BrowserContextOptions['storageState'], string | undefined> => {
  const state: Exclude<BrowserContextOptions['storageState'], string | undefined> = JSON.parse(
    readFileSync(join(sessionDirectory, name), 'utf8'),
  )
  if (new URL(baseURL).hostname === '127.0.0.1') {
    for (const origin of state.origins) origin.origin = new URL(baseURL).origin
  }
  return state
}

export { savedSessions, sessionDirectory, readSavedSession }
