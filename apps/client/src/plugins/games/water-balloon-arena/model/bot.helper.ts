import type { ArenaFrame, Move } from './arena.dto.ts'
import { burstsAt, step, type Controls } from './arena.reducer.ts'
import { BALLOON_MS, DIRECTIONS, MAX_POWER, WALLS, WIDTH } from './constants.ts'

const COMPUTER_UID = 'arena-computer'
const COMPUTER_AVATAR = { presetId: 'avatar-5' }
const BOT_PLAN_MS = 180
const IDLE: Controls = { direction: null, place: false }
type Route = { cell: number; direction: Move | null; distance: number }

const neighbors = (cell: number) =>
  DIRECTIONS.flatMap((direction) => {
    const next = step(cell, direction)
    return next === null ? [] : [{ cell: next, direction }]
  })

const distance = (a: number, b: number) =>
  Math.abs((a % WIDTH) - (b % WIDTH)) + Math.abs(Math.floor(a / WIDTH) - Math.floor(b / WIDTH))

const findRoutes = (start: number, blocked: ReadonlySet<number>) => {
  const routes: Route[] = [{ cell: start, direction: null, distance: 0 }]
  const visited = new Set([start])
  for (const route of routes) {
    for (const next of neighbors(route.cell)) {
      if (blocked.has(next.cell) || visited.has(next.cell)) continue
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

type Player = ArenaFrame['players'][number]
type Plan = {
  bot: Player
  opponent: Player
  routes: Route[]
  safeRoutes: Route[]
  danger: Set<number>
}

const move = (route: Route | undefined): Controls => ({
  direction: route?.direction ?? null,
  place: false,
})

const wantsPickup = (state: ArenaFrame, bot: Player, cell: number) =>
  state.pickups.some((item) => item.cell === cell && bot.power[item.kind] < MAX_POWER[item.kind])

const canPlace = (state: ArenaFrame, bot: Player) =>
  !state.balloons.some(({ cell }) => cell === bot.cell) &&
  state.balloons.filter(({ uid }) => uid === bot.uid).length < bot.power.capacity

const worthPlacing = (state: ArenaFrame, { bot, opponent, routes, danger }: Plan) => {
  if (!canPlace(state, bot)) return false
  const burst = state.elapsed + BALLOON_MS
  const placed = { uid: bot.uid, cell: bot.cell, range: bot.power.range, burstsAt: burst }
  const blast = burstsAt([...state.balloons, placed], state.crates, burst).splash
  const escape = routes.some(
    ({ cell, distance }) => distance <= 5 && !danger.has(cell) && !blast.has(cell),
  )
  const target = blast.has(opponent.cell) || state.crates.some((cell) => blast.has(cell))
  return escape && target
}

const besideCrate = (state: ArenaFrame, route: Route) =>
  route.direction !== null && neighbors(route.cell).some(({ cell }) => state.crates.includes(cell))

const preparePlan = (state: ArenaFrame): Plan | null => {
  const bot = state.players.find((player) => player.uid === COMPUTER_UID)
  const opponent = state.players.find(
    (player) => player.uid !== COMPUTER_UID && player.status !== 'out',
  )
  if (!bot || !opponent || bot.status !== 'ready') return null
  const balloons = state.balloons.map(({ cell }) => cell)
  const blocked = new Set([...WALLS, ...state.crates, ...balloons, opponent.cell])
  const danger = burstsAt(state.balloons, state.crates, Infinity).splash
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
  const pickup = safeRoutes.find(({ cell }) => wantsPickup(state, bot, cell))
  if (pickup?.direction) return move(pickup)
  if (worthPlacing(state, plan)) return { direction: null, place: true }
  const approach = safeRoutes.find((route) => distance(route.cell, opponent.cell) === 1)
  if (opponent.status === 'trapped' && approach) return move(approach)
  return move(approach ?? safeRoutes.find((route) => besideCrate(state, route)))
}

export { BOT_PLAN_MS, COMPUTER_AVATAR, COMPUTER_UID, planBot }
