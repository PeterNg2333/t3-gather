import type { Game } from '@/plugins/games/big-two/model/table.dto.ts'

interface LastCardCall {
  key: string
  uid: string
  afterBanner: boolean
}

const lastCardCall = (game: Game | null): LastCardCall | null => {
  if (game?.phase !== 'play') return null
  const oneLeft = new Set(
    game.players.filter((player) => player.cardCount === 1).map((player) => player.uid),
  )
  const record = game.plays.findLast((entry) => entry.cards !== null && oneLeft.has(entry.uid))
  if (!record) return null
  return {
    key: `${game.no}:${record.uid}`,
    uid: record.uid,
    afterBanner: game.topPlay?.combo.size === 5,
  }
}

export { lastCardCall }
export type { LastCardCall }
