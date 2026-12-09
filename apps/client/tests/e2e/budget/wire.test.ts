import { describe, expect, test } from 'vitest'
import { frameKey, subtractWire } from '#e2e/budget/support/wire.ts'

describe('RTDB wire attribution', () => {
  test.each([
    ['{"t":"d","d":{"b":{"p":"pos/alice","d":{"x":1}},"a":"d"}}', 'pos'],
    ['{"t":"d","d":{"b":{"p":"/skillFx/bob","d":null},"a":"m"}}', 'skillFx'],
    ['{"t":"d","d":{"b":{"p":"","d":{}},"a":"d"}}', 'root'],
    ['{"t":"d","d":{"r":3,"b":{"s":"ok","d":""}}}', 'reply'],
    ['{"t":"c","d":{"t":"h","d":{"ts":1}}}', 'control'],
    ['0', 'control'],
    ['{"t":"d","d":{"b":{"p":"pos/al', 'fragment'],
  ])('%s is billed to %s', (payload, key) => {
    expect(frameKey(payload)).toBe(key)
  })

  test('a later reading minus an earlier one keeps only the bytes that grew', () => {
    const before = {
      connections: 1,
      receivedByPath: { pos: 100, status: 50 },
      sentByPath: { pos: 10 },
      assetBytes: 1000,
      assetRequests: 2,
    }
    const after = {
      connections: 1,
      receivedByPath: { pos: 160, status: 50, skillFx: 30 },
      sentByPath: { pos: 10 },
      assetBytes: 1500,
      assetRequests: 3,
    }
    expect(subtractWire(after, before)).toEqual({
      connections: 0,
      receivedByPath: { pos: 60, skillFx: 30 },
      sentByPath: {},
      assetBytes: 500,
      assetRequests: 1,
    })
  })
})
