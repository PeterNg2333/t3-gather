import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { askAgent } from '#acp-question'
import type { QuestionConfig } from '#types'

const config: QuestionConfig = {
  threadId: undefined,
  agentCommand: process.execPath,
  agentArgs: [fileURLToPath(new URL('./acp-agent.fixture.ts', import.meta.url))],
  agentCwd: process.cwd(),
}
test('real ACP child process streams a reply and permission requests are declined', async () => {
  const result = await askAgent('hello', 'request-123', config, new AbortController().signal)
  assert.equal(result.text, 'Permission: cancelled')
  assert.equal(result.provider, 'test-agent')
})
test('cancelling ACP terminates the pending question', async () => {
  const controller = new AbortController()
  const run = askAgent('wait', 'request-456', config, controller.signal)
  setTimeout(() => controller.abort(), 500)
  await assert.rejects(run, /CANCELLED/)
})
