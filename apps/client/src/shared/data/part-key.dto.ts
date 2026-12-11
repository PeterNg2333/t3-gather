import { SHARED_PATTERNS } from '@/shared/constants.ts'

type Brand<TValue, TName extends string> = TValue & { readonly __brand: TName }

type PartKey = Brand<string, 'PartKey'>

const isPartKey = (value: unknown): value is PartKey =>
  typeof value === 'string' && SHARED_PATTERNS.partKey.test(value)

const toPartKey = (value: string): PartKey => {
  if (!isPartKey(value)) {
    throw new Error(`Invalid part key "${value}"`)
  }
  return value
}

export { isPartKey, toPartKey }
export type { Brand, PartKey }
