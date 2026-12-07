import { expect, test, vi } from 'vitest'
import { EventBus } from '@/kernel/event-bus.ts'
import type { KernelEvents } from '@/kernel/sdk.ts'
import { QuestionService } from '@/plugins/t3-link/question.service.ts'
import { createFakeSession } from '@tests/kernel/host/session.fixture.ts'

const setup = () => {
  const session = createFakeSession()
  const events = new EventBus<KernelEvents>()
  const fetcher = vi.fn<typeof fetch>()
  const results = vi.fn()
  events.on('assistant:result', results)
  const service = new QuestionService({ events, session: session.readable }, fetcher)
  return { ...session, events, fetcher, results, service }
}

test('assistant results must match the request and target', async () => {
  const state = setup()
  try {
    state.fetcher.mockResolvedValue(
      new Response(JSON.stringify({ id: 'other', target: 'agent', text: 'Wrong reply' })),
    )
    state.events.emit('assistant:request', { id: 'question-123', target: 't3', text: 'Hello' })
    await vi.waitFor(() =>
      expect(state.results).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'The assistant response did not match this question.' }),
      ),
    )
    expect(state.fetcher.mock.calls[0][1]).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
      method: 'POST',
    })
  } finally {
    state.service.dispose()
  }
})

test('sign-out aborts a question and discards its late reply', async () => {
  const state = setup()
  const pending = Promise.withResolvers<Response>()
  try {
    state.fetcher.mockReturnValue(pending.promise)
    state.events.emit('assistant:request', {
      id: 'question-123',
      target: 'agent',
      text: 'Private question',
    })
    const signal = state.fetcher.mock.calls[0][1]!.signal!
    state.signOut()
    expect(signal.aborted).toBe(true)
    pending.resolve(
      new Response(JSON.stringify({ id: 'question-123', target: 'agent', text: 'Private answer' })),
    )
    await pending.promise
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(state.results).not.toHaveBeenCalled()
  } finally {
    state.service.dispose()
  }
})
