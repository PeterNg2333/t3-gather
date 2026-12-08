import { runT3 } from './t3-cli.runner.ts'
import { errorCode, isRecord } from './json.helper.ts'
import type { AskProvider } from './types.ts'

const askT3: AskProvider = async (text, requestId, { threadId }, signal) => {
  if (!threadId || !/^[a-zA-Z0-9:_-]{1,128}$/.test(threadId)) throw new Error('NOT_CONFIGURED')
  let result: unknown
  try {
    result = await runT3({
      args: ['thread', 'send', '--json', '--wait', threadId, '-'],
      input: `Gather question ${requestId}\n\n${text}`,
      timeoutMs: 110000,
      signal,
    })
  } catch (error) {
    throw new Error(errorCode(error) === 'CANCELLED' ? 'CANCELLED' : 'T3_UNAVAILABLE', {
      cause: error,
    })
  }
  if (
    !isRecord(result) ||
    result.threadId !== threadId ||
    result.status !== 'completed' ||
    typeof result.reply !== 'string' ||
    !result.reply.trim()
  )
    throw new Error('T3_INCOMPLETE')
  return { text: result.reply.trim(), provider: 'local-t3' }
}

export { askT3 }
