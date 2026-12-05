import creatureData from './content/creatures.json' with { type: 'json' }
import moveData from './content/moves.json' with { type: 'json' }
import natureData from './content/natures.json' with { type: 'json' }
import worldData from './content/world.json' with { type: 'json' }
import bossData from './content/bosses.json' with { type: 'json' }

export type Stats = { hp: number; attack: number; defense: number; specialAttack: number; specialDefense: number; speed: number }
export type StageStat = Exclude<keyof Stats, 'hp'> | 'accuracy'
export type Condition = 'burn' | 'poison' | 'sleep' | 'paralysis' | 'frostbite' | 'fear'
type Effect = { kind: string; target?: string; stat?: string; chance?: number; stages?: number; status?: string; min?: number; max?: number; perStage?: number; fraction?: number; hits?: number; turns?: number; amount?: number; denominator?: number; multiplier?: number; increment?: number; stats?: string[] }
export type Move = { name: string; originalName: string; type: string; category: string; power: number; pp: number; accuracy: number; priority: number; alwaysHit: boolean; criticalRate: number; effects: Effect[]; description: string; sourceId: number }
type Species = { name: string; originalName: string; number: number; type: string; portrait: string; stats: Stats; learnset: { level: number; moveId: string }[]; growthType: number; yieldingExp: number; catchRate: number; evYield: Stats; evolvesAt?: number; evolvesTo?: string; evolution: { number: number; level: number } | null; sourceUrl: string }
export type Genetics = { iv?: number; nature?: number; evs?: Partial<Stats> }
type Volatile = { type?: string; typeTurns?: number; chargeUntil?: number; criticalUntil?: number; focusUntil?: number; safeguardUntil?: number; evasionUntil?: number; damageShield?: number; fixedDamage?: { amount: number; turns: number; sourceId?: number }[]; lastMove?: string; consecutive?: number; handoff?: string[]; enraged?: boolean; barrierBroken?: boolean }
export type Fighter = Genetics & { speciesId: string; level: number; bossId?: string; hp: number; moves: { id: string; pp: number }[]; stages?: Partial<Record<StageStat, number>>; conditions?: { kind: Condition; turns: number }[]; shield?: number; restUntilTurn?: number; volatile?: Volatile }
export type BossProfile = { speciesId: string; level: number; statOverrides: Partial<Stats>; moveIds: string[]; battleXp: number | null; noviceTask?: { id: string; storedXp: number }; creatureReward?: { id: string; speciesId: string; level: number }; essenceReward?: { id: string; speciesId: string; level: number; hours: number; labClaim?: boolean }; itemReward?: { id: string; name: string }; rules?: { alwaysFirst?: boolean; infinitePp?: boolean; infinitePpMoves?: string[]; openingMoveId?: string; incomingAccuracy?: number; initialStages?: Partial<Record<StageStat, number>>; statusImmune?: boolean; contactParalysis?: boolean; healBelowHp?: number; enrageBelowFraction?: number; enrageStages?: Partial<Record<StageStat, number>>; criticalWhenEnraged?: boolean; lastHpFinisher?: string; immuneOhko?: boolean; directDamageBarrier?: boolean; barrierBreakMoves?: string[] }; notes?: string; edition?: string; guide?: string }
export type Impact = { from: 'player' | 'opponent'; type: string; damage: number; label?: string }
export type Random = () => number
export const species: Record<string, Species> = creatureData
export const moves: Record<string, Move> = moveData
export const natures = natureData
export const bosses: Record<string, BossProfile> = bossData
export const zeroEvs: Stats = { hp: 0, attack: 0, defense: 0, specialAttack: 0, specialDefense: 0, speed: 0 }
export const struggle: Move = { name: 'Struggle', originalName: '挣扎', sourceId: 36848, type: 'neutral', category: 'physical', power: 40, pp: 40, accuracy: 100, priority: 0, alwaysHit: false, criticalRate: 1 / 16, effects: [], description: '' }
const matchups: Record<string, Record<string, number>> = worldData.typeMatchups
export const randomInt = (min: number, max: number, random: Random) => min + Math.min(max - min, Math.floor(random() * (max - min + 1)))
export const genetics = (random: Random): Required<Genetics> => ({ iv: randomInt(0, 31, random), nature: randomInt(0, 24, random), evs: { ...zeroEvs } })
export const rulesFor = (fighter: Fighter) => fighter.bossId ? bosses[fighter.bossId]?.rules ?? {} : {}
export const battleType = (fighter: Fighter) => fighter.volatile?.type ?? species[fighter.speciesId].type
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function statsFor(creature: Genetics & { speciesId: string; level: number; bossId?: string }): Stats {
  const entry = species[creature.speciesId]
  const level = clamp(creature.level, 1, 100)
  const iv = clamp(creature.iv ?? 0, 0, 31)
  const nature = natures[creature.nature ?? 21] ?? natures[21]
  const stats = Object.fromEntries(Object.entries(entry.stats).map(([key, base]) => {
    const stat = key as keyof Stats
    const ev = clamp(creature.evs?.[stat] ?? 0, 0, 255)
    const value = (base * 2 + iv + ev / 4) * level / 100
    return [stat, Math.floor(stat === 'hp' ? value + 10 + level : (value + 5) * nature.multipliers[stat])]
  })) as Stats
  const boss = creature.bossId && bosses[creature.bossId]
  return boss && boss.speciesId === creature.speciesId && boss.level === creature.level ? { ...stats, ...boss.statOverrides } : stats
}

