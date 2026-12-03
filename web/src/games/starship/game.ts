import creatureData from './content/creatures.json' with { type: 'json' }
import moveData from './content/moves.json' with { type: 'json' }
import worldData from './content/world.json' with { type: 'json' }

type Stats = {
  hp: number
  attack: number
  defense: number
  specialAttack: number
  specialDefense: number
  speed: number
}

type Species = {
  name: string
  originalName?: string
  type: string
  portrait: string
  stats: Stats
  learnset: { level: number; moveId: string }[]
  captureAt?: number
  evolvesAt?: number
  evolvesTo?: string
}

type Move = { name: string; type: string; category: string; power: number; pp: number; nonlethal?: boolean }
type Stage = { name: string; creatureId: string; level: number; xp: number; boss?: boolean; documentedLevel?: boolean }
export type Planet = {
  id: string
  name: string
  originalName: string
  terrain: string
  summary: string
  requires?: { planetId: string; stage: number }
  stages: Stage[]
}

export type Creature = { id: number; speciesId: string; level: number; xp: number }
export type Fighter = { speciesId: string; level: number; hp: number; moves: { id: string; pp: number }[] }
type Impact = { from: 'player' | 'opponent'; type: string; damage: number }
export type Battle = {
  planetId: string
  stage: number
  turn: number
  player: Fighter
  opponent: Fighter
  log: string[]
  impacts?: Impact[]
  result?: 'won' | 'caught' | 'lost'
  firstClear?: boolean
}

export type Save = {
  version: number
  cleared: Record<string, number>
  lastClearDay: string | null
  roster: Creature[]
  wildWins: Record<string, number>
  leadId: number
  capsules: number
  battle?: Battle
}

export const species: Record<string, Species> = creatureData
export const moves: Record<string, Move> = moveData
export const planets: Planet[] = worldData.planets
export const source = worldData.historicalSource
export const xpPerLevel = worldData.xpPerLevel
export const captureWinsRequired = worldData.captureWinsRequired
const typeMatchups: Record<string, Record<string, number>> = worldData.typeMatchups
const jstDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })
const fallbackMove: Move = { name: 'Struggle', type: 'neutral', category: 'physical', power: 4, pp: 0 }

export function dayInJapan(date = new Date()) {
  return jstDate.format(date)
}

export function newSave(): Save {
  return {
    version: worldData.version,
    cleared: {},
    lastClearDay: null,
    roster: [{ id: 1, speciesId: worldData.starterId, level: worldData.starterLevel, xp: 0 }],
    wildWins: {},
    leadId: 1,
    capsules: 5,
  }
}

export function restoreSave(raw: string | null): Save {
  try {
    const saved = raw && JSON.parse(raw) as Save
    if (saved && Array.isArray(saved.roster)) {
      const aliases: Record<string, string> = worldData.legacySpecies
      const migrate = (id: string) => aliases[id] ?? id
      saved.roster = saved.roster.map(creature => ({ ...creature, speciesId: migrate(creature.speciesId) }))
      if (saved.battle) {
        saved.battle.player.speciesId = migrate(saved.battle.player.speciesId)
        saved.battle.opponent.speciesId = migrate(saved.battle.opponent.speciesId)
      }
    }
    if (saved && saved.version === worldData.version && saved.cleared && Array.isArray(saved.roster)
      && saved.roster.length && saved.roster.every(creature => species[creature.speciesId])
      && saved.roster.some(creature => creature.id === saved.leadId)
      && (!saved.battle || (planets.find(planet => planet.id === saved.battle?.planetId)?.stages[saved.battle.stage - 1]
        && species[saved.battle.player.speciesId] && species[saved.battle.opponent.speciesId]))) {
      return { ...saved, wildWins: saved.wildWins ?? {} }
    }
  } catch {
    return newSave()
  }
  return newSave()
}

export function lead(save: Save) {
  return save.roster.find(creature => creature.id === save.leadId) ?? save.roster[0]
}

export function setLead(save: Save, id: number) {
  if (save.battle && !save.battle.result) return save
  return save.roster.some(creature => creature.id === id) ? { ...save, leadId: id } : save
}

