import { GAME_ROOMS } from '@/kernel/firebase/constants.ts'
import type { TokenChange } from '@/kernel/ports/tokens.port.ts'
import type { Uid } from '@/shared/types.ts'
import { validAmount } from './partitioned-room.helper.ts'
import type { PartRead } from './partitioned-room.types.ts'

interface WalletAccess {
  consumer: boolean
  canWrite: boolean
  canCreate: boolean
  playerUid: Uid
}

const assertTokenChange = (change: TokenChange): void => {
  if (!Number.isSafeInteger(change.delta)) throw new Error('A token delta must be a safe integer')
  if (
    typeof change.reason !== 'string' ||
    change.reason.trim().length === 0 ||
    change.reason.length > GAME_ROOMS.maxTokenReasonChars
  )
    throw new Error('A token change needs a short reason')
}

const tokenPart = <TPart>(
  part: PartRead<TPart> | undefined,
  change: TokenChange,
  access: WalletAccess,
): PartRead<TPart> => {
  if (!part) throw new Error('This token owner was not read in this turn')
  if (!access.consumer && !access.canWrite)
    throw new Error(`Only the owner can write part "${change.ownerUid}"`)
  if (access.consumer && change.ownerUid !== access.playerUid)
    throw new Error('A consumer can change only its own token wallet')
  if (part.value === null && !access.canCreate)
    throw new Error('A token wallet needs an existing player part')
  return part
}

const applyReserve = (reserves: Record<string, number>, change: TokenChange): void => {
  const next = (reserves[change.tokenId] ?? 0) - change.delta
  if (!validAmount(next)) throw new Error('The room does not have enough token reserves')
  reserves[change.tokenId] = next
  if (Object.keys(reserves).length > GAME_ROOMS.maxTokens)
    throw new Error('Too many room token reserves')
}

const applyTokenBalance = (
  part: PartRead<unknown>,
  change: TokenChange,
  max: number,
  consumer: boolean,
  reserves: Record<string, number>,
): void => {
  const before = part.balances[change.tokenId] ?? null
  if (before === null && consumer) throw new Error('This token wallet does not exist')
  const next = (before ?? 0) + change.delta
  if (!validAmount(next) || next > max) throw new Error('Token balance is outside its bounds')
  if (consumer) applyReserve(reserves, change)
  part.balances[change.tokenId] = next
  if (Object.keys(part.balances).length > GAME_ROOMS.maxTokens)
    throw new Error('Too many player token balances')
}

export { applyTokenBalance, assertTokenChange, tokenPart }
