import type { AnyGamePlugin, HostApi } from '@/kernel/sdk.ts'

const resolveCardHallGames = (
  games: Readonly<Record<string, AnyGamePlugin>>,
  gameIds: readonly string[],
): readonly AnyGamePlugin[] => {
  const choices: AnyGamePlugin[] = []
  for (const id of gameIds) {
    const game = games[id]
    if (game) choices.push(game)
  }
  return choices
}

const launchCardHallGame = (host: HostApi, game: AnyGamePlugin): void => {
  host.closeModal()
  host.launchGame(game.id, game.defaultRoomId)
}

export { launchCardHallGame, resolveCardHallGames }
