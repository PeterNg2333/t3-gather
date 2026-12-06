import { afterEach, describe, expect, test, vi } from 'vitest'
import { EventBus } from '@/kernel/event-bus.ts'

interface TestEvents {
  ping: { count: number }
  pong: { text: string }
}

describe('EventBus', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('delivers payloads to handlers of that type, in subscription order', () => {
    const bus = new EventBus<TestEvents>()
    const received: string[] = []

    bus.on('ping', ({ count }) => received.push(`first:${count}`))
    bus.on('ping', ({ count }) => received.push(`second:${count}`))
    bus.on('pong', ({ text }) => received.push(text))

    bus.emit('ping', { count: 1 })
    expect(received).toEqual(['first:1', 'second:1'])
  })

  test('unsubscribe stops delivery and is safe to call twice', () => {
    const bus = new EventBus<TestEvents>()
    const handler = vi.fn()
    const unsubscribe = bus.on('ping', handler)

    unsubscribe()
    unsubscribe()
    bus.emit('ping', { count: 1 })
    expect(handler).not.toHaveBeenCalled()
  })

  test('changes during dispatch apply from the next emit', () => {
    const bus = new EventBus<TestEvents>()
    const received: string[] = []
    let isFirstRound = true

    bus.on('ping', () => {
      received.push('first')
      if (!isFirstRound) {
        return
      }
      isFirstRound = false
      unsubscribeSecond()
      bus.on('ping', () => received.push('late'))
    })
    const unsubscribeSecond = bus.on('ping', () => received.push('second'))

    bus.emit('ping', { count: 1 })
    bus.emit('ping', { count: 2 })
    expect(received).toEqual(['first', 'second', 'first', 'late'])
  })

  test('a failing handler is logged and does not stop the others', () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const bus = new EventBus<TestEvents>()
    const subsequentHandler = vi.fn()

    bus.on('ping', () => {
      throw new Error('boom')
    })
    bus.on('ping', subsequentHandler)

    bus.emit('ping', { count: 1 })
    expect(subsequentHandler).toHaveBeenCalledWith({ count: 1 })
    expect(consoleErrorSpy).toHaveBeenCalledOnce()
  })

  test('clear removes every handler', () => {
    const bus = new EventBus<TestEvents>()
    const handler = vi.fn()

    bus.on('ping', handler)
    bus.on('pong', handler)

    bus.clear()
    bus.emit('ping', { count: 1 })
    bus.emit('pong', { text: 'ignored' })
    expect(handler).not.toHaveBeenCalled()
  })
})
