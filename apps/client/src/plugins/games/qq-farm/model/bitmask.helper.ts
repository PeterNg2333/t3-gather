const MAX_SAFE_BIT_COUNT = 53

const bitValue = (index: number): number => 2 ** index

const isValidBitIndex = (index: number): boolean =>
  Number.isInteger(index) && index >= 0 && index < MAX_SAFE_BIT_COUNT

const hasBit = (mask: number, index: number): boolean =>
  isValidBitIndex(index) &&
  Number.isSafeInteger(mask) &&
  mask >= 0 &&
  Math.floor(mask / bitValue(index)) % 2 === 1

const withBit = (mask: number, index: number): number => {
  if (!isValidBitIndex(index)) return mask
  return hasBit(mask, index) ? mask : mask + bitValue(index)
}

const fullBitmask = (count: number): number => 2 ** count - 1

const hasAllBits = (mask: number, count: number): boolean =>
  Array.from({ length: count }, (_, index) => index).every((index) => hasBit(mask, index))

export { MAX_SAFE_BIT_COUNT, fullBitmask, hasAllBits, hasBit, withBit }
