import { describe, expect, it } from 'vitest'
import {
  ORDER,
  PLAIN_DECK,
  PRIME,
  applyKey,
  createKey,
  createPermutation,
  decodeCard,
  encodeCard,
  isPermutation,
  keyFromText,
  keyToText,
  modPow,
  unlockKey,
} from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'
import { seededRandom } from './holdem.fixture.ts'

const probablyPrime = (value: bigint) => {
  let d = value - 1n
  let s = 0
  while (!(d & 1n)) {
    d >>= 1n
    s += 1
  }
  return [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n].every((base) => {
    let x = modPow(base, d, value)
    if (x === 1n || x === value - 1n) return true
    for (let round = 1; round < s; round += 1) {
      x = (x * x) % value
      if (x === value - 1n) return true
    }
    return false
  })
}

describe('texas holdem card locks', () => {
  it('uses a 1024-bit safe prime', () => {
    expect(PRIME.toString(2)).toHaveLength(1024)
    expect(probablyPrime(PRIME)).toBe(true)
    expect(probablyPrime(ORDER)).toBe(true)
  })

  it('encodes 52 distinct cards that decode back', () => {
    expect(new Set(PLAIN_DECK).size).toBe(52)
    for (let card = 0; card < 52; card += 1) expect(decodeCard(encodeCard(card))).toBe(card)
    expect(() => decodeCard('abc')).toThrow()
  })

  it('removes locks in any order', () => {
    const random = seededRandom(7)
    const [a, b, c] = [createKey(random), createKey(random), createKey(random)]
    const locked = applyKey(applyKey(applyKey(encodeCard(42), a), b), c)
    expect(PLAIN_DECK).not.toContain(locked)
    const opened = applyKey(applyKey(applyKey(locked, unlockKey(b)), unlockKey(a)), unlockKey(c))
    expect(decodeCard(opened)).toBe(42)
  })

  it('creates keys and permutations within bounds', () => {
    const random = seededRandom(9)
    for (let round = 0; round < 20; round += 1) {
      const key = createKey(random)
      expect(key >= 2n && key < ORDER).toBe(true)
      expect(keyFromText(keyToText(key))).toBe(key)
    }
    expect(keyFromText('1')).toBeNull()
    expect(keyFromText('not-hex')).toBeNull()
    expect(keyFromText(keyToText(ORDER))).toBeNull()
    const order = createPermutation(52, random)
    expect(isPermutation(order, 52)).toBe(true)
    expect(isPermutation([0, 0, 1], 3)).toBe(false)
    expect(isPermutation([0, 1, 3], 3)).toBe(false)
  })

  it('rejects damaged locks', () => {
    expect(() => applyKey('0', 3n)).toThrow()
    expect(() => applyKey(PRIME.toString(16), 3n)).toThrow()
    expect(() => applyKey('xyz', 3n)).toThrow()
  })
})
