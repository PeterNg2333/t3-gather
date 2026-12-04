import test from 'node:test'
import assert from 'node:assert/strict'
import { capture, captureWinsRequired, dayInJapan, moves, newSave, planets, restoreSave, species,
  stageStatus, startBattle, usableMoves, useMove, battleXpFor, assignStoredXp, statsFor, totalXpAtLevel, evolve } from '../web/src/games/starship/game.ts'
import { finishRound } from '../web/src/games/starship/combat.ts'
import { bosses, makeBossPractice, incubate, hatch, exchangeBlackCrystal, useBattleItem, switchBattleCreature } from '../web/src/games/starship/game.ts'
import { fighterFor, performMove, battleType, damageFor } from '../web/src/games/starship/combat.ts'
import { playBoss } from './helpers/starship-boss-policy.mjs'

const day = '2026-12-04'
const random = () => 0.5
function win(save, stage = 1) {
  const next = startBattle(save, planets[0], stage, day, random)
  next.battle.opponent.hp = 1
  const move = usableMoves(next.battle.player).find(item => item.remaining > 0 && item.power > 0)
  return useMove(next, move.id, day, random)
}

test('daily progression resets at JST midnight, independent of the host timezone', () => {
  assert.equal(dayInJapan(new Date('2026-12-03T14:59:59Z')), '2026-12-03')
  assert.equal(dayInJapan(new Date('2026-12-03T15:00:00Z')), day)
})

test('a first win grants one daily clear; replay grants training without another first-clear reward', () => {
  const initial = newSave()
  initial.roster[0].level = 50
  const cleared = win(initial)
  assert.equal(cleared.battle.result, 'won')
  assert.equal(cleared.cleared[planets[0].id], 1)
  assert.equal(cleared.lastClearDay, day)
  assert.equal(stageStatus(cleared, planets[0], 2, day), 'daily-limit')
  assert.equal(stageStatus(cleared, planets[0], 2, '2026-12-05'), 'ready')
  const replay = win(cleared)
  assert.equal(replay.battle.firstClear, false)
  assert.equal(replay.capsules, cleared.capsules)
  assert.deepEqual(replay.cleared, cleared.cleared)
})

test('paused battle and progression survive save/restore, while corrupt data starts safely', () => {
  const save = startBattle(newSave(random), planets[0], 1, day, random)
  const restored = restoreSave(JSON.stringify(save))
  assert.deepEqual(restored.battle, save.battle)
  assert.deepEqual(restored.cleared, save.cleared)
  assert.deepEqual(restored.roster.map(({ moveIds, ...creature }) => creature), save.roster)
  assert.deepEqual(restoreSave(JSON.stringify(restored)), restored)
  for (const raw of ['{broken', JSON.stringify({ ...save, roster: [{ id: 1, speciesId: 'missing' }] })]) {
    const reset = restoreSave(raw)
    assert.deepEqual(reset.cleared, {})
    assert.equal(reset.battle, undefined)
    assert.equal(reset.roster.length, 1)
    assert.equal(reset.roster[0].speciesId, 'fire-monkey')
    assert.equal(reset.roster[0].level, 5)
    assert.ok(Number.isInteger(reset.roster[0].iv) && reset.roster[0].iv >= 0 && reset.roster[0].iv <= 31)
    assert.ok(Number.isInteger(reset.roster[0].nature) && reset.roster[0].nature >= 0 && reset.roster[0].nature < 25)
  }
})

test('capture requires prior wild wins, adds the creature once and rejects bosses', () => {
  const wild = startBattle(newSave(), planets[0], 1, day)
  wild.battle.opponent.hp = 1
  assert.equal(capture(wild, day), wild)
  wild.wildWins[wild.battle.opponent.speciesId] = captureWinsRequired
  const fainted = { ...wild, battle: { ...wild.battle, player: { ...wild.battle.player, hp: 0 }, awaitingSwitch: true } }
  assert.equal(capture(fainted, day), fainted)
  const caught = capture(wild, day)
  assert.equal(caught.battle.result, 'caught')
  assert.equal(caught.roster.length, wild.roster.length + 1)
  assert.equal(capture(caught, day), caught)
  const bossSave = newSave()
  bossSave.cleared[planets[0].id] = 9
  const boss = startBattle(bossSave, planets[0], 10, day)
  boss.battle.opponent.hp = 1
  boss.wildWins[boss.battle.opponent.speciesId] = captureWinsRequired
  assert.equal(capture(boss, day), boss)
})

