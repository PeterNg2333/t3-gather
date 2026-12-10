import { DECK_SIZE, SAFE_PRIME_HEX } from './constants.ts'

type RandomBytes = (length: number) => Uint8Array

const PRIME = BigInt(`0x${SAFE_PRIME_HEX}`)
const ORDER = (PRIME - 1n) / 2n
const KEY_BYTES = 128
const CIPHER_PATTERN = /^[0-9a-f]{1,256}$/

const modPow = (base: bigint, exponent: bigint, modulus: bigint): bigint => {
  let result = 1n
  let value = base % modulus
  let rest = exponent
  while (rest > 0n) {
    if (rest & 1n) result = (result * value) % modulus
    value = (value * value) % modulus
    rest >>= 1n
  }
  return result
}

const modInverse = (value: bigint, modulus: bigint): bigint => {
  let [oldR, r] = [value % modulus, modulus]
  let [oldS, s] = [1n, 0n]
  while (r !== 0n) {
    const quotient = oldR / r
    ;[oldR, r] = [r, oldR - quotient * r]
    ;[oldS, s] = [s, oldS - quotient * s]
  }
  if (oldR !== 1n) throw new Error('This card key cannot be inverted.')
  return ((oldS % modulus) + modulus) % modulus
}

const toHex = (value: bigint) => value.toString(16)

const fromHex = (text: string): bigint => {
  if (!CIPHER_PATTERN.test(text)) throw new Error('A card lock is damaged.')
  const value = BigInt(`0x${text}`)
  if (value <= 1n || value >= PRIME) throw new Error('A card lock is damaged.')
  return value
}

const bytesToBigInt = (bytes: Uint8Array) =>
  bytes.reduce((total, byte) => (total << 8n) | BigInt(byte), 0n)

const encodeCard = (card: number) => toHex(BigInt(card + 2) ** 2n % PRIME)

const PLAIN_DECK = Array.from({ length: DECK_SIZE }, (_, card) => encodeCard(card))
const PLAIN_LOOKUP = new Map(PLAIN_DECK.map((cipher, card) => [cipher, card]))

const decodeCard = (cipher: string): number => {
  const card = PLAIN_LOOKUP.get(cipher)
  if (card === undefined) throw new Error('A card could not be read. The deck may be damaged.')
  return card
}

const createKey = (random: RandomBytes): bigint =>
  (bytesToBigInt(random(KEY_BYTES)) % (ORDER - 2n)) + 2n

const unlockKey = (key: bigint) => modInverse(key, ORDER)

const applyKey = (cipher: string, key: bigint) => toHex(modPow(fromHex(cipher), key, PRIME))

const randomBelow = (limit: number, random: RandomBytes): number => {
  const ceiling = Math.floor(0x1_0000_0000 / limit) * limit
  for (;;) {
    const [a, b, c, d] = random(4)
    const value = ((a << 24) >>> 0) + (b << 16) + (c << 8) + d
    if (value < ceiling) return value % limit
  }
}

const createPermutation = (size: number, random: RandomBytes): number[] => {
  const order = Array.from({ length: size }, (_, index) => index)
  for (let index = size - 1; index > 0; index -= 1) {
    const swap = randomBelow(index + 1, random)
    ;[order[index], order[swap]] = [order[swap], order[index]]
  }
  return order
}

const isPermutation = (order: readonly number[], size: number) =>
  order.length === size && new Set(order).size === size && order.every((i) => i >= 0 && i < size)

const browserRandom: RandomBytes = (length) => crypto.getRandomValues(new Uint8Array(length))

const keyToText = (key: bigint) => toHex(key)
const keyFromText = (text: string): bigint | null => {
  if (!CIPHER_PATTERN.test(text)) return null
  const key = BigInt(`0x${text}`)
  return key >= 2n && key < ORDER ? key : null
}

export {
  ORDER,
  PLAIN_DECK,
  PRIME,
  applyKey,
  browserRandom,
  createKey,
  createPermutation,
  decodeCard,
  encodeCard,
  isPermutation,
  keyFromText,
  keyToText,
  modPow,
  unlockKey,
}
export type { RandomBytes }
