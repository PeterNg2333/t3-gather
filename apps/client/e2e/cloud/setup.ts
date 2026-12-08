import { savedSessions } from './sessions.ts'

const setup = (): void => {
  if (savedSessions().length === 0) {
    throw new Error('No saved Google sessions. Run pnpm e2e:cloud:login <account-name> first.')
  }
}

export default setup
