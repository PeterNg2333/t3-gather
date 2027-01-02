import { DIAMOND3, RANK_LABELS, cardLabel, cardValue, rankOf } from './cards.catalog.ts'
import { HAND_SIZE, WEAK_HAND } from './constants.ts'
import { declareDiamond3, passHandCheck, pendingStep, readHand } from './deal.reducer.ts'
import { newGame } from './game.reducer.ts'
import { StaleActionError, withLog, type Actor } from './table.reducer.ts'
import type { TableState } from './table.dto.ts'

const hasRank = (ranks: readonly string[], card: number) =>
  ranks.includes(RANK_LABELS[rankOf(card)])

const isFace = (card: number) => hasRank(WEAK_HAND.faceRanks, card)

const isWeakHand = (cards: readonly number[]): boolean =>
  cards.length === HAND_SIZE &&
  !cards.some((card) => hasRank(WEAK_HAND.bannedRanks, card)) &&
  cards.filter(isFace).length <= WEAK_HAND.maxFaces

const redeal = (table: TableState, actor: Actor, hand: readonly number[]): TableState => {
  const cards = [...hand].sort((left, right) => cardValue(left) - cardValue(right))
  const no = table.gameNo + 1
  const redeals = (table.game?.redeals ?? 0) + 1
  const name = table.seats.find((seat) => seat?.uid === actor.uid)?.name ?? '有位玩家'
  const game = { ...newGame(table, no, actor.now), redealOf: { uid: actor.uid, cards }, redeals }
  return withLog(
    { ...table, gameNo: no, game, updatedAt: actor.now },
    `第 ${table.gameNo} 局：${name} ${WEAK_HAND.name}（${cards.map(cardLabel).join(' ')}），重新派牌做第 ${no} 局。`,
  )
}

const checkHand = (table: TableState, actor: Actor, key: bigint): TableState => {
  if (pendingStep(table, actor.uid) !== 'check') throw new StaleActionError()
  const hand = readHand(table, actor.uid, key)?.map((entry) => entry.card)
  if (!hand) throw new Error('呢部機解唔到你啲牌。')
  const redeals = table.game?.redeals ?? 0
  if (isWeakHand(hand) && redeals < WEAK_HAND.maxRedeals) return redeal(table, actor, hand)
  if (table.game?.mustIncludeDiamond3) {
    return declareDiamond3(table, actor, hand.includes(DIAMOND3))
  }
  return passHandCheck(table, actor)
}

export { checkHand, isFace, isWeakHand }