test('unknown moves cannot advance a turn and exhausted PP exposes a usable fallback', () => {
  const save = startBattle(newSave(), planets[0], 1, day)
  assert.equal(useMove(save, 'not-a-move', day), save)
  save.battle.player.moves.forEach(move => { move.pp = 0 })
  assert.equal(usableMoves(save.battle.player)[0].id, 'struggle')
  const next = useMove(save, 'struggle', day)
  assert.notEqual(next, save)
  assert.ok(next.battle.turn > save.battle.turn || next.battle.result)
})

test('playable encounters and learnsets reference existing catalog entries', () => {
  assert.equal(planets[0].stages.length, 10)
  assert.equal(planets[0].stages[9].boss, true)
  for (const planet of planets.filter(item => item.stages.length)) {
    for (const stage of planet.stages) {
      assert.ok(species[stage.creatureId], stage.creatureId)
      assert.ok(stage.level > 0, planet.id)
    }
  }
  for (const creature of Object.values(species)) for (const slot of creature.learnset) assert.ok(moves[slot.moveId], slot.moveId)
})

test('boss HP is an encounter value and its percentage damage uses the same maximum', () => {
  const save = { ...newSave(random), cleared: { 'cross-star': 9 } }
  const battle = startBattle(save, planets[0], 10, day, random).battle
  assert.equal(battle.opponent.hp, 100)
  assert.equal(statsFor(battle.opponent).hp, 100)
  assert.notEqual(statsFor({ ...battle.opponent, bossId: undefined }).hp, 100)
  assert.equal(finishRound({ ...battle.opponent, conditions: [{ kind: 'poison', turns: 2 }] }).damage, 12)
  assert.deepEqual(battle.opponent.moves.map(move => move.id), ['10001', '20004', '10042', '20020'])
  const missingProfile = { ...planets[0], stages: planets[0].stages.map(stage => stage.boss ? { ...stage, bossId: 'unknown' } : stage) }
  assert.equal(startBattle(save, missingProfile, 10, day, random), save, 'an unknown boss must not silently use ordinary species stats')
})

test('published 2009 battle XP examples are independent of novice-task stored XP', () => {
  for (const [speciesId, level, xp] of [['pippi', 1, 8], ['pippi', 2, 16], ['bel', 5, 47], ['bel', 6, 56], ['mushroom-boss', 10, 160]]) {
    assert.equal(battleXpFor({ speciesId, level }), xp)
  }
  const save = { ...newSave(random), cleared: { 'cross-star': 9 } }
  save.roster[0].level = 50
  const victory = win(save, 10)
  assert.equal(victory.roster[0].xp, 160)
  assert.equal(victory.storedXp, 3000)
  assert.deepEqual(victory.claimedTasks, ['novice-mushroom'])
  assert.match(victory.battle.log.at(-1), /160 battle XP.*3000 stored XP/)
  const repeated = win(victory, 10)
  assert.equal(repeated.roster[0].xp, 320)
  assert.equal(repeated.storedXp, 3000)
  assert.deepEqual(repeated.claimedTasks, victory.claimedTasks)
  assert.equal(useMove(victory, '10006', day, random), victory)
})

