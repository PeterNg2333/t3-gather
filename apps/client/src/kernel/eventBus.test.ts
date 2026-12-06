import { afterEach, describe, expect, test, vi } from 'vitest'
import { createEventBus } from './eventBus.ts'

interface TestEvents {
  ping: { n: number }
  pong: { text: string }
}

describe('createEventBus', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  test('delivers payloads to handlers of that type, in subscription order', () => {
    const bus = createEventBus<TestEvents>()
    const seen: string[] = []
    bus.on('ping', ({ n }) => seen.push(`a${n}`))
    bus.on('ping', ({ n }) => seen.push(`b${n}`))
    bus.on('pong', ({ text }) => seen.push(text))

    bus.emit('ping', { n: 1 })
    expect(seen).toEqual(['a1', 'b1'])
  })

  test('unsubscribe stops delivery and is safe to call twice', () => {
    const bus = createEventBus<TestEvents>()
    const handler = vi.fn()
    const off = bus.on('ping', handler)

    off()
    off()
    bus.emit('ping', { n: 1 })
    expect(handler).not.toHaveBeenCalled()
  })

  test('changes during dispatch apply from the next emit', () => {
    const bus = createEventBus<TestEvents>()
    const seen: string[] = []
    let firstRound = true
    bus.on('ping', () => {
      seen.push('a')
      if (!firstRound) return
      firstRound = false
      offB()
      bus.on('ping', () => seen.push('late'))
    })
    const offB = bus.on('ping', () => seen.push('b'))

    bus.emit('ping', { n: 1 })
    bus.emit('ping', { n: 2 })
    expect(seen).toEqual(['a', 'b', 'a', 'late'])
  })

  test('a failing handler is logged and does not stop the others', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const bus = createEventBus<TestEvents>()
    const after = vi.fn()
    bus.on('ping', () => {
      throw new Error('boom')
    })
    bus.on('ping', after)

    bus.emit('ping', { n: 1 })
    expect(after).toHaveBeenCalledWith({ n: 1 })
    expect(error).toHaveBeenCalledOnce()
  })

  test('clear removes every handler', () => {
    const bus = createEventBus<TestEvents>()
    const handler = vi.fn()
    bus.on('ping', handler)
    bus.on('pong', handler)

    bus.clear()
    bus.emit('ping', { n: 1 })
    bus.emit('pong', { text: 'x' })
    expect(handler).not.toHaveBeenCalled()
  })
})
