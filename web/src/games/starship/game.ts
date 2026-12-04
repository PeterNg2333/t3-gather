import worldData from './content/world.json' with { type: 'json' }
import { species, moves, statsFor, fighterFor, usableMoves, genetics, learnedMoves, equippedMoves, effectiveStat, performMove, finishRound, selectOpponentMove, zeroEvs } from './combat.ts'
import type { Fighter, Genetics, Impact, Random, Stats } from './combat.ts'
export { species, moves, statsFor, usableMoves, learnedMoves, equippedMoves, natures } from './combat.ts'
export type { Fighter } from './combat.ts'
type Stage = { name: string; creatureId: string; level: number; boss?: boolean; documentedLevel?: boolean }
export type Planet = {
  id: string
  name: string
  originalName: string
  terrain: string
  summary: string
  requires?: { planetId: string; stage: number }
  stages: Stage[]
}

export type Creature = Genetics & { id: number; speciesId: string; level: number; xp: number; moveIds?: string[] }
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

export const planets: Planet[] = worldData.planets
export const source = worldData.historicalSource
export const captureWinsRequired = worldData.captureWinsRequired
const jstDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })

export function totalXpAtLevel(speciesId: string, level: number) {
  if (level <= 1) return 0
  // Growth types 3 and 4 are the original medium-slow and slow curves.
  return Math.max(0, Math.floor(species[speciesId].growthType === 4 ? 5 * level ** 3 / 4 : (6 * level ** 3 - 75 * level ** 2 + 500 * level - 700) / 5))
}

export function xpToNextLevel(creature: { speciesId: string; level: number }) {
  return creature.level >= 100 ? 0 : totalXpAtLevel(creature.speciesId, creature.level + 1) - totalXpAtLevel(creature.speciesId, creature.level)
}

export function dayInJapan(date = new Date()) {
  return jstDate.format(date)
}

export function newSave(random: Random = Math.random): Save {
  return {
    version: worldData.version,
    cleared: {},
    lastClearDay: null,
    roster: [{ id: 1, speciesId: worldData.starterId, level: worldData.starterLevel, xp: 0, ...genetics(random) }],
    wildWins: {},
    leadId: 1,
    capsules: 5,
  }
}

