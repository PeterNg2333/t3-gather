import type { DiceRoll } from './game.dto.ts'

const FNV_OFFSET = 2166136261
const FNV_PRIME = 16777619

const fnv1a = (input: string): number => {
  let hash = FNV_OFFSET
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, FNV_PRIME)
  }
  return hash >>> 0
}

const deterministicSeed = (hostUid: string, now: number): number =>
  fnv1a(`${hostUid}:${now}`) & 0x7fffffff

const deterministicDice = (seed: number, revision: number, now: number): DiceRoll => {
  const h1 = fnv1a(`${seed}:${revision}:${now}:d1`)
  const h2 = fnv1a(`${seed}:${revision}:${now}:d2`)
  const d1 = (h1 % 6) + 1
  const d2 = (h2 % 6) + 1
  return { d1, d2, isDoubles: d1 === d2 }
}

const deterministicIndex = (seed: number, salt: string, length: number): number => {
  if (length <= 0) return 0
  return fnv1a(`${seed}:${salt}`) % length
}

export { deterministicDice, deterministicIndex, deterministicSeed }
