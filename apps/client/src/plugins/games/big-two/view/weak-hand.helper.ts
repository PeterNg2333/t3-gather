import type { Game, ShownHand } from '@/plugins/games/big-two/model/table.dto.ts'
import { isFace } from '@/plugins/games/big-two/model/weak-hand.reducer.ts'

const shownWeakHand = (game: Game | null): ShownHand | null => {
  if (!game?.redealOf || game.plays.length > 0) return null
  return game.phase === 'done' || game.phase === 'scoring' ? null : game.redealOf
}

const faceText = (cards: readonly number[]) => {
  const faces = cards.filter(isFace).length
  return faces === 0 ? '一隻公都冇' : `得 ${faces} 隻公`
}

export { faceText, shownWeakHand }
