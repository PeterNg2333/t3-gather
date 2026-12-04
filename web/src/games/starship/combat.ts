import creatureData from './content/creatures.json' with { type: 'json' }
import moveData from './content/moves.json' with { type: 'json' }
import natureData from './content/natures.json' with { type: 'json' }
import worldData from './content/world.json' with { type: 'json' }

export type Stats = { hp: number; attack: number; defense: number; specialAttack: number; specialDefense: number; speed: number }
export type StageStat = Exclude<keyof Stats, 'hp'> | 'accuracy'
export type Condition = 'burn' | 'poison' | 'sleep' | 'paralysis'
type Effect = { kind: string; target?: string; stat?: string; chance?: number; stages?: number; status?: string; min?: number; max?: number; perStage?: number; fraction?: number; hits?: number; turns?: number }
export type Move = { name: string; originalName: string; type: string; category: string; power: number; pp: number; accuracy: number; priority: number; alwaysHit: boolean; criticalRate: number; effects: Effect[]; description: string; sourceId: number }
type Species = { name: string; originalName: string; number: number; type: string; portrait: string; stats: Stats; learnset: { level: number; moveId: string }[]; growthType: number; yieldingExp: number; catchRate: number; evYield: Stats; evolvesAt?: number; evolvesTo?: string; evolution: { number: number; level: number } | null; sourceUrl: string }
export type Genetics = { iv?: number; nature?: number; evs?: Partial<Stats> }
export type Fighter = Genetics & { speciesId: string; level: number; hp: number; moves: { id: string; pp: number }[]; stages?: Partial<Record<StageStat, number>>; conditions?: { kind: Condition; turns: number }[]; shield?: number; restUntilTurn?: number }
export type Impact = { from: 'player' | 'opponent'; type: string; damage: number; label?: string }
export type Random = () => number
export const species: Record<string, Species> = creatureData
export const moves: Record<string, Move> = moveData
export const natures = natureData
export const zeroEvs: Stats = { hp: 0, attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0 }
export const struggle: Move = { name: 'Struggle', originalName: '挣扎', sourceId: 36848, type: 'neutral', category: 'physical', power: 40, pp: 40, accuracy: 100, priority: 0, alwaysHit: false, criticalRate: 1 / 16, effects: [], description: '' }
const matchups: Record<string, Record<string, number>> = worldData.typeMatchups
export const randomInt = (min: number, max: number, random: Random) => min + Math.min(max - min, Math.floor(random() * (max - min + 1)))
export const genetics = (random: Random): Required<Genetics> => ({ iv: randomInt(0, 31, random), nature: randomInt(0, 24, random), evs: { ...zeroEvs } })
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function statsFor(creature: Genetics & { speciesId: string; level: number }): Stats {
  const entry = species[creature.speciesId]
  const level = clamp(creature.level, 1, 100)
  const iv = clamp(creature.iv ?? 0, 0, 31)
  const nature = natures[creature.nature ?? 21] ?? natures[21]
  return Object.fromEntries(Object.entries(entry.stats).map(([key, base]) => {
    const stat = key as keyof Stats
    const ev = clamp(creature.evs?.[stat] ?? 0, 0, 255)
    const value = (base * 2 + iv + ev / 4) * level / 100
    return [stat, Math.floor(stat === 'hp' ? value + 10 + level : (value + 5) * nature.multipliers[stat])]
  })) as Stats
}

export function learnedMoves(creature: { speciesId: string; level: number }) {
  return species[creature.speciesId].learnset.filter(entry => entry.level <= creature.level).map(entry => entry.moveId)
}

export function equippedMoves(creature: { speciesId: string; level: number; moveIds?: string[] }) {
  const learned = learnedMoves(creature)
  const chosen = [...new Set(creature.moveIds ?? learned.slice(-4))].filter(id => learned.includes(id)).slice(0, 4)
  return chosen.length ? chosen : learned.slice(-4)
}

export function fighterFor(creature: Genetics & { speciesId: string; level: number; moveIds?: string[] }): Fighter {
  return { ...creature, evs: { ...creature.evs }, hp: statsFor(creature).hp, stages: {}, conditions: [], moves: equippedMoves(creature).map(id => ({ id, pp: moves[id].pp })) }
}

