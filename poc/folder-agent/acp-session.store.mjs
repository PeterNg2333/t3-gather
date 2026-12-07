import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const hash = value => createHash('sha256').update(value).digest('hex')
const base = process.env.GATHER_FOLDER_SESSION_DIRECTORY ??
  join(process.env.LOCALAPPDATA ?? join(homedir(), '.local', 'share'), 'T3 Gather', 'folder-agent', 'acp-sessions')

export function sessionStore(context) {
  const directory = join(base, hash(context.root))
  const fingerprint = hash(JSON.stringify([context.scope, context.systemPrompt]))
  const pathFor = id => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error('Invalid ACP session ID.')
    }
    return join(directory, id + '.json')
  }
  const validate = state => {
    if (state.version !== 1 || state.fingerprint !== fingerprint ||
        !Number.isInteger(state.turns) || state.turns < 0 || state.turns > context.scope.maxTurns ||
        !Array.isArray(state.messages) || state.messages.length !== state.turns * 2 ||
        state.messages.some((message, index) => message.role !== (index % 2 ? 'assistant' : 'user') ||
          typeof message.content !== 'string' || !message.content || message.content.length > 64000)) {
      throw new Error('Stored ACP session is invalid or its folder context has changed.')
    }
    return { messages: state.messages, turns: state.turns }
  }
  return {
    async load(id) {
      return validate(JSON.parse(await readFile(pathFor(id), 'utf8')))
    },
    async save(id, session) {
      const path = pathFor(id)
      const state = { version: 1, fingerprint, messages: session.messages, turns: session.turns }
      validate(state)
      await mkdir(directory, { recursive: true })
      const temporary = path + '.' + randomUUID() + '.tmp'
      await writeFile(temporary, JSON.stringify(state), { flag: 'wx', mode: 0o600 })
      await rename(temporary, path)
    },
  }
}
