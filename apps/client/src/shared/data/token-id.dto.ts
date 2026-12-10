import { SHARED_PATTERNS } from '@/shared/constants.ts'
import type { Brand } from '@/shared/data/part-key.dto.ts'

type TokenId = Brand<string, 'TokenId'>

const isTokenId = (value: unknown): value is TokenId =>
  typeof value === 'string' && SHARED_PATTERNS.tokenId.test(value)

const toTokenId = (value: string): TokenId => {
  if (!isTokenId(value)) {
    throw new Error(`Invalid token ID "${value}"`)
  }
  return value
}

export { isTokenId, toTokenId }
export type { TokenId }
