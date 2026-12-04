import worldData from './content/world.json' with { type: 'json' }
import { species, moves, bosses, rulesFor, statsFor, fighterFor, usableMoves, genetics, learnedMoves, equippedMoves, effectiveStat, performMove, finishRound, selectOpponentMove, zeroEvs } from './combat.ts'
import type { Fighter, Genetics, Impact, Random, Stats } from './combat.ts'
export { species, moves, bosses, statsFor, usableMoves, learnedMoves, equippedMoves, natures, battleType } from './combat.ts'
export type { Fighter } from './combat.ts'
type Stage = { name: string; creatureId: string; level: number; boss?: boolean; bossId?: string; documentedLevel?: boolean; locationPlanetId?: string }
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
  team?: Record<number, Fighter>
  activeId?: number
  awaitingSwitch?: boolean
}
export type Essence = { id: string; speciesId: string; level: number; hours: number; labClaim?: boolean; readyAt?: number }

export type Save = {
  version: number
  cleared: Record<string, number>
  lastClearDay: string | null
  roster: Creature[]
  wildWins: Record<string, number>
  leadId: number
  capsules: number
  storedXp: number
  claimedTasks: string[]
  claimedBossRewards: string[]
  essences: Essence[]
  items: Record<string, number>
  supplies: { hpPotions: number; ppPotions: number }
  battle?: Battle
}

export const planets: Planet[] = worldData.planets
export const source = worldData.historicalSource
export const captureWinsRequired = worldData.captureWinsRequired
const jstDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })

export function totalXpAtLevel(speciesId: string, level: number) {
  if (level <= 1) return 0
  // Original growth types: 3 medium-slow, 4 slow, 5 cubic.
  const growth = species[speciesId].growthType
  return Math.max(0, Math.floor(growth === 4 ? 5 * level ** 3 / 4 : growth === 5 ? level ** 3 : (6 * level ** 3 - 75 * level ** 2 + 500 * level - 700) / 5))
}

export function xpToNextLevel(creature: { speciesId: string; level: number }) {
  return creature.level >= 100 ? 0 : totalXpAtLevel(creature.speciesId, creature.level + 1) - totalXpAtLevel(creature.speciesId, creature.level)
}

export function battleXpFor(opponent: { speciesId: string; level: number; bossId?: string }) {
  const boss = opponent.bossId && bosses[opponent.bossId]
  if (boss && boss.speciesId === opponent.speciesId && boss.level === opponent.level) return boss.battleXp
  // Matches published 2009 Pippi/Bei Er awards; other legacy yields still need dated evidence.
  return Math.floor(species[opponent.speciesId].yieldingExp * opponent.level / 7)
}

function addExperience(creature: Creature, amount: number): Creature {
  let xp = creature.xp + amount
  let level = creature.level
  while (level < 100 && xp >= xpToNextLevel({ ...creature, level })) {
    xp -= xpToNextLevel({ ...creature, level })
    level++
  }
  return { ...creature, level, xp: level === 100 ? 0 : xp }
}

export function assignStoredXp(save: Save, id: number, amount: number): Save {
  if ((save.battle && !save.battle.result) || !Number.isSafeInteger(amount) || amount <= 0 || amount > save.storedXp) return save
  const creature = save.roster.find(item => item.id === id)
  if (!creature || creature.level >= 100) return save
  const remaining = totalXpAtLevel(creature.speciesId, 100) - totalXpAtLevel(creature.speciesId, creature.level) - creature.xp
  const used = Math.min(amount, remaining)
  return { ...save, storedXp: save.storedXp - used, roster: save.roster.map(item => item.id === id ? addExperience(item, used) : item) }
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
    storedXp: 0,
    claimedTasks: [],
    claimedBossRewards: [],
    essences: [],
    items: {},
    supplies: { hpPotions: worldData.missionSupplies.hpPotions, ppPotions: worldData.missionSupplies.ppPotions },
  }
}

