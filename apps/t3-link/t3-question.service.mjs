import { runT3 } from './t3-cli.runner.mjs'

const askT3 = async (text, requestId, { threadId }, signal) => {
  if (!threadId || !/^[a-zA-Z0-9:_-]{1,128}$/.test(threadId)) throw new Error('NOT_CONFIGURED')
  let result
  try {
    result = await runT3({
      args: ['thread', 'send', '--json', '--wait', threadId, '-'],
      input: `Gather question ${requestId}\n\n${text}`,
      timeoutMs: 110000,
      signal,
    })
  } catch (error) {
    throw new Error(error.message === 'CANCELLED' ? 'CANCELLED' : 'T3_UNAVAILABLE', {
      cause: error,
    })
  }
  if (
    result?.threadId !== threadId ||
    result.status !== 'completed' ||
    typeof result.reply !== 'string' ||
    !result.reply.trim()
  )
    throw new Error('T3_INCOMPLETE')
  return { text: result.reply.trim(), provider: 'local-t3' }
}

export { askT3 }
