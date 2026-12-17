import { BUY_IN_MULTIPLIER, HAND_SIZE } from './constants.ts'
import type { BigTwoOptions, GameResult } from './table.dto.ts'

interface Loser {
  uid: string
  cardsLeft: number
}

const multiplierFor = (cardsLeft: number, options: BigTwoOptions) => {
  if (cardsLeft <= 0) return 1
  if (options.chaoTable === 'wide') {
    if (cardsLeft <= 7) return 1
    if (cardsLeft <= 9) return 2
    if (cardsLeft <= 12) return 3
    return 4
  }
  if (cardsLeft <= 9) return 1
  if (cardsLeft <= 12) return 2
  return 4
}

const coverPoints = (options: BigTwoOptions) => multiplierFor(HAND_SIZE, options) * HAND_SIZE

const coverCoins = (pointValue: number, options: BigTwoOptions) => coverPoints(options) * pointValue

const buyInRange = (pointValue: number, options: BigTwoOptions) => {
  const min = coverCoins(pointValue, options)
  return { min, max: min * BUY_IN_MULTIPLIER.max }
}

const scoreGame = (
  winnerUid: string,
  players: readonly Loser[],
  options: BigTwoOptions,
  pointValue: number,
): GameResult[] => {
  const pointsByUid = new Map(
    players.map((player) => [
      player.uid,
      player.uid === winnerUid ? 0 : multiplierFor(player.cardsLeft, options) * player.cardsLeft,
    ]),
  )
  const total = [...pointsByUid.values()].reduce((sum, value) => sum + value, 0)
  const count = players.length
  return players.map((player) => {
    const points = pointsByUid.get(player.uid) ?? 0
    const net =
      options.settlement === 'pairwise'
        ? total - count * points
        : player.uid === winnerUid
          ? total
          : -points
    return {
      uid: player.uid,
      cardsLeft: player.cardsLeft,
      multiplier: player.uid === winnerUid ? 1 : multiplierFor(player.cardsLeft, options),
      points,
      net,
      coins: net * pointValue,
    }
  })
}

export { buyInRange, coverCoins, coverPoints, multiplierFor, scoreGame }
export type { Loser }