export function learnedMoves(creature: { speciesId: string; level: number }) {
  return species[creature.speciesId].learnset.filter(entry => entry.level <= creature.level).map(entry => entry.moveId)
}

export function equippedMoves(creature: { speciesId: string; level: number; moveIds?: string[] }) {
  const learned = learnedMoves(creature)
  const chosen = [...new Set(creature.moveIds ?? learned.slice(-4))].filter(id => learned.includes(id)).slice(0, 4)
  return chosen.length ? chosen : learned.slice(-4)
}

export function fighterFor(creature: Genetics & { speciesId: string; level: number; moveIds?: string[]; bossId?: string }): Fighter {
  const boss = creature.bossId && bosses[creature.bossId]
  return { ...creature, evs: { ...creature.evs }, hp: statsFor(creature).hp, stages: { ...(boss ? boss.rules?.initialStages : {}) }, conditions: [], moves: (boss ? boss.moveIds : equippedMoves(creature)).map(id => ({ id, pp: moves[id].pp })) }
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

export function damageFor(attacker: Fighter, defender: Fighter, move: Move, roll = 255, critical = false, actingFirst = true, turn = 1) {
  if (move.category === 'status') return 0
  const attackStat = move.category === 'physical' ? 'attack' : 'specialAttack'
  const defenseStat = move.category === 'physical' ? 'defense' : 'specialDefense'
  const attack = critical && (attacker.stages?.[attackStat] ?? 0) < 0 ? statsFor(attacker)[attackStat] : effectiveStat(attacker, attackStat)
  const defense = critical && (defender.stages?.[defenseStat] ?? 0) > 0 ? statsFor(defender)[defenseStat] : effectiveStat(defender, defenseStat)
  const punishment = move.effects.find(effect => effect.kind === 'punishment')
  const boosts = Math.max(0, defender.stages?.[attackStat] ?? 0) + Math.max(0, defender.stages?.[defenseStat] ?? 0)
  let power = move.power + (punishment?.perStage ?? 0) * boosts
  for (const effect of move.effects) {
    if (effect.kind === 'executePower' && defender.hp < statsFor(defender).hp / 2) power *= 2
    if (effect.kind === 'lowHpPower' && attacker.hp < statsFor(attacker).hp / effect.denominator!) power *= effect.multiplier!
    if (effect.kind === 'firstPower' && actingFirst) power *= 2
    if (effect.kind === 'consecutive') power = Math.min(effect.max!, power + (attacker.volatile?.lastMove === String(move.sourceId) ? (attacker.volatile?.consecutive ?? 0) * effect.increment! : 0))
  }
  const ownTypes = battleType(attacker).split('_')
  const stab = move.type === battleType(attacker) || ownTypes.includes(move.type) ? 1.5 : 1
  const effectiveness = matchups[move.type]?.[battleType(defender)] ?? 1
  if (!effectiveness) return 0
  const burn = attacker.conditions?.some(condition => condition.kind === 'burn') ? 0.5 : 1
  const charge = move.type === 'electric' && (attacker.volatile?.chargeUntil ?? 0) >= turn ? 2 : 1
  return Math.max(1, Math.floor(((attacker.level * 0.4 + 2) * power * attack / defense / 50 + 2) * stab * effectiveness * roll / 255 * (critical ? 2 : 1) * burn * charge))
}

export function selectOpponentMove(attacker: Fighter, defender: Fighter, random: Random) {
  if (!attacker.volatile?.lastMove && rulesFor(attacker).openingMoveId) return rulesFor(attacker).openingMoveId!
  const available = usableMoves(attacker).filter(move => move.remaining > 0)
  // AI chooses among legal attacks and useful support moves without modifying their data.
  const useful = available.filter(move => move.category !== 'status' || move.effects.some(effect => {
    if (effect.kind === 'heal') return attacker.hp < statsFor(attacker).hp / 2
    if (effect.kind === 'shield') return !attacker.shield
    if (effect.kind === 'status') return !defender.conditions?.some(condition => condition.kind === effect.status)
    if (effect.kind === 'stages') return effect.target === 'self' ? (attacker.stages?.[effect.stat as StageStat] ?? 0) < 6 : (defender.stages?.[effect.stat as StageStat] ?? 0) > -6
    if (effect.kind === 'clearBoosts' || effect.kind === 'stealBoosts') return Object.values(defender.stages ?? {}).some(value => value! > 0)
    if (effect.kind === 'copyType' || effect.kind === 'swapTypes') return !attacker.volatile?.typeTurns
    if (['evasion', 'safeguard', 'damageShield', 'guaranteedCritical', 'criticalBoost', 'charge', 'sacrifice'].includes(effect.kind)) return true
    return false
  }))
  return (useful.length ? useful : available)[randomInt(0, (useful.length ? useful : available).length - 1, random)].id
}

export function performMove(attacker: Fighter, defender: Fighter, moveId: string, turn: number, random: Random, actingFirst = true) {
  const move = moves[moveId] ?? struggle
  const a: Fighter = { ...attacker, volatile: structuredClone(attacker.volatile ?? {}), moves: attacker.moves.map(slot => ({ ...slot })), stages: { ...attacker.stages }, conditions: attacker.conditions?.map(condition => ({ ...condition })) ?? [] }
  const d: Fighter = { ...defender, volatile: structuredClone(defender.volatile ?? {}), stages: { ...defender.stages }, conditions: defender.conditions?.map(condition => ({ ...condition })) ?? [] }
  const lines: string[] = []
  const who = species[a.speciesId].name
  const target = species[d.speciesId].name
  if ((a.restUntilTurn ?? 0) >= turn || a.conditions!.some(condition => ['sleep', 'paralysis', 'fear'].includes(condition.kind))) {
    return { attacker: a, defender: d, lines: [`${who} cannot act (${(a.restUntilTurn ?? 0) >= turn ? 'resting' : a.conditions!.filter(c => c.kind === 'sleep' || c.kind === 'paralysis').map(c => c.kind).join(', ')}).`], damage: 0, type: move.type, label: 'Unable' }
  }
  if (!rulesFor(a).infinitePp && !rulesFor(a).infinitePpMoves?.includes(moveId)) a.moves = a.moves.map(slot => slot.id === moveId ? { ...slot, pp: Math.max(0, slot.pp - 1) } : slot)
  const title = `${who} used ${move.originalName} (${move.name}).`
  const accuracy = move.alwaysHit ? 100 : accuracyFor(a, move) * (rulesFor(d).incomingAccuracy ?? 1)
  if ((!move.alwaysHit && (d.volatile?.evasionUntil ?? 0) >= turn) || random() * 100 >= accuracy) return { attacker: a, defender: d, lines: [`${title} Missed!`], damage: 0, type: move.type, label: 'MISS' }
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
      const critical = (a.volatile?.criticalUntil ?? 0) >= turn || Boolean(a.volatile?.enraged && rulesFor(a).criticalWhenEnraged) || random() < move.criticalRate + ((a.volatile?.focusUntil ?? 0) >= turn ? 1 / 16 : 0)
      criticalHit ||= critical
      const lethal = move.effects.find(effect => effect.kind === 'ohko')
      let raw = lethal ? !rulesFor(d).immuneOhko && random() * 100 < lethal.chance! ? d.hp : 0 : damageFor(a, d, move, randomInt(217, 255, random), critical, actingFirst, turn)
      if (rulesFor(d).barrierBreakMoves?.includes(moveId)) d.volatile!.barrierBroken = true
      if (rulesFor(d).directDamageBarrier && !d.volatile!.barrierBroken && !(d.hp === 1 && moveId === rulesFor(d).lastHpFinisher)) raw = 0
      const shield = Math.min(d.volatile!.damageShield ?? 0, raw)
      raw -= shield
      d.volatile!.damageShield = (d.volatile!.damageShield ?? 0) - shield
      if (rulesFor(d).lastHpFinisher && !(d.hp === 1 && moveId === rulesFor(d).lastHpFinisher)) raw = Math.min(raw, d.hp - 1)
      const dealt = Math.min(d.hp, raw)
      d.hp -= dealt
      damage += dealt
      landed++
    }
    d.conditions = d.conditions!.filter(condition => condition.kind !== 'sleep')
  }
  a.volatile!.consecutive = a.volatile!.lastMove === moveId ? (a.volatile!.consecutive ?? 0) + 1 : 1
  a.volatile!.lastMove = moveId
  const effectiveness = matchups[move.type]?.[battleType(d)] ?? 1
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
      if (rulesFor(d).statusImmune || (d.volatile?.safeguardUntil ?? 0) >= turn) continue
      if (effect.status === 'burn' && battleType(d).split('_').includes('fire')) continue
      if (effect.status === 'frostbite' && battleType(d).split('_').includes('ice')) continue
      if (d.conditions!.some(condition => condition.kind === effect.status)) continue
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
    else if (effect.kind === 'enemyRest' && !rulesFor(d).statusImmune) d.restUntilTurn = turn + effect.turns! - Number(actingFirst)
    else if (effect.kind === 'clearWeakening') a.stages = Object.fromEntries(Object.entries(a.stages!).filter(([, value]) => value! >= 0))
    else if (effect.kind === 'clearBoosts') d.stages = Object.fromEntries(Object.entries(d.stages!).filter(([, value]) => value! <= 0))
    else if (effect.kind === 'stealBoosts') {
      for (const [key, value] of Object.entries(d.stages!)) if (value! > 0) { a.stages![key as StageStat] = clamp((a.stages![key as StageStat] ?? 0) + value!, -6, 6); d.stages![key as StageStat] = 0 }
    } else if (effect.kind === 'criticalBoost') a.volatile!.focusUntil = turn + effect.turns!
    else if (effect.kind === 'guaranteedCritical') a.volatile!.criticalUntil = turn + effect.turns!
    else if (effect.kind === 'charge') a.volatile!.chargeUntil = turn + randomInt(effect.min!, effect.max!, random)
    else if (effect.kind === 'safeguard') a.volatile!.safeguardUntil = turn + effect.turns!
    else if (effect.kind === 'damageShield') a.volatile!.damageShield = effect.amount
    else if (effect.kind === 'evasion' && actingFirst) a.volatile!.evasionUntil = turn + effect.turns! - 1
    else if (effect.kind === 'swapTypes') {
      const previous = battleType(a); a.volatile!.type = battleType(d); d.volatile!.type = previous
      a.volatile!.typeTurns = effect.turns; d.volatile!.typeTurns = effect.turns
    } else if (effect.kind === 'copyType') { a.volatile!.type = battleType(d); a.volatile!.typeTurns = effect.turns }
    else if (effect.kind === 'fixedDamage' && d.hp > 0) d.volatile!.fixedDamage = [...(d.volatile!.fixedDamage ?? []).filter(entry => entry.sourceId !== move.sourceId), { amount: effect.amount!, turns: effect.turns!, sourceId: move.sourceId }]
    else if (effect.kind === 'sacrifice') { a.hp = 0; a.volatile!.handoff = effect.stats }
  }
  if (damage && rulesFor(d).contactParalysis && move.category === 'physical' && !a.conditions!.some(c => c.kind === 'paralysis')) a.conditions!.push({ kind: 'paralysis', turns: randomInt(1, 3, random) })
  applyBossThresholds(d, lines)
  return { attacker: a, defender: d, lines, damage, type: move.type, label: move.category === 'status' ? 'Status' : undefined }
}

