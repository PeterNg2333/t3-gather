import { GAME_ROOMS } from '@/kernel/constants.ts'
import type { TokenIssuer } from '@/kernel/ports/room.port.ts'
import type { AnyGamePlugin, SyncManifest } from '@/kernel/types.ts'
import { assertTokenSpec } from '@/kernel/host/token-policy.helper.ts'
import { SHARED_PATTERNS } from '@/shared/constants.ts'
import { isTokenId, type TokenId } from '@/shared/data/token-id.dto.ts'

const registerGameTokens = (game: AnyGamePlugin, issuers: Map<TokenId, TokenIssuer>): void => {
  const sync: SyncManifest | undefined = game.sync
  const declared = new Set<TokenId>()
  for (const token of sync?.tokens?.issues ?? []) {
    assertTokenSpec(game.id, token)
    if (!sync?.room || issuers.has(token.id))
      throw new Error(`Invalid token issuer declaration for ${game.id}`)
    issuers.set(token.id, { gameId: game.id, spec: token, room: sync.room })
    declared.add(token.id)
  }
  for (const use of sync?.tokens?.uses ?? []) {
    if (!isTokenId(use.id) || !SHARED_PATTERNS.roomId.test(use.roomId) || declared.has(use.id))
      throw new Error(`Invalid token use declaration for ${game.id}`)
    declared.add(use.id)
  }
  if (declared.size > GAME_ROOMS.maxTokens)
    throw new Error(`A game declares at most ${GAME_ROOMS.maxTokens} tokens`)
}

const createTokenRegistry = (
  games: Readonly<Record<string, AnyGamePlugin>>,
): ReadonlyMap<TokenId, TokenIssuer> => {
  const issuers = new Map<TokenId, TokenIssuer>()
  for (const game of Object.values(games)) registerGameTokens(game, issuers)
  for (const game of Object.values(games)) {
    const sync: SyncManifest | undefined = game.sync
    for (const use of sync?.tokens?.uses ?? [])
      if (!issuers.has(use.id)) throw new Error(`No loaded game issues token ${use.id}`)
  }
  return issuers
}

export { createTokenRegistry }