test('stored XP can train a selected creature and retains overflow at level 100', () => {
  const save = { ...newSave(random), storedXp: 3000 }
  const initial = JSON.stringify(save)
  const trained = assignStoredXp(save, 1, 500)
  assert.equal(JSON.stringify(save), initial)
  assert.equal(trained.storedXp, 2500)
  assert.equal(totalXpAtLevel(trained.roster[0].speciesId, trained.roster[0].level) + trained.roster[0].xp - totalXpAtLevel('fire-monkey', 5), 500)
  assert.deepEqual(trained.roster[0].evs, save.roster[0].evs)
  for (const amount of [-1, 0, 0.5, NaN, Infinity, 3001]) assert.equal(assignStoredXp(save, 1, amount), save)
  assert.equal(assignStoredXp(save, 999, 1), save)
  const paused = startBattle(save, planets[0], 1, day, random)
  assert.equal(assignStoredXp(paused, 1, 100), paused)
  const capped = { ...save, storedXp: 50000, roster: [{ ...save.roster[0], level: 99, xp: 0 }] }
  const maxed = assignStoredXp(capped, 1, 50000)
  assert.equal(maxed.roster[0].level, 100)
  assert.equal(maxed.roster[0].xp, 0)
  assert.equal(maxed.storedXp, 50000 - 32757)
  assert.equal(assignStoredXp(maxed, 1, 1), maxed)
})

test('version-2 paused bosses migrate HP proportionally and task claims persist without replaying rewards', () => {
  const save = startBattle({ ...newSave(random), cleared: { 'cross-star': 9 } }, planets[0], 10, day, random)
  const old = JSON.parse(JSON.stringify(save))
  old.version = 2
  delete old.storedXp
  delete old.claimedTasks
  delete old.battle.opponent.bossId
  const oldMax = statsFor(old.battle.opponent).hp
  old.battle.opponent.hp = Math.floor(oldMax / 2)
  const restored = restoreSave(JSON.stringify(old))
  assert.equal(restored.version, 4)
  assert.equal(restored.storedXp, 0)
  assert.deepEqual(restored.claimedTasks, [])
  assert.equal(restored.battle.opponent.hp, Math.round(Math.floor(oldMax / 2) / oldMax * 100))
  assert.equal(restored.battle.opponent.bossId, 'cross-star-mushroom')
  assert.deepEqual(restoreSave(JSON.stringify(restored)), restored)
  const claimed = { ...newSave(random), storedXp: 2500, claimedTasks: ['novice-mushroom'] }
  assert.equal(restoreSave(JSON.stringify(claimed)).storedXp, 2500)
  assert.deepEqual(restoreSave(JSON.stringify(claimed)).claimedTasks, claimed.claimedTasks)
})

test('first boss win grants Xiao Mo Gu once, trains and evolves as an ordinary owned species', () => {
  const save = { ...newSave(random), cleared: { 'cross-star': 9 } }
  save.roster[0].level = 50
  const won = win(save, 10)
  const reward = won.roster.find(item => item.speciesId === 'small-mushroom')
  assert.equal(reward.level, 1)
  assert.equal(reward.iv, 16)
  assert.equal(reward.xp, 0)
  assert.deepEqual(won.claimedBossRewards, ['mushroom-first-victory'])
  assert.match(won.battle.log.at(-1), /Xiao Mo Gu joined/)
  assert.equal(win(won, 10).roster.length, 2)
  const trained = assignStoredXp({ ...won, storedXp: 10000 }, reward.id, 10000)
  const evolved = evolve(trained, reward.id).roster.find(item => item.id === reward.id)
  assert.equal(evolved.level, 20)
  assert.equal(evolved.speciesId, 'mushroom-boss')
  assert.equal(evolved.bossId, undefined)
  assert.notEqual(statsFor(evolved).hp, 100)
  const old = { ...won, roster: [won.roster[0]], claimedBossRewards: undefined }
  const restored = restoreSave(JSON.stringify(old))
  assert.equal(restored.roster.length, 2)
  assert.equal(restored.roster[1].speciesId, 'small-mushroom')
  assert.deepEqual(restoreSave(JSON.stringify(restored)), restored)
})