export function usableMoves(fighter: Fighter) {
  if (fighter.moves.some(slot => slot.pp > 0)) return fighter.moves.map(slot => ({ ...moves[slot.id], id: slot.id, remaining: slot.pp }))
  return [{ ...struggle, id: 'struggle', remaining: 1 }]
}

export function stageMultiplier(stage: number) {
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage)
}

export function effectiveStat(fighter: Fighter, stat: Exclude<keyof Stats, 'hp'>) {
  return Math.max(1, Math.floor(statsFor(fighter)[stat] * stageMultiplier(fighter.stages?.[stat] ?? 0)))
}

export function accuracyFor(fighter: Fighter, move: Move) {
  if (move.alwaysHit) return 100
  const stage = fighter.stages?.accuracy ?? 0
  const multiplier = stage >= 0 ? 1 + stage * 0.5 : [1, 0.85, 0.7, 0.55, 0.45, 0.35, 0.25][-stage]
  return clamp(move.accuracy * multiplier, 0, 100)
}

export function damageFor(attacker: Fighter, defender: Fighter, move: Move, roll = 255, critical = false) {
  if (move.category === 'status') return 0
  const attackStat = move.category === 'physical' ? 'attack' : 'specialAttack'
  const defenseStat = move.category === 'physical' ? 'defense' : 'specialDefense'
  const attack = critical && (attacker.stages?.[attackStat] ?? 0) < 0 ? statsFor(attacker)[attackStat] : effectiveStat(attacker, attackStat)
  const defense = critical && (defender.stages?.[defenseStat] ?? 0) > 0 ? statsFor(defender)[defenseStat] : effectiveStat(defender, defenseStat)
  const punishment = move.effects.find(effect => effect.kind === 'punishment')
  const boosts = Math.max(0, defender.stages?.[attackStat] ?? 0) + Math.max(0, defender.stages?.[defenseStat] ?? 0)
  const power = move.power + (punishment?.perStage ?? 0) * boosts
  const stab = species[attacker.speciesId].type === move.type ? 1.5 : 1
  const effectiveness = matchups[move.type]?.[species[defender.speciesId].type] ?? 1
  if (!effectiveness) return 0
  const burn = attacker.conditions?.some(condition => condition.kind === 'burn') ? 0.5 : 1
  return Math.max(1, Math.floor(((attacker.level * 0.4 + 2) * power * attack / defense / 50 + 2) * stab * effectiveness * roll / 255 * (critical ? 2 : 1) * burn))
}

export function selectOpponentMove(attacker: Fighter, defender: Fighter, random: Random) {
  const available = usableMoves(attacker).filter(move => move.remaining > 0)
  // AI chooses among legal attacks and useful support moves without modifying their data.
  const useful = available.filter(move => move.category !== 'status' || move.effects.some(effect => {
    if (effect.kind === 'heal') return attacker.hp < statsFor(attacker).hp / 2
    if (effect.kind === 'shield') return !attacker.shield
    if (effect.kind === 'status') return !defender.conditions?.some(condition => condition.kind === effect.status)
    if (effect.kind === 'stages') return effect.target === 'self' ? (attacker.stages?.[effect.stat as StageStat] ?? 0) < 6 : (defender.stages?.[effect.stat as StageStat] ?? 0) > -6
    return false
  }))
  return (useful.length ? useful : available)[randomInt(0, (useful.length ? useful : available).length - 1, random)].id
}

