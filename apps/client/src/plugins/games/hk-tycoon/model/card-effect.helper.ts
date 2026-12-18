import { CHANCE_CARDS, CHEST_CARDS, type CardDeck, type EventCardSpec } from './cards.catalog.ts'
import { BOARD_SIZE, GO_SALARY, HOTEL_LEVEL, JAIL_TILE_ID } from './constants.ts'
import type { GameState, PlayerState } from './game.dto.ts'
import { deterministicIndex } from './rng.helper.ts'

interface CardApplyResult {
  readonly state: GameState
  readonly movedToTile: number | null
}

const updatePlayerByUid = (
  players: readonly PlayerState[],
  uid: string,
  change: (player: PlayerState) => PlayerState,
): readonly PlayerState[] => players.map((player) => (player.uid === uid ? change(player) : player))

const adjustCash = (
  players: readonly PlayerState[],
  uid: string,
  delta: number,
): readonly PlayerState[] =>
  updatePlayerByUid(players, uid, (player) => ({ ...player, cash: player.cash + delta }))

const drawDeckCard = (state: GameState, deck: CardDeck, salt: string): EventCardSpec => {
  const rawDeck = deck === 'chance' ? CHANCE_CARDS : CHEST_CARDS
  const pool = state.settings.hkEventsEnabled
    ? rawDeck
    : rawDeck.filter((card) => card.effect.kind !== 'typhoon8' && card.effect.kind !== 'rate-hike')
  const index = deterministicIndex(state.seed, `${state.revision}:${deck}:${salt}`, pool.length)
  return pool[index] ?? rawDeck[0]
}

const computeRepairFee = (
  state: GameState,
  actorUid: string,
  perHouse: number,
  perHotel: number,
): number => {
  let total = 0
  for (const own of Object.values(state.owned)) {
    if (own.ownerUid !== actorUid) continue
    total += own.houses === HOTEL_LEVEL ? perHotel : own.houses * perHouse
  }
  return total
}

const applyTransferEach = (
  state: GameState,
  actorUid: string,
  amount: number,
  direction: 'pay' | 'collect',
): GameState => {
  const peers = state.players.filter((player) => !player.bankrupt && player.uid !== actorUid)
  const deltaActor = (direction === 'collect' ? 1 : -1) * amount * peers.length
  const deltaPeer = direction === 'collect' ? -amount : amount
  const players = state.players.map((player) => {
    if (player.bankrupt) return player
    if (player.uid === actorUid) return { ...player, cash: player.cash + deltaActor }
    return { ...player, cash: player.cash + deltaPeer }
  })
  return { ...state, players }
}

const applyMoveEffect = (
  base: GameState,
  actorUid: string,
  effect: Extract<EventCardSpec['effect'], { kind: 'move-to' | 'move-delta' }>,
): CardApplyResult => {
  const actor = base.players.find((player) => player.uid === actorUid)
  if (!actor) return { state: base, movedToTile: null }
  if (effect.kind === 'move-to') {
    const passedGo = effect.passGo && effect.tileId < actor.pos
    const salary = passedGo ? GO_SALARY : 0
    const players = updatePlayerByUid(base.players, actorUid, (player) => ({
      ...player,
      pos: effect.tileId,
      cash: player.cash + salary,
    }))
    return { state: { ...base, players }, movedToTile: effect.tileId }
  }
  const nextPos = (((actor.pos + effect.steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE
  const players = updatePlayerByUid(base.players, actorUid, (player) => ({
    ...player,
    pos: nextPos,
  }))
  return { state: { ...base, players }, movedToTile: nextPos }
}

const applyCashCardEffect = (
  base: GameState,
  actorUid: string,
  effect: Extract<
    EventCardSpec['effect'],
    { kind: 'collect' | 'pay' | 'pay-each' | 'collect-each' | 'repairs' }
  >,
): GameState => {
  if (effect.kind === 'collect') {
    return { ...base, players: adjustCash(base.players, actorUid, effect.amount) }
  }
  if (effect.kind === 'pay') {
    return {
      ...base,
      players: adjustCash(base.players, actorUid, -effect.amount),
      pot: base.settings.freeParkingPot ? base.pot + effect.amount : base.pot,
    }
  }
  if (effect.kind === 'pay-each') return applyTransferEach(base, actorUid, effect.amount, 'pay')
  if (effect.kind === 'collect-each') {
    return applyTransferEach(base, actorUid, effect.amount, 'collect')
  }
  const fee = computeRepairFee(base, actorUid, effect.perHouse, effect.perHotel)
  return {
    ...base,
    players: adjustCash(base.players, actorUid, -fee),
    pot: base.settings.freeParkingPot ? base.pot + fee : base.pot,
  }
}

const applyCardEffect = (
  state: GameState,
  actorUid: string,
  card: EventCardSpec,
): CardApplyResult => {
  const base: GameState = {
    ...state,
    activeCard: { cardId: card.id, deck: card.deck, actorUid },
  }
  const effect = card.effect
  if (effect.kind === 'move-to' || effect.kind === 'move-delta') {
    return applyMoveEffect(base, actorUid, effect)
  }
  if (
    effect.kind === 'collect' ||
    effect.kind === 'pay' ||
    effect.kind === 'pay-each' ||
    effect.kind === 'collect-each' ||
    effect.kind === 'repairs'
  ) {
    return { state: applyCashCardEffect(base, actorUid, effect), movedToTile: null }
  }
  if (effect.kind === 'go-to-jail') {
    const players = updatePlayerByUid(base.players, actorUid, (player) => ({
      ...player,
      pos: JAIL_TILE_ID,
      jailTurns: 1,
      doublesStreak: 0,
    }))
    return { state: { ...base, players, phase: 'action' }, movedToTile: null }
  }
  if (effect.kind === 'jail-free') {
    const players = updatePlayerByUid(base.players, actorUid, (player) => ({
      ...player,
      jailFreeCards: player.jailFreeCards + 1,
    }))
    return { state: { ...base, players }, movedToTile: null }
  }
  return {
    state: { ...base, weather: effect.kind, weatherRoundsLeft: effect.rounds },
    movedToTile: null,
  }
}

export { adjustCash, applyCardEffect, drawDeckCard, updatePlayerByUid }