const historicalBosses = {
  'cross-star-mushroom': [10, 100], 'steel-shark': [25, 200], rios: [35, 350], tiyas: [45, 500],
  akexiya: [65, 1000], rey: [70, 2000], nadolei: [70, 1400], renado: [75, 1500], yunas: [70, 2800], 'cassius-2011': [70, 10000],
}
for (const [id, [level, hp]] of Object.entries(historicalBosses)) test(`full battle defeats ${id} at its historical HP, without editing fighters`, () => {
  const initial = makeBossPractice(id, day)
  assert.equal(initial.battle.opponent.hp, hp)
  assert.equal(initial.battle.opponent.level, level)
  assert.equal(Object.keys(initial.battle.team).length, 6)
  const { save, steps } = playBoss(id)
  assert.equal(save.battle.result, 'won', JSON.stringify(save.battle.log))
  assert.equal(save.battle.opponent.hp, 0)
  assert.ok(steps < 300)
  if (bosses[id].essenceReward) assert.ok(save.essences.some(egg => egg.id === bosses[id].essenceReward.id))
  if (id === 'yunas') assert.ok(save.battle.log.some(line => line.includes(moves['10100'].originalName)))
  if (bosses[id].battleXp === null) assert.match(save.battle.log.at(-1), /XP is unconfirmed/)
})

test('all ten routes have ten stages and each boss has a primary encounter and original legal skills', () => {
  assert.equal(planets.length, 10)
  assert.equal(Object.keys(bosses).length, 10)
  for (const planet of planets) assert.equal(planet.stages.length, 10)
  for (const [id, boss] of Object.entries(bosses)) {
    assert.ok(planets.some(planet => planet.stages.some(stage => stage.bossId === id)))
    for (const moveId of boss.moveIds) {
      assert.ok(moves[moveId])
      assert.ok(species[boss.speciesId].learnset.some(slot => slot.moveId === moveId && slot.level <= boss.level))
    }
  }
})

test('Akexiya heals below 100 HP and Renado enters its low-HP state only once', () => {
  const attack = fighterFor({ speciesId: 'fire-monkey', level: 5, iv: 0, nature: 21 })
  const ice = fighterFor({ speciesId: 'akexiya', bossId: 'akexiya', level: 65 })
  const healed = performMove(attack, { ...ice, hp: 101 }, '10006', 1, random)
  assert.equal(healed.defender.hp, 1000)
  const machine = fighterFor({ speciesId: 'renado', bossId: 'renado', level: 75 })
  const rage = performMove(attack, { ...machine, hp: 370 }, '10006', 1, random)
  assert.equal(rage.defender.stages.specialAttack, 3)
  assert.equal(performMove(attack, rage.defender, '10006', 2, random).defender.stages.specialAttack, 3)
  assert.equal(finishRound({ ...ice, hp: 220, conditions: [{ kind: 'poison', turns: 2 }] }).fighter.hp, 1000)
  assert.equal(finishRound({ ...machine, hp: 500, conditions: [{ kind: 'poison', turns: 2 }] }).fighter.stages.specialAttack, 3)
})

test('Cassius keeps original move PP, rejects status, applies accuracy penalty, and accepts guaranteed hits', () => {
  const enemy = makeBossPractice('cassius-2011', day).battle.opponent
  assert.equal(enemy.stages.attack, 2)
  const fire = fighterFor({ speciesId: 'rios', level: 100 })
  assert.equal(performMove(fire, enemy, '20048', 1, random).defender.conditions.length, 0)
  assert.equal(performMove(fire, enemy, '10102', 1, () => 0.8).label, 'MISS')
  const ownedCassius = fighterFor({ speciesId: 'cassius', level: 100 })
  assert.equal(moves['11925'].alwaysHit, true)
  assert.ok(performMove(ownedCassius, enemy, '11925', 1, () => 0.8).damage > 0)
  const attack = performMove(enemy, fire, '11927', 1, random)
  assert.deepEqual(attack.attacker.moves, enemy.moves)
  const fixed = performMove(enemy, fighterFor({ speciesId: 'tiyas', level: 100, evs: { hp: 255 } }), '11925', 1, () => 0.1)
  const refreshed = performMove(enemy, fixed.defender, '11925', 2, () => 0.1)
  assert.equal(refreshed.defender.volatile.fixedDamage.length, 1)
  assert.equal(refreshed.defender.volatile.fixedDamage[0].amount, 50)
})