function applyBossThresholds(fighter: Fighter, lines: string[]) {
  if (!fighter.hp) return
  const rule = rulesFor(fighter)
  const name = species[fighter.speciesId].name
  if (rule.healBelowHp && fighter.hp < rule.healBelowHp) {
    fighter.hp = statsFor(fighter).hp
    lines.push(`${name} restored all HP!`)
  }
  if (rule.enrageBelowFraction && fighter.hp < statsFor(fighter).hp * rule.enrageBelowFraction && !fighter.volatile?.enraged) {
    fighter.volatile = { ...fighter.volatile, enraged: true }
    fighter.stages = { ...fighter.stages }
    for (const [stat, gain] of Object.entries(rule.enrageStages ?? {})) fighter.stages[stat as StageStat] = clamp((fighter.stages[stat as StageStat] ?? 0) + gain!, -6, 6)
    lines.push(`${name} entered its low-HP state!`)
  }
}

export function finishRound(fighter: Fighter) {
  const conditions = fighter.conditions ?? []
  const volatile = structuredClone(fighter.volatile ?? {})
  const extra = volatile.fixedDamage?.reduce((sum, entry) => sum + entry.amount, 0) ?? 0
  const floor = rulesFor(fighter).lastHpFinisher ? 1 : 0
  const damage = Math.min(Math.max(0, fighter.hp - floor), extra + conditions.filter(condition => ['poison', 'burn', 'frostbite'].includes(condition.kind)).length * Math.max(1, Math.floor(statsFor(fighter).hp / 8)))
  if (volatile.fixedDamage) volatile.fixedDamage = volatile.fixedDamage.map(entry => ({ ...entry, turns: entry.turns - 1 })).filter(entry => entry.turns > 0)
  if (volatile.typeTurns && --volatile.typeTurns <= 0) { delete volatile.type; delete volatile.typeTurns }
  const updated = { ...fighter, volatile, hp: fighter.hp - damage, conditions: conditions.map(condition => ({ ...condition, turns: condition.turns - 1 })).filter(condition => condition.turns > 0) }
  const lines: string[] = []
  applyBossThresholds(updated, lines)
  return { fighter: updated, damage, lines }
}
