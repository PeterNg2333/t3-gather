import fs from 'node:fs'

// Input snapshots are pinned separately from the playable, normalized content.
const read = path => JSON.parse(fs.readFileSync(path, 'utf8'))
const write = (path, data) => fs.writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`)
const root = 'web/src/games/starship/content/'
const creatures = read(`${root}creatures.json`)
const source = read('docs/game-design/sources/seer-monsters.json')
const moveSource = read('docs/game-design/sources/seer-moves.json')
const ids = Object.fromEntries(Object.entries(creatures).map(([id, entry]) => [entry.number, id]))
const statKeys = ['hp', 'attack', 'defense', 'specialAttack', 'specialDefense', 'speed']
const rawStats = ['HP', 'Atk', 'Def', 'SpAtk', 'SpDef', 'Spd']
const stageKeys = ['attack', 'defense', 'specialAttack', 'specialDefense', 'speed', 'accuracy']
const types = { 1: 'grass', 2: 'water', 3: 'fire', 4: 'air', 5: 'electric', 6: 'steel', 7: 'ground', 8: 'neutral', 9: 'ice', 13: 'dark', 42: 'ground_dark' }
for (const entry of source) {
  const id = ids[entry.ID]
  const creature = creatures[id]
  creature.number = entry.ID
  creature.stats = Object.fromEntries(statKeys.map((key, i) => [key, entry[rawStats[i]]]))
  creature.learnset = entry.LearnableMoves.Move.map(move => ({ level: move.LearningLv, moveId: String(move.ID) }))
  creature.growthType = entry.GrowthType
  creature.yieldingExp = entry.YieldingExp
  creature.catchRate = entry.CatchRate
  creature.evYield = Object.fromEntries(entry.YieldingEV.split(' ').map((value, i) => [statKeys[i], Number(value)]))
  creature.sourceUrl = `https://wiki.biligame.com/seer/${encodeURIComponent(`精灵:${entry.ID}`)}`
  creature.evolution = entry.EvolvesTo ? { number: entry.EvolvesTo, level: entry.EvolvingLv } : null
  delete creature.captureAt
}
const names = {
  10001: 'Tackle', 10005: 'Bubble', 10006: 'Scratch', 10007: 'Ember', 10008: 'Quick Attack', 10009: 'Wing Slap',
  10013: 'Water Gun', 10014: 'Earthquake', 10028: 'Sonic Punch', 10029: 'Fury Swipes', 10030: 'Flame Wheel',
  10031: 'Feint', 10032: 'Punishment', 10033: 'All-out Strike', 10034: 'Fire Spin', 10035: 'Blazing Charge',
  10042: 'Needle', 10061: 'Wrap', 10068: 'Breakthrough', 10112: 'Bounce Kick', 10113: 'Poison Bubble',
  10114: 'Poison Gas Strike', 10115: 'Body Slam', 10116: 'Poison Mist', 10117: 'Four-way Razor Leaf',
  10118: 'Light Ray', 10119: 'Light Wave', 20001: 'Withdraw', 20002: 'Growl', 20004: 'Leer', 20005: 'Provoke',
  20013: 'Torment', 20014: 'Meditate', 20015: 'Lure', 20019: 'Sleep Powder', 20020: 'Poison Powder',
  20022: 'Growth', 20027: 'Roost', 20031: 'Stun Powder', 20035: 'Tail Wag', 20054: 'Poison Focus', 20055: 'Shield',
}
const moves = {}
for (const entry of moveSource) {
  const codes = String(entry.SideEffect ?? '').split(' ').filter(Boolean).map(Number)
  const args = String(entry.SideEffectArg ?? '').split(' ').filter(Boolean).map(Number)
  let offset = 0
  const effects = codes.map(code => {
    if (code === 4 || code === 5) {
      const [stat, chance, stages] = args.slice(offset, offset += 3)
      return { kind: 'stages', target: code === 4 ? 'self' : 'opponent', stat: stageKeys[stat], chance, stages }
    }
    if ([10, 11, 12, 14, 15, 16].includes(code)) return { kind: 'status', target: 'opponent', status: { 10: 'paralysis', 11: 'poison', 12: 'burn', 14: 'frostbite', 15: 'fear', 16: 'sleep' }[code], chance: args[offset++] }
    if (code === 31) return { kind: 'multiHit', min: args[offset++], max: args[offset++] }
    if (code === 35) return { kind: 'punishment', perStage: 20 }
    if (code === 6) return { kind: 'recoil', fraction: 1 / args[offset++] }
    if (code === 43) return { kind: 'heal', fraction: 1 / args[offset++] }
    if (code === 46) return { kind: 'shield', hits: args[offset++] }
    if (code === 20) return { kind: 'rest', chance: args[offset++], turns: args[offset++] }
    if (code === 2) return { kind: 'executePower' }
    if (code === 3) return { kind: 'clearWeakening' }
    if (code === 9) return { kind: 'consecutive', increment: args[offset++], max: args[offset++] }
    if (code === 22) return { kind: 'enemyRest', chance: args[offset++], turns: args[offset++] }
    if (code === 32) return { kind: 'criticalBoost', turns: args[offset++] }
    if (code === 33) return { kind: 'clearBoosts' }
    if (code === 36) return { kind: 'ohko', chance: args[offset++] }
    if (code === 37) return { kind: 'lowHpPower', denominator: args[offset++], multiplier: args[offset++] }
    if (code === 40) return { kind: 'firstPower' }
    if (code === 42) return { kind: 'charge', min: args[offset++], max: args[offset++] }
    if (code === 48) return { kind: 'safeguard', turns: args[offset++] }
    if (code === 49) return { kind: 'damageShield', amount: args[offset++] }
    if (code === 52) return { kind: 'evasion', turns: args[offset++] }
    if (code === 55) return { kind: 'swapTypes', turns: args[offset++] }
    if (code === 56) return { kind: 'copyType', turns: args[offset++] }
    if (code === 58) return { kind: 'guaranteedCritical', turns: args[offset++] }
    if (code === 59) return { kind: 'sacrifice', stats: [stageKeys[args[offset++]], stageKeys[args[offset++]]] }
    if (code === 76) return { kind: 'fixedDamage', chance: args[offset++], turns: args[offset++], amount: args[offset++] }
    if (code === 85) return { kind: 'stealBoosts' }
    throw new Error(`Unimplemented effect ${code} on ${entry.ID}`)
  })
  const description = effects.map(effect => {
    if (effect.kind === 'stages') return `${effect.chance}%: ${effect.target} ${effect.stat} ${effect.stages > 0 ? '+' : ''}${effect.stages}`
    if (effect.kind === 'status') return `${effect.chance}%: ${effect.status}`
    if (effect.kind === 'multiHit') return `Hits ${effect.min}–${effect.max} times`
    if (effect.kind === 'punishment') return '+20 power per opposing attack/defense boost'
    if (effect.kind === 'recoil') return 'Recoil: 1/4 of damage dealt'
    if (effect.kind === 'heal') return 'Restore 1/2 maximum HP'
    if (effect.kind === 'shield') return 'Block the next attack'
    const labels = { rest: 'Rest after use', enemyRest: 'Target rests', executePower: 'Double power below half target HP', clearWeakening: 'Remove own lowered stats', consecutive: 'Power grows with consecutive uses', criticalBoost: 'Critical chance +1/16', clearBoosts: 'Remove target stat boosts', ohko: 'One-hit knockout on successful accuracy roll', lowHpPower: 'More power at low HP', firstPower: 'Double power when moving first', charge: 'Double electric damage next turn', safeguard: 'Prevent status conditions', damageShield: 'Absorb fixed damage', evasion: 'Evade non-guaranteed attacks after moving first', swapTypes: 'Exchange battle types temporarily', copyType: 'Copy opposing battle type temporarily', guaranteedCritical: 'Guaranteed critical hits', sacrifice: 'Faint and boost the next teammate', fixedDamage: 'Fixed damage each turn', stealBoosts: 'Transfer target stat boosts to self' }
    return labels[effect.kind]
  }).join('; ')
  moves[entry.ID] = {
    name: names[entry.ID] ?? entry.Name, originalName: entry.Name, type: types[entry.Type],
    category: { 1: 'physical', 2: 'special', 4: 'status' }[entry.Category],
    power: entry.Power ?? 0, pp: entry.MaxPP, accuracy: entry.Accuracy,
    priority: entry.Priority ?? 0, alwaysHit: Boolean(entry.MustHit),
    criticalRate: entry.Category === 4 ? 0 : (entry.CritRate ?? 1) / 16,
    effects, description, sourceId: entry.ID,
  }
}
const natureNames = ['Lonely', 'Adamant', 'Naughty', 'Brave', 'Bold', 'Impish', 'Lax', 'Relaxed', 'Modest', 'Mild', 'Rash', 'Quiet', 'Calm', 'Gentle', 'Careful', 'Sassy', 'Timid', 'Hasty', 'Jolly', 'Naive', 'Bashful', 'Hardy', 'Docile', 'Quirky', 'Serious']
const natureXml = fs.readFileSync('docs/game-design/sources/seer-natures.xml', 'utf8')
const natures = [...natureXml.matchAll(/<item\s+([^>]+)\/>/g)].map(([, raw]) => {
  const attrs = Object.fromEntries([...raw.matchAll(/(\w+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))
  return { name: natureNames[Number(attrs.id)], originalName: attrs.name, multipliers: Object.fromEntries(['m_attack', 'm_defence', 'm_SA', 'm_SD', 'm_speed'].map((key, i) => [statKeys[i + 1], Number(attrs[key])])) }
})
write(`${root}creatures.json`, creatures)
write(`${root}moves.json`, moves)
write(`${root}natures.json`, natures)
const world = read(`${root}world.json`)
const typeAliases = { flying: 'air', normal: 'neutral' }
const usedTypes = new Set([...Object.values(creatures).map(entry => entry.type), ...Object.values(moves).map(entry => entry.type)])
usedTypes.delete('ground_dark')
const typeXml = fs.readFileSync('docs/game-design/sources/seer-types.xml', 'utf8')
world.typeMatchups = {}
for (const [, rawType, rows] of typeXml.matchAll(/<Relation type="([^"]+)">([\s\S]*?)<\/Relation>/g)) {
  const type = typeAliases[rawType] ?? rawType
  if (!usedTypes.has(type)) continue
  world.typeMatchups[type] = {}
  for (const [, rawTarget, multiplier] of rows.matchAll(/<Opponent type="([^"]+)" multiple="([^"]+)"/g)) {
    const target = typeAliases[rawTarget] ?? rawTarget
    if (usedTypes.has(target)) world.typeMatchups[type][target] = Number(multiplier)
  }
}
const combined = (a, b) => a === 2 && b === 2 ? 4 : (a + b) / (a === 0 || b === 0 ? 4 : 2)
for (const type of usedTypes) world.typeMatchups[type].ground_dark = combined(world.typeMatchups[type].ground, world.typeMatchups[type].dark)
world.typeMatchups.ground_dark = Object.fromEntries([...usedTypes].map(type => [type, combined(world.typeMatchups.ground[type], world.typeMatchups.dark[type])]))
world.typeMatchups.ground_dark.ground_dark = (world.typeMatchups.ground_dark.ground + world.typeMatchups.ground_dark.dark) / 2
write(`${root}world.json`, world)
console.log(`Imported ${source.length} species, ${moveSource.length} moves and ${natures.length} natures.`)