test('Nadolei exchanges types temporarily and dual-type attacks use Seer coefficients', () => {
  const nadolei = makeBossPractice('nadolei', day).battle.opponent
  const fire = fighterFor({ speciesId: 'fire-monkey', level: 5 })
  const swapped = performMove(nadolei, fire, '20113', 1, random)
  assert.equal(battleType(swapped.attacker), 'fire')
  assert.equal(battleType(swapped.defender), 'ground')
  let expiring = swapped.attacker
  for (let i = 0; i < 5; i++) expiring = finishRound(expiring).fighter
  assert.equal(battleType(expiring), 'ground')
  const cassius = fighterFor({ speciesId: 'cassius', level: 70 })
  const flying = fighterFor({ speciesId: 'tiyas', level: 100 })
  const ordinary = { ...flying, volatile: { type: 'neutral' } }
  assert.ok(damageFor(cassius, flying, moves['11925']) < damageFor(cassius, ordinary, moves['11925']) / 2)
  assert.equal(totalXpAtLevel('sola', 2), 8)
  assert.equal(totalXpAtLevel('sola', 11) - totalXpAtLevel('sola', 10), 331)
})

test('Yunas blocks direct damage, takes condition damage and requires Phantom for its final HP', () => {
  const yunas = makeBossPractice('yunas', day).battle.opponent
  const rios = fighterFor({ speciesId: 'rios', level: 100 })
  assert.equal(performMove(rios, yunas, '10102', 1, random).damage, 0)
  assert.equal(performMove(rios, yunas, '10100', 1, random).damage, 0)
  const burned = performMove(rios, yunas, '20048', 1, random).defender
  assert.equal(finishRound(burned).damage, 350)
  const final = { ...burned, hp: 1 }
  assert.equal(finishRound(final).fighter.hp, 1)
  assert.equal(performMove(rios, final, '10102', 2, random).defender.hp, 1)
  assert.equal(performMove(rios, final, '10100', 2, random).defender.hp, 0)
})

test('party switching, forced replacement, medicine and old paused-party migration retain state', () => {
  let save = makeBossPractice('cassius-2011', day)
  const original = JSON.stringify(save)
  save.battle.player.hp -= 150
  const healed = useBattleItem(save, 'hpPotions', day, random)
  assert.equal(healed.supplies.hpPotions, 99)
  assert.equal(healed.battle.turn, 2)
  const active = save.battle.activeId
  const id = save.roster.find(item => item.id !== active).id
  const switched = switchBattleCreature(save, id, day, random)
  assert.equal(switched.battle.activeId, id)
  assert.equal(switched.battle.team[active].hp, save.battle.player.hp)
  assert.equal(switched.leadId, id)
  const old = JSON.parse(original)
  old.version = 3
  delete old.battle.team
  delete old.battle.activeId
  delete old.essences
  delete old.items
  delete old.supplies
  const restored = restoreSave(JSON.stringify(old))
  assert.equal(restored.version, 4)
  assert.equal(Object.keys(restored.battle.team).length, 6)
  assert.deepEqual(restoreSave(JSON.stringify(restored)), restored)
})

test('essences incubate for 24 hours, persist through reload, hatch once and respect three slots', () => {
  const { save } = playBoss('rios')
  const egg = save.essences[0]
  assert.equal(egg.labClaim, true)
  const started = incubate(save, egg.id, 1000)
  assert.equal(started.essences[0].readyAt, 86_401_000)
  assert.equal(hatch(started, egg.id, 86_400_999), started)
  const restored = restoreSave(JSON.stringify(started))
  const hatched = hatch(restored, egg.id, 86_401_000, random)
  assert.equal(hatched.roster.at(-1).speciesId, 'huliya')
  assert.equal(hatched.roster.at(-1).level, 1)
  assert.equal(hatched.essences.length, 0)
  assert.equal(hatch(hatched, egg.id, 86_401_000), hatched)
  const full = { ...save, essences: [0,1,2,3].map(index => ({ ...egg, id: String(index), ...(index < 3 ? { readyAt: 10000 } : {}) })) }
  assert.equal(incubate(full, '3', 1000), full)
  const mineral = playBoss('steel-shark').save
  assert.equal(mineral.items['black-crystal'], 1)
  const suit = exchangeBlackCrystal(mineral)
  assert.equal(suit.items['black-warrior-suit'], 1)
  assert.equal(exchangeBlackCrystal(suit), suit)
})