export function statsFor(creature: { speciesId: string; level: number }): Stats {
  const base = species[creature.speciesId].stats
  const growth = Math.floor(creature.level / 2)
  return {
    hp: base.hp + (creature.level - 1) * 2,
    attack: base.attack + growth,
    defense: base.defense + growth,
    specialAttack: base.specialAttack + growth,
    specialDefense: base.specialDefense + growth,
    speed: base.speed + growth,
  }
}

export function evolutionOf(creature: Creature) {
  const entry = species[creature.speciesId]
  return entry.evolvesTo && entry.evolvesAt && creature.level >= entry.evolvesAt ? entry.evolvesTo : undefined
}

export function evolve(save: Save, id: number): Save {
  if (save.battle && !save.battle.result) return save
  return {
    ...save,
    roster: save.roster.map(creature => {
      const target = creature.id === id && evolutionOf(creature)
      return target ? { ...creature, speciesId: target } : creature
    }),
  }
}

export function planetOpen(save: Save, planet: Planet) {
  const requirement = planet.requires
  return planet.stages.length > 0 && (!requirement || (save.cleared[requirement.planetId] ?? 0) >= requirement.stage)
}

export function stageStatus(save: Save, planet: Planet, stage: number, day: string) {
  const cleared = save.cleared[planet.id] ?? 0
  if (!planetOpen(save, planet) || !planet.stages[stage - 1] || stage > cleared + 1) return 'locked'
  if (stage <= cleared) return 'cleared'
  return save.lastClearDay === day ? 'daily-limit' : 'ready'
}

function fighterFor(speciesId: string, level: number): Fighter {
  const learned = species[speciesId].learnset.filter(entry => entry.level <= level).slice(-4)
  return {
    speciesId,
    level,
    hp: statsFor({ speciesId, level }).hp,
    moves: learned.map(({ moveId }) => ({ id: moveId, pp: moves[moveId].pp })),
  }
}

export function startBattle(save: Save, planet: Planet, stage: number, day: string): Save {
  const status = stageStatus(save, planet, stage, day)
  if ((save.battle && !save.battle.result) || (status !== 'ready' && status !== 'cleared')) return save
  const encounter = planet.stages[stage - 1]
  const active = lead(save)
  return {
    ...save,
    battle: {
      planetId: planet.id,
      stage,
      turn: 1,
      player: fighterFor(active.speciesId, active.level),
      opponent: fighterFor(encounter.creatureId, encounter.level),
      log: [encounter.boss ? 'Boss challenge started.' : `A wild ${species[encounter.creatureId].name} appeared.`],
    },
  }
}

export function makeExample(key: keyof typeof worldData.examples, day: string) {
  const entry = worldData.examples[key]
  const planet = planets.find(item => item.id === entry.planetId)
  const save = newSave()
  if (!planet) return save
  save.cleared[planet.id] = entry.stage - 1
  if (planet.requires) save.cleared[planet.requires.planetId] = planet.requires.stage
  save.roster[0].level = entry.level
  if ('creatureId' in entry) save.roster[0].speciesId = entry.creatureId
  return startBattle(save, planet, entry.stage, day)
}

export function encounterFor(battle: Battle) {
  return planets.find(planet => planet.id === battle.planetId)!.stages[battle.stage - 1]
}

export function usableMoves(fighter: Fighter) {
  if (fighter.moves.some(slot => slot.pp > 0)) {
    return fighter.moves.map(slot => ({ ...moves[slot.id], id: slot.id, remaining: slot.pp }))
  }
  return [{ ...fallbackMove, id: 'struggle', remaining: 1 }]
}

function hit(attacker: Fighter, defender: Fighter, moveId: string) {
  const move = moves[moveId] ?? fallbackMove
  const attack = statsFor(attacker)
  const defense = statsFor(defender)
  const difference = move.category === 'physical'
    ? attack.attack - defense.defense
    : attack.specialAttack - defense.specialDefense
  const multiplier = typeMatchups[move.type]?.[species[defender.speciesId].type] ?? 1
  const damage = Math.max(1, Math.floor((move.power + difference) * multiplier))
  const dealt = Math.min(damage, defender.hp - Number(Boolean(move.nonlethal)))
  return {
    attacker: { ...attacker, moves: attacker.moves.map(slot => slot.id === moveId ? { ...slot, pp: slot.pp - 1 } : slot) },
    defender: { ...defender, hp: defender.hp - dealt },
    type: move.type,
    damage: dealt,
    line: `${species[attacker.speciesId].name} used ${move.name} for ${dealt} damage.${multiplier > 1 ? ' Super effective!' : multiplier < 1 ? ' Resisted.' : ''}`,
  }
}

