import { existsSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const sessionDirectory = resolve(import.meta.dirname, '../../../../.state/cloud')
const savedSessions = (): string[] =>
  existsSync(sessionDirectory)
    ? readdirSync(sessionDirectory)
        .filter((name) => name.endsWith('.json'))
        .sort()
    : []

export { savedSessions, sessionDirectory }
