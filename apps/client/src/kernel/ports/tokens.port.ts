import type { Interest } from '@/kernel/ports/feed.port.ts'
import type { TokenId } from '@/shared/data/token-id.dto.ts'
import type { Dispose, Uid } from '@/shared/types.ts'

interface TokenSpec {
  id: TokenId
  label: string
  max: number
}

interface TokenUse {
  id: TokenId
  roomId: string
  seedReserve?: number
}

interface TokenManifest {
  issues?: readonly TokenSpec[]
  uses?: readonly TokenUse[]
}

interface TokenBalanceRequest {
  ownerUid: Uid
  tokenId: TokenId
}

interface TokenChange extends TokenBalanceRequest {
  delta: number
  reason: string
}

interface GameTokensPort {
  watch(
    id: TokenId,
    receive: (balance: number | null) => void,
    fail: (error: Error) => void,
    interest?: Interest,
  ): Dispose
}

export type { GameTokensPort, TokenBalanceRequest, TokenChange, TokenManifest, TokenSpec, TokenUse }