export function restoreSave(raw: string | null): Save {
  try {
    const saved = raw && JSON.parse(raw) as Save
    if (saved && [1, worldData.version].includes(saved.version) && Array.isArray(saved.roster)) {
      const aliases: Record<string, string> = worldData.legacySpecies
      const migrate = (id: string) => aliases[id] ?? id
      const legacy = saved.version === 1
      saved.roster = saved.roster.map(creature => {
        const normalized = { ...creature, speciesId: migrate(creature.speciesId), level: Math.max(1, Math.min(100, Math.floor(creature.level))), iv: creature.iv ?? 0, nature: creature.nature ?? 21, evs: { ...zeroEvs, ...creature.evs } }
        normalized.xp = normalized.level === 100 ? 0 : legacy ? Math.floor(Math.min(29, Math.max(0, creature.xp)) / 30 * xpToNextLevel(normalized)) : Math.min(Math.max(0, creature.xp), xpToNextLevel(normalized) - 1)
        normalized.moveIds = equippedMoves(normalized)
        return normalized
      })
      if (saved.battle) {
        saved.battle.player.speciesId = migrate(saved.battle.player.speciesId)
        saved.battle.opponent.speciesId = migrate(saved.battle.opponent.speciesId)
        for (const side of ['player', 'opponent'] as const) {
          const fighter = saved.battle[side]
          if (legacy) {
            const oldBase: Record<string, number> = { 'fire-monkey': 22, 'flame-monkey': 26, 'blazing-ape': 34, pippi: 16, 'bean-sprout': 17, 'mushroom-boss': 34, bel: 19 }
            const oldMax = oldBase[fighter.speciesId] + (fighter.level - 1) * 2
            const replacement = fighterFor(side === 'player' ? saved.roster.find(item => item.id === saved.leadId)! : { ...fighter, iv: 0, nature: 21, evs: { ...zeroEvs } })
            replacement.hp = Math.max(fighter.hp > 0 ? 1 : 0, Math.min(replacement.hp, Math.round(replacement.hp * fighter.hp / oldMax)))
            saved.battle[side] = replacement
          } else if (fighter.moves.some(slot => !moves[slot.id] || !learnedMoves(fighter).includes(slot.id))) throw new Error('Invalid saved moves')
        }
        if (legacy) saved.battle.log = [...saved.battle.log, 'Original Seer battle data loaded; HP ratio retained and original move PP restored.']
      }
      saved.version = worldData.version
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

export function setCreatureMoves(save: Save, id: number, moveIds: string[]): Save {
  if ((save.battle && !save.battle.result) || moveIds.length < 1 || moveIds.length > 4 || new Set(moveIds).size !== moveIds.length) return save
  const creature = save.roster.find(item => item.id === id)
  if (!creature || moveIds.some(moveId => !learnedMoves(creature).includes(moveId))) return save
  return { ...save, roster: save.roster.map(item => item.id === id ? { ...item, moveIds } : item) }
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

export function startBattle(save: Save, planet: Planet, stage: number, day: string, random: Random = Math.random): Save {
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
      player: fighterFor(active),
      opponent: fighterFor({ speciesId: encounter.creatureId, level: encounter.level, ...genetics(random) }),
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

function reward(save: Save, battle: Battle, result: 'won' | 'caught', day: string): Save {
  const encounter = encounterFor(battle)
  const firstClear = (save.cleared[battle.planetId] ?? 0) < battle.stage && save.lastClearDay !== day
  const earnedXp = result === 'won' ? Math.floor(species[battle.opponent.speciesId].yieldingExp * battle.opponent.level / 7) : 0
  let leveled = false
  const roster = save.roster.map(creature => {
    if (creature.id !== save.leadId) return creature
    let xp = creature.xp + earnedXp
    let level = creature.level
    while (level < 100 && xp >= xpToNextLevel({ ...creature, level })) {
      xp -= xpToNextLevel({ ...creature, level })
      level++
    }
    leveled = level > creature.level
    const evs: Partial<Stats> = { ...zeroEvs, ...creature.evs }
    if (result === 'won') for (const [stat, gain] of Object.entries(species[battle.opponent.speciesId].evYield)) {
      const key = stat as keyof Stats
      evs[key] = (evs[key] ?? 0) + Math.max(0, Math.min(gain, 255 - (evs[key] ?? 0), 510 - Object.values(evs).reduce((sum, value) => sum + value, 0)))
    }
    return { ...creature, level, xp: level === 100 ? 0 : xp, evs }
  })
  if (result === 'caught') {
    roster.push({ id: Math.max(...roster.map(item => item.id)) + 1, speciesId: battle.opponent.speciesId, level: battle.opponent.level, xp: 0, iv: battle.opponent.iv, nature: battle.opponent.nature, evs: { ...zeroEvs } })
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

export function useMove(save: Save, moveId: string, day: string, random: Random = Math.random): Save {
  const current = save.battle
  if (!current || current.result || !usableMoves(current.player).some(move => move.id === moveId && move.remaining > 0)) return save
  const reply = selectOpponentMove(current.opponent, current.player, random)
  const priority = (moves[moveId]?.priority ?? 0) - (moves[reply]?.priority ?? 0)
  const speed = effectiveStat(current.player, 'speed') - effectiveStat(current.opponent, 'speed')
  const playerFirst = priority ? priority > 0 : speed ? speed > 0 : random() < 0.5
  const order = playerFirst ? ['player', 'opponent'] as const : ['opponent', 'player'] as const
  const impacts: Impact[] = []
  const battle = { ...current, log: current.log.slice(-5), impacts }
  for (const side of order) {
    const target = side === 'player' ? 'opponent' : 'player'
    const attack = performMove(battle[side], battle[target], side === 'player' ? moveId : reply, battle.turn, random)
    battle[side] = attack.attacker
    battle[target] = attack.defender
    battle.log.push(...attack.lines)
    impacts.push({ from: side, type: attack.type, damage: attack.damage, label: attack.label })
    if (!battle.player.hp || !battle.opponent.hp) return resolveFaint(save, battle, day)
  }
  for (const side of ['player', 'opponent'] as const) {
    const end = finishRound(battle[side])
    battle[side] = end.fighter
    if (end.damage) battle.log.push(`${species[battle[side].speciesId].name} lost ${end.damage} HP to burn/poison.`)
  }
  if (!battle.player.hp || !battle.opponent.hp) return resolveFaint(save, battle, day)
  battle.turn += 1
  return { ...save, battle }
}

function resolveFaint(save: Save, battle: Battle, day: string): Save {
  return battle.player.hp === 0 ? { ...save, battle: { ...battle, result: 'lost', log: [...battle.log, 'Your lead fainted. You can retry the stage.'] } } : reward(save, battle, 'won', day)
}

export function captureAt(battle: Battle) {
  // The requested two-win campaign rule guarantees capture after any HP damage.
  return !encounterFor(battle).boss && species[battle.opponent.speciesId].catchRate > 0 ? statsFor(battle.opponent).hp - 1 : undefined
}

export function capture(save: Save, day: string): Save {
  const battle = save.battle
  if (!battle || battle.result || save.capsules < 1 || (save.wildWins[battle.opponent.speciesId] ?? 0) < captureWinsRequired) return save
  const threshold = captureAt(battle)
  if (threshold === undefined || battle.opponent.hp > threshold) return save
  return reward(save, { ...battle, impacts: [], log: [...battle.log, `${species[battle.opponent.speciesId].name} joined your squad.`] }, 'caught', day)
}