export function restoreSave(raw: string | null): Save {
  try {
    const saved = raw && JSON.parse(raw) as Save
    if (saved && [1, 2, 3, worldData.version].includes(saved.version) && Array.isArray(saved.roster)) {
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
        const encounter = encounterFor(saved.battle)
        if (encounter.bossId && saved.battle.opponent.bossId !== encounter.bossId) {
          const opponent = saved.battle.opponent
          const previousMax = statsFor(opponent).hp
          opponent.bossId = encounter.bossId
          opponent.hp = Math.max(opponent.hp > 0 ? 1 : 0, Math.min(statsFor(opponent).hp, Math.round(opponent.hp / previousMax * statsFor(opponent).hp)))
          saved.battle.log = [...saved.battle.log, 'Historical boss HP loaded; remaining HP ratio retained.']
        }
        if (legacy) saved.battle.log = [...saved.battle.log, 'Original Seer battle data loaded; HP ratio retained and original move PP restored.']
        if (!saved.battle.team) {
          const active = saved.roster.find(item => item.id === saved.leadId)!
          saved.battle.activeId = saved.leadId
          saved.battle.team = Object.fromEntries([active, ...saved.roster.filter(item => item.id !== saved.leadId)].slice(0, 6).map(item => [item.id, item.id === saved.leadId ? saved.battle!.player : fighterFor(item)]))
        }
      }
      saved.storedXp = Number.isSafeInteger(saved.storedXp) && saved.storedXp >= 0 ? saved.storedXp : 0
      const taskIds = Object.values(bosses).flatMap(boss => boss.noviceTask ? [boss.noviceTask.id] : [])
      saved.claimedTasks = Array.isArray(saved.claimedTasks) ? [...new Set(saved.claimedTasks.filter(id => taskIds.includes(id)))] : []
      saved.claimedBossRewards = Array.isArray(saved.claimedBossRewards) ? [...new Set(saved.claimedBossRewards)] : []
      saved.essences = Array.isArray(saved.essences) ? saved.essences.filter(item => species[item.speciesId]) : []
      saved.items = saved.items ?? {}
      saved.supplies = saved.supplies ?? { hpPotions: worldData.missionSupplies.hpPotions, ppPotions: worldData.missionSupplies.ppPotions }
      saved.version = worldData.version
    }
    if (saved && saved.version === worldData.version && saved.cleared && Array.isArray(saved.roster)
      && saved.roster.length && saved.roster.every(creature => species[creature.speciesId])
      && saved.roster.some(creature => creature.id === saved.leadId)
      && (!saved.battle || (planets.find(planet => planet.id === saved.battle?.planetId)?.stages[saved.battle.stage - 1]
        && species[saved.battle.player.speciesId] && species[saved.battle.opponent.speciesId]))) {
      let restored = { ...saved, wildWins: saved.wildWins ?? {} }
      for (const planet of planets) for (const [index, stage] of planet.stages.entries()) {
        if (stage.bossId && (saved.cleared[planet.id] ?? 0) > index) restored = grantBossCreature(restored, stage.bossId)
      }
      return restored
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
  const boss = encounter.bossId && bosses[encounter.bossId]
  if (encounter.boss && (!boss || boss.speciesId !== encounter.creatureId || boss.level !== encounter.level)) return save
  const active = lead(save)
  return {
    ...save,
    battle: {
      planetId: planet.id,
      stage,
      turn: 1,
      player: fighterFor(active),
      activeId: active.id,
      team: Object.fromEntries([active, ...save.roster.filter(item => item.id !== active.id)].slice(0, 6).map(item => [item.id, fighterFor(item)])),
      opponent: fighterFor({ speciesId: encounter.creatureId, level: encounter.level, ...genetics(random), ...(boss ? { bossId: encounter.bossId, moveIds: boss.moveIds } : {}) }),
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

function grantBossCreature(save: Save, bossId: string, random?: Random): Save {
  const reward = bosses[bossId]?.creatureReward
  if (!reward || save.claimedBossRewards.includes(reward.id)) return save
  const genes = random ? genetics(random) : { iv: 0, nature: 21, evs: { ...zeroEvs } }
  return { ...save, claimedBossRewards: [...save.claimedBossRewards, reward.id], roster: [...save.roster, { id: Math.max(...save.roster.map(item => item.id)) + 1, speciesId: reward.speciesId, level: reward.level, xp: 0, moveIds: equippedMoves(reward), ...genes }] }
}

function reward(save: Save, battle: Battle, result: 'won' | 'caught', day: string, random?: Random): Save {
  const boss = bosses[encounterFor(battle).bossId ?? '']
  const essence = result === 'won' && boss?.essenceReward && !save.claimedBossRewards.includes(boss.essenceReward.id) ? boss.essenceReward : undefined
  const item = result === 'won' && boss?.itemReward && !save.claimedBossRewards.includes(boss.itemReward.id) ? boss.itemReward : undefined
  const rewardProfile = bosses[encounterFor(battle).bossId ?? '']?.creatureReward
  const creatureAwarded = result === 'won' && rewardProfile && !save.claimedBossRewards.includes(rewardProfile.id)
  if (result === 'won' && encounterFor(battle).bossId) save = grantBossCreature(save, encounterFor(battle).bossId!, random)
  const encounter = encounterFor(battle)
  const firstClear = (save.cleared[battle.planetId] ?? 0) < battle.stage && save.lastClearDay !== day
  const recordedXp = result === 'won' ? battleXpFor(battle.opponent) : 0
  const earnedXp = recordedXp ?? 0
  const task = encounter.bossId ? bosses[encounter.bossId]?.noviceTask : undefined
  const completedTask = result === 'won' && task && !save.claimedTasks.includes(task.id) ? task : undefined
  let leveled = false
  const roster = save.roster.map(creature => {
    if (creature.id !== save.leadId) return creature
    const trained = addExperience(creature, earnedXp)
    leveled = trained.level > creature.level
    const evs: Partial<Stats> = { ...zeroEvs, ...creature.evs }
    if (result === 'won') for (const [stat, gain] of Object.entries(species[battle.opponent.speciesId].evYield)) {
      const key = stat as keyof Stats
      evs[key] = (evs[key] ?? 0) + Math.max(0, Math.min(gain, 255 - (evs[key] ?? 0), 510 - Object.values(evs).reduce((sum, value) => sum + value, 0)))
    }
    return { ...trained, evs }
  })
  if (result === 'caught') {
    roster.push({ id: Math.max(...roster.map(item => item.id)) + 1, speciesId: battle.opponent.speciesId, level: battle.opponent.level, xp: 0, iv: battle.opponent.iv, nature: battle.opponent.nature, evs: { ...zeroEvs } })
  }
  const summary = `${recordedXp === null ? 'Battle XP is unconfirmed for this edition.' : `+${earnedXp} battle XP.`}${essence ? ` ${species[essence.speciesId].name} essence received${essence.labClaim ? ' — collect at the laboratory' : ''}.` : ''}${item ? ` ${item.name} received.` : ''}${creatureAwarded ? ` ${species[rewardProfile.speciesId].name} joined your squad.` : ''}${leveled ? ' Your lead leveled up.' : ''}${completedTask ? ` Novice task: +${completedTask.storedXp} stored XP.` : ''}${firstClear ? ' Stage cleared. +1 capsule.' : ''}`
  return {
    ...save,
    roster,
    essences: essence ? [...save.essences, { ...essence }] : save.essences,
    items: item ? { ...save.items, [item.id]: (save.items[item.id] ?? 0) + 1 } : save.items,
    claimedBossRewards: [...save.claimedBossRewards, ...(essence ? [essence.id] : []), ...(item ? [item.id] : [])],
    storedXp: save.storedXp + (completedTask?.storedXp ?? 0),
    claimedTasks: completedTask ? [...save.claimedTasks, completedTask.id] : save.claimedTasks,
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
  if (!current || current.result || !current.player.hp || current.awaitingSwitch || !usableMoves(current.player).some(move => move.id === moveId && move.remaining > 0)) return save
  const reply = selectOpponentMove(current.opponent, current.player, random)
  const priority = (moves[moveId]?.priority ?? 0) - (moves[reply]?.priority ?? 0)
  const speed = effectiveStat(current.player, 'speed') - effectiveStat(current.opponent, 'speed')
  const playerFirst = priority ? priority > 0 : rulesFor(current.opponent).alwaysFirst ? false : speed ? speed > 0 : random() < 0.5
  const order = playerFirst ? ['player', 'opponent'] as const : ['opponent', 'player'] as const
  const impacts: Impact[] = []
  const battle = { ...current, log: current.log.slice(-5), impacts }
  for (const side of order) {
    const target = side === 'player' ? 'opponent' : 'player'
    const attack = performMove(battle[side], battle[target], side === 'player' ? moveId : reply, battle.turn, random, side === order[0])
    battle[side] = attack.attacker
    battle[target] = attack.defender
    battle.log.push(...attack.lines)
    impacts.push({ from: side, type: attack.type, damage: attack.damage, label: attack.label })
    if (!battle.player.hp || !battle.opponent.hp) return resolveFaint(save, battle, day, random)
  }
  return finishBattleRound(save, battle, day, random)
}

function finishBattleRound(save: Save, battle: Battle, day: string, random: Random): Save {
  for (const side of ['player', 'opponent'] as const) {
    const end = finishRound(battle[side])
    battle[side] = end.fighter
    if (end.damage) battle.log.push(`${species[battle[side].speciesId].name} lost ${end.damage} HP to ongoing effects.`)
    battle.log.push(...end.lines)
  }
  if (!battle.player.hp || !battle.opponent.hp) return resolveFaint(save, battle, day, random)
  battle.turn += 1
  return { ...save, battle }
}

function resolveFaint(save: Save, battle: Battle, day: string, random: Random): Save {
  if (!battle.player.hp && battle.team && Object.entries(battle.team).some(([id, fighter]) => Number(id) !== (battle.activeId ?? save.leadId) && fighter.hp > 0)) {
    return { ...save, battle: { ...battle, awaitingSwitch: true, turn: battle.turn + 1, log: [...battle.log, 'Choose another teammate from Squad.'] } }
  }
  return battle.player.hp === 0 ? { ...save, battle: { ...battle, result: 'lost', log: [...battle.log, 'Your lead fainted. You can retry the stage.'] } } : reward(save, battle, 'won', day, random)
}

export function switchBattleCreature(save: Save, id: number, day: string, random: Random = Math.random): Save {
  const current = save.battle
  if (!current || current.result || id === (current.activeId ?? save.leadId) || !current.team?.[id]?.hp) return save
  const handoff = current.player.volatile?.handoff ?? []
  const next = { ...current.team[id], stages: Object.fromEntries(handoff.map(stat => [stat, 1])), volatile: {} }
  const battle: Battle = { ...current, activeId: id, player: next, awaitingSwitch: false, team: { ...current.team, [current.activeId ?? save.leadId]: { ...current.player, stages: {}, volatile: {} } }, log: [...current.log, `${species[next.speciesId].name} entered battle.`], impacts: [] }
  const switched = { ...save, leadId: id }
  return current.awaitingSwitch || !current.player.hp ? { ...switched, battle } : opponentTurn(switched, battle, day, random)
}

function opponentTurn(save: Save, battle: Battle, day: string, random: Random): Save {
  const move = selectOpponentMove(battle.opponent, battle.player, random)
  const attack = performMove(battle.opponent, battle.player, move, battle.turn, random)
  const next = { ...battle, opponent: attack.attacker, player: attack.defender, log: [...battle.log, ...attack.lines], impacts: [{ from: 'opponent' as const, type: attack.type, damage: attack.damage, label: attack.label }] }
  return !next.player.hp || !next.opponent.hp ? resolveFaint(save, next, day, random) : finishBattleRound(save, next, day, random)
}

export function useBattleItem(save: Save, kind: 'hpPotions' | 'ppPotions', day: string, random: Random = Math.random): Save {
  const current = save.battle
  if (!current || current.result || !current.player.hp || current.awaitingSwitch || save.supplies[kind] <= 0) return save
  const hp = Math.min(statsFor(current.player).hp, current.player.hp + worldData.missionSupplies.hpRestore)
  const restoredMoves = current.player.moves.map(slot => ({ ...slot, pp: Math.min(moves[slot.id].pp, slot.pp + worldData.missionSupplies.ppRestore) }))
  if (kind === 'hpPotions' ? hp === current.player.hp : restoredMoves.every((slot, i) => slot.pp === current.player.moves[i].pp)) return save
  const battle = { ...current, player: { ...current.player, ...(kind === 'hpPotions' ? { hp } : { moves: restoredMoves }) }, log: [...current.log, kind === 'hpPotions' ? `HP potion: restored up to ${worldData.missionSupplies.hpRestore} HP.` : `PP potion: restored up to ${worldData.missionSupplies.ppRestore} PP to each move.`] }
  return opponentTurn({ ...save, supplies: { ...save.supplies, [kind]: save.supplies[kind] - 1 } }, battle, day, random)
}

export function resupply(save: Save): Save {
  return save.battle && !save.battle.result ? save : { ...save, supplies: { hpPotions: worldData.missionSupplies.hpPotions, ppPotions: worldData.missionSupplies.ppPotions } }
}

export function incubate(save: Save, id: string, now = Date.now()): Save {
  if ((save.battle && !save.battle.result) || save.essences.filter(item => item.readyAt !== undefined).length >= 3) return save
  return { ...save, essences: save.essences.map(item => item.id === id && item.readyAt === undefined ? { ...item, readyAt: now + item.hours * 3_600_000 } : item) }
}

export function hatch(save: Save, id: string, now = Date.now(), random: Random = Math.random): Save {
  const egg = save.essences.find(item => item.id === id && item.readyAt !== undefined && item.readyAt <= now)
  if (!egg || (save.battle && !save.battle.result)) return save
  return { ...save, essences: save.essences.filter(item => item !== egg), roster: [...save.roster, { id: Math.max(...save.roster.map(item => item.id)) + 1, speciesId: egg.speciesId, level: egg.level, xp: 0, moveIds: equippedMoves(egg), ...genetics(random) }] }
}

export function exchangeBlackCrystal(save: Save): Save {
  if ((save.battle && !save.battle.result) || !save.items['black-crystal']) return save
  return { ...save, items: { ...save.items, 'black-crystal': save.items['black-crystal'] - 1, 'black-warrior-suit': (save.items['black-warrior-suit'] ?? 0) + 1 } }
}

export function makeBossPractice(bossId: string, day: string): Save {
  const planet = planets.find(item => item.stages.some(stage => stage.bossId === bossId))
  if (!planet) return newSave()
  const stage = planet.stages.findIndex(item => item.bossId === bossId) + 1
  const save = newSave(() => 0.5)
  save.roster = worldData.practiceSquad.map((entry, index) => ({ id: index + 1, xp: 0, ...entry }))
  const recommended: Record<string, string> = worldData.practiceLeadByBoss
  save.leadId = save.roster.find(item => item.speciesId === recommended[bossId])?.id ?? 1
  save.cleared[planet.id] = stage - 1
  if (planet.requires) save.cleared[planet.requires.planetId] = planet.requires.stage
  save.supplies = { hpPotions: 100, ppPotions: 100 }
  return startBattle(save, planet, stage, day, () => 0.5)
}

export function captureAt(battle: Battle) {
  // The requested two-win campaign rule guarantees capture after any HP damage.
  return !encounterFor(battle).boss && species[battle.opponent.speciesId].catchRate > 0 ? statsFor(battle.opponent).hp - 1 : undefined
}

export function capture(save: Save, day: string): Save {
  const battle = save.battle
  if (!battle || battle.result || !battle.player.hp || battle.awaitingSwitch || save.capsules < 1 || (save.wildWins[battle.opponent.speciesId] ?? 0) < captureWinsRequired) return save
  const threshold = captureAt(battle)
  if (threshold === undefined || battle.opponent.hp > threshold) return save
  return reward(save, { ...battle, impacts: [], log: [...battle.log, `${species[battle.opponent.speciesId].name} joined your squad.`] }, 'caught', day)
}
