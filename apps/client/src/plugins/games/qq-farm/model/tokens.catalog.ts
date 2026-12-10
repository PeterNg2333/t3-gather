import { toTokenId, type TokenId } from '@/kernel/sdk.ts'

const FARM_TOKEN_IDS = {
  coins: toTokenId('qq-farm.coins'),
  vouchers: toTokenId('qq-farm.t3-vouchers'),
} as const

const FARM_TOKEN_CAPS: Readonly<Record<TokenId, number>> = {
  [FARM_TOKEN_IDS.coins]: Number.MAX_SAFE_INTEGER,
  [FARM_TOKEN_IDS.vouchers]: Number.MAX_SAFE_INTEGER,
}

export { FARM_TOKEN_CAPS, FARM_TOKEN_IDS }