export function performMove(attacker: Fighter, defender: Fighter, moveId: string, turn: number, random: Random) {
  const move = moves[moveId] ?? struggle
  const a: Fighter = { ...attacker, moves: attacker.moves.map(slot => ({ ...slot })), stages: { ...attacker.stages }, conditions: attacker.conditions?.map(condition => ({ ...condition })) ?? [] }
  const d: Fighter = { ...defender, stages: { ...defender.stages }, conditions: defender.conditions?.map(condition => ({ ...condition })) ?? [] }
  const lines: string[] = []
  const who = species[a.speciesId].name
  const target = species[d.speciesId].name
  if ((a.restUntilTurn ?? 0) >= turn || a.conditions!.some(condition => condition.kind === 'sleep' || condition.kind === 'paralysis')) {
    return { attacker: a, defender: d, lines: [`${who} cannot act (${(a.restUntilTurn ?? 0) >= turn ? 'resting' : a.conditions!.filter(c => c.kind === 'sleep' || c.kind === 'paralysis').map(c => c.kind).join(', ')}).`], damage: 0, type: move.type, label: 'Unable' }
  }
  a.moves = a.moves.map(slot => slot.id === moveId ? { ...slot, pp: Math.max(0, slot.pp - 1) } : slot)
  const title = `${who} used ${move.originalName} (${move.name}).`
  if (random() * 100 >= accuracyFor(a, move)) return { attacker: a, defender: d, lines: [`${title} Missed!`], damage: 0, type: move.type, label: 'MISS' }
  if (move.category !== 'status' && d.shield) {
    d.shield -= 1
    return { attacker: a, defender: d, lines: [`${title} ${target}'s shield blocked it.`], damage: 0, type: move.type, label: 'Blocked' }
  }
  const multi = move.effects.find(effect => effect.kind === 'multiHit')
  const hits = multi ? randomInt(multi.min!, multi.max!, random) : 1
  let damage = 0
  let landed = 0
  let criticalHit = false
  if (move.category !== 'status') {
    for (let i = 0; i < hits && d.hp > 0; i++) {
      const critical = random() < move.criticalRate
      criticalHit ||= critical
      const dealt = Math.min(d.hp, damageFor(a, d, move, randomInt(217, 255, random), critical))
      d.hp -= dealt
      damage += dealt
      landed++
    }
    d.conditions = d.conditions!.filter(condition => condition.kind !== 'sleep')
  }
  const effectiveness = matchups[move.type]?.[species[d.speciesId].type] ?? 1
  lines.push(`${title}${move.category !== 'status' ? ` ${damage} damage.${multi ? ` ${landed} hits.` : ''}${criticalHit ? ' Critical hit!' : ''}${effectiveness > 1 ? ' Super effective!' : effectiveness < 1 ? ' Resisted.' : ''}` : ''}`)
  for (const effect of move.effects) {
    if (effect.chance !== undefined && random() * 100 >= effect.chance) continue
    const subject = effect.target === 'self' ? a : d
    if (effect.kind === 'stages' && subject.hp > 0) {
      const key = effect.stat as StageStat
      const before = subject.stages![key] ?? 0
      subject.stages![key] = clamp(before + effect.stages!, -6, 6)
      lines.push(`${species[subject.speciesId].name}: ${key} ${subject.stages![key]! >= 0 ? '+' : ''}${subject.stages![key]}.`)
    } else if (effect.kind === 'status' && d.hp > 0) {
      if (effect.status === 'burn' && species[d.speciesId].type === 'fire') continue
      if (['sleep', 'paralysis'].includes(effect.status!) && d.conditions!.some(condition => condition.kind === effect.status)) continue
      d.conditions!.push({ kind: effect.status as Condition, turns: randomInt(1, 3, random) })
      lines.push(`${target}: ${effect.status}.`)
    } else if (effect.kind === 'recoil') {
      const recoil = Math.min(a.hp, Math.floor(damage * effect.fraction!))
      a.hp -= recoil
      lines.push(`${who} took ${recoil} recoil damage.`)
    } else if (effect.kind === 'heal') {
      const healing = Math.min(statsFor(a).hp - a.hp, Math.floor(statsFor(a).hp * effect.fraction!))
      a.hp += healing
      lines.push(`${who} restored ${healing} HP.`)
    } else if (effect.kind === 'shield') a.shield = effect.hits
    else if (effect.kind === 'rest') a.restUntilTurn = turn + effect.turns!
  }
  return { attacker: a, defender: d, lines, damage, type: move.type, label: move.category === 'status' ? 'Status' : undefined }
}

export function finishRound(fighter: Fighter) {
  const conditions = fighter.conditions ?? []
  const damage = Math.min(fighter.hp, conditions.filter(condition => condition.kind === 'poison' || condition.kind === 'burn').length * Math.max(1, Math.floor(statsFor(fighter).hp / 8)))
  return { fighter: { ...fighter, hp: fighter.hp - damage, conditions: conditions.map(condition => ({ ...condition, turns: condition.turns - 1 })).filter(condition => condition.turns > 0) }, damage }
}
