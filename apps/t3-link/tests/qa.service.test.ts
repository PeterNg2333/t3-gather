import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createQuestionService, questionConfig } from '#qa'

const question = { id: 'question-1234', target: 't3', text: 'hello' }
const signal = () => new AbortController().signal
test('Q&A uses configured targets and deduplicates requests without silently retrying', async () => {
  let calls = 0
  const service = createQuestionService(
    { threadId: 'dedicated' },
    {
      t3: async () => {
        calls++
        return { text: 'answer', provider: 'test' }
      },
    },
  )
  const first = await service.ask(question, signal())
  assert.equal((await service.ask(question, signal())).text, first.text)
  assert.equal(calls, 1)
  await assert.rejects(
    service.ask({ ...question, text: 'different' }, signal()),
    /REQUEST_CONFLICT/,
  )
  await assert.rejects(service.ask({ ...question, target: 'agent' }, signal()), /NOT_CONFIGURED/)
  await assert.rejects(service.ask({ ...question, command: 'unsafe' }, signal()), /INVALID_REQUEST/)
  await assert.rejects(
    service.ask({ ...question, text: 'x'.repeat(2001) }, signal()),
    /INVALID_REQUEST/,
  )
})
test('failed turns stay deduplicated and concurrent questions cannot interleave', async () => {
  let finish: ((reason?: unknown) => void) | undefined
  const service = createQuestionService(
    { threadId: 'dedicated' },
    {
      t3: () =>
        new Promise((_, reject) => {
          finish = reject
        }),
    },
  )
  const first = service.ask(question, signal())
  await Promise.resolve()
  await assert.rejects(service.ask({ ...question, id: 'question-5678' }, signal()), /BUSY/)
  finish?.(new Error('T3_INCOMPLETE'))
  await assert.rejects(first, /T3_INCOMPLETE/)
  await assert.rejects(service.ask(question, signal()), /T3_INCOMPLETE/)
})
test('local configuration cannot inject shell arguments through thread ids', () => {
  assert.throws(() => questionConfig({ GATHER_T3_THREAD_ID: 'id & command' }))
  assert.throws(() => questionConfig({ GATHER_ACP_ARGS_JSON: '{"command":"bad"}' }))
  assert.deepEqual(questionConfig({}).agentArgs, [])
})