function reward(save: Save, battle: Battle, result: 'won' | 'caught', day: string): Save {
  const encounter = encounterFor(battle)
  const firstClear = (save.cleared[battle.planetId] ?? 0) < battle.stage && save.lastClearDay !== day
  const earnedXp = firstClear ? encounter.xp : Math.ceil(encounter.xp / 3)
  let leveled = false
  const roster = save.roster.map(creature => {
    if (creature.id !== save.leadId) return creature
    const xp = creature.xp + earnedXp
    const levels = Math.floor(xp / xpPerLevel)
    leveled = levels > 0
    return { ...creature, level: creature.level + levels, xp: xp % xpPerLevel }
  })
  if (result === 'caught') {
    roster.push({ id: roster.length + 1, speciesId: battle.opponent.speciesId, level: battle.opponent.level, xp: 0 })
  }
  const summary = `+${earnedXp} XP.${leveled ? ' Your lead leveled up.' : ''}${firstClear ? ' Stage cleared. +1 capsule.' : ''}`
  return {
    ...save,
    roster,
    wildWins: result === 'won' && !encounter.boss
      ? { ...save.wildWins, [battle.opponent.speciesId]: (save.wildWins[battle.opponent.speciesId] ?? 0) + 1 }
      : save.wildWins,
    cleared: firstClear ? { ...save.cleared, [battle.planetId]: battle.stage } : save.cleared,
    lastClearDay: firstClear ? day : save.lastClearDay,
    capsules: save.capsules + Number(firstClear) - Number(result === 'caught'),
    battle: { ...battle, result, firstClear, log: [...battle.log, summary] },
  }
}

export function useMove(save: Save, moveId: string, day: string): Save {
  const current = save.battle
  if (!current || current.result || !usableMoves(current.player).some(move => move.id === moveId && move.remaining > 0)) return save
  const opponentMoves = usableMoves(current.opponent).filter(move => move.remaining > 0)
  const reply = opponentMoves.reduce((best, move) => move.power > best.power ? move : best)
  const playerFirst = statsFor(current.player).speed >= statsFor(current.opponent).speed
  const order = playerFirst ? ['player', 'opponent'] as const : ['opponent', 'player'] as const
  const impacts: Impact[] = []
  const battle = { ...current, log: current.log.slice(-5), impacts }
  for (const side of order) {
    const target = side === 'player' ? 'opponent' : 'player'
    const attack = hit(battle[side], battle[target], side === 'player' ? moveId : reply.id)
    battle[side] = attack.attacker
    battle[target] = attack.defender
    battle.log.push(attack.line)
    impacts.push({ from: side, type: attack.type, damage: attack.damage })
    if (battle[target].hp === 0) {
      return target === 'opponent' ? reward(save, battle, 'won', day)
        : { ...save, battle: { ...battle, result: 'lost', log: [...battle.log, 'Your lead fainted. You can retry the stage.'] } }
    }
  }
  battle.turn += 1
  return { ...save, battle }
}

export function captureAt(battle: Battle) {
  const threshold = species[battle.opponent.speciesId].captureAt
  return !encounterFor(battle).boss && threshold !== undefined ? Math.floor(statsFor(battle.opponent).hp * threshold) : undefined
}

export function capture(save: Save, day: string): Save {
  const battle = save.battle
  if (!battle || battle.result || save.capsules < 1 || (save.wildWins[battle.opponent.speciesId] ?? 0) < captureWinsRequired) return save
  const threshold = captureAt(battle)
  if (threshold === undefined || battle.opponent.hp > threshold) return save
  return reward(save, { ...battle, impacts: [], log: [...battle.log, `${species[battle.opponent.speciesId].name} joined your squad.`] }, 'caught', day)
}
