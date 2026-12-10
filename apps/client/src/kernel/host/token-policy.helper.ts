import type { TokenSpec } from '@/kernel/ports/tokens.port.ts'
import { isTokenId } from '@/shared/data/token-id.dto.ts'

const assertTokenSpec = (gameId: string, token: TokenSpec): void => {
  if (!isTokenId(token.id) || token.id.split('.')[0] !== gameId)
    throw new Error('A token ID must belong to its issuer namespace')
  if (typeof token.label !== 'string' || token.label.trim().length === 0)
    throw new Error('A token needs a label')
  if (!Number.isSafeInteger(token.max) || token.max < 1)
    throw new Error('A token maximum must be a positive safe integer')
}

export { assertTokenSpec }
