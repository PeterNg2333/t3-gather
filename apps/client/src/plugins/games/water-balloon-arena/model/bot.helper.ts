import type { ArenaFrame, Controls, Move, Player } from './arena.dto.ts'
import { BALLOON_MS, WALLS } from './constants.ts'
import { distance, neighbors } from './grid.helper.ts'
import { canPlaceBalloon, canUpgrade, resolveBursts } from './rules.helper.ts'

const COMPUTER_UID = 'arena-computer'
const COMPUTER_AVATAR = { presetId: 'avatar-5' }
const BOT_PLAN_MS = 180
const IDLE: Controls = { direction: null, place: false }
type Route = { cell: number; direction: Move | null; distance: number }
type Plan = {
  bot: Player
  opponent: Player
  routes: Route[]
  safeRoutes: Route[]
  danger: Set<number>
}

const findRoutes = (start: number, blocked: ReadonlySet<number>) => {
  const routes: Route[] = [{ cell: start, direction: null, distance: 0 }]
  const visited = new Set([start])
  for (const route of routes) {
    const open = neighbors(route.cell).filter(
      ({ cell }) => !blocked.has(cell) && !visited.has(cell),
    )
    for (const next of open) {
      visited.add(next.cell)
      routes.push({
        cell: next.cell,
        direction: route.direction ?? next.direction,
        distance: route.distance + 1,
      })
    }
  }
  return routes
}

const move = (route: Route | undefined): Controls => ({
  direction: route?.direction ?? null,
  place: false,
})

/* @bypass maintainable/single-use-helper -- Keeps the placement decision apart from movement. */
const worthPlacing = (state: ArenaFrame, { bot, opponent, routes, danger }: Plan) => {
  if (!canPlaceBalloon(state.balloons, bot)) return false
  const burst = state.elapsed + BALLOON_MS
  const placed = { uid: bot.uid, cell: bot.cell, range: bot.power.range, burstsAt: burst }
  const blast = resolveBursts([...state.balloons, placed], state.crates, burst).splash
  const escape = routes.some(
    ({ cell, distance }) => distance <= 5 && !danger.has(cell) && !blast.has(cell),
  )
  const target = blast.has(opponent.cell) || state.crates.some((cell) => blast.has(cell))
  return escape && target
}

/* @bypass maintainable/single-use-helper -- Separates reading the board from choosing a move. */
const preparePlan = (state: ArenaFrame): Plan | null => {
  const bot = state.players.find((player) => player.uid === COMPUTER_UID)
  const opponent = state.players.find(
    (player) => player.uid !== COMPUTER_UID && player.status !== 'out',
  )
  if (!bot || !opponent || bot.status !== 'ready') return null
  const balloons = state.balloons.map(({ cell }) => cell)
  const blocked = new Set([...WALLS, ...state.crates, ...balloons, opponent.cell])
  const danger = resolveBursts(state.balloons, state.crates, Infinity).splash
  for (const cell of state.splashes) danger.add(cell)
  return {
    bot,
    opponent,
    danger,
    routes: findRoutes(bot.cell, blocked),
    safeRoutes: findRoutes(bot.cell, new Set([...blocked, ...danger])),
  }
}

const planBot = (state: ArenaFrame): Controls => {
  const plan = preparePlan(state)
  if (!plan) return IDLE
  const { bot, opponent, routes, safeRoutes, danger } = plan
  if (danger.has(bot.cell)) return move(routes.find(({ cell }) => !danger.has(cell)) ?? routes[1])
  const pickup = safeRoutes.find(({ cell }) =>
    state.pickups.some((item) => item.cell === cell && canUpgrade(bot, item.kind)),
  )
  if (pickup?.direction) return move(pickup)
  if (worthPlacing(state, plan)) return { direction: null, place: true }
  const approach = safeRoutes.find((route) => distance(route.cell, opponent.cell) === 1)
  if (opponent.status === 'trapped' && approach) return move(approach)
  return move(
    approach ??
      safeRoutes.find(
        (route) =>
          route.direction !== null &&
          neighbors(route.cell).some(({ cell }) => state.crates.includes(cell)),
      ),
  )
}

export { BOT_PLAN_MS, COMPUTER_AVATAR, COMPUTER_UID, planBot }
