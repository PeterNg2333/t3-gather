import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { species, moves, statsFor, fighterFor, damageFor, performMove, finishRound, accuracyFor, usableMoves } from '../../web/src/games/starship/combat.ts'
import { newSave, restoreSave, startBattle, planets, useMove, capture, stageStatus, evolve, evolutionOf, xpToNextLevel, totalXpAtLevel, setCreatureMoves, battleXpFor } from '../../web/src/games/starship/game.ts'

const rawSpecies = JSON.parse(fs.readFileSync('docs/game-design/sources/seer-monsters.json', 'utf8'))
const rawMoves = JSON.parse(fs.readFileSync('docs/game-design/sources/seer-moves.json', 'utf8'))
const observations = JSON.parse(fs.readFileSync('docs/game-design/sources/seer-legacy-observations.json', 'utf8'))
const day = '2026-12-04'
const neutral = { iv: 31, nature: 21, evs: {} }
const fighter = (speciesId, level = 100, moveIds) => fighterFor({ speciesId, level, ...neutral, moveIds })
const roll = () => 0.5

const manifest = JSON.parse(fs.readFileSync('docs/game-design/sources/manifest.json', 'utf8'))
for (const entry of manifest.sources) {
  assert.equal(createHash('sha256').update(fs.readFileSync(`docs/game-design/sources/${entry.file}`)).digest('hex'), entry.sha256, `Source hash: ${entry.file}`)
}

for (const raw of rawSpecies) {
  const entry = Object.values(species).find(item => item.number === raw.ID)
  assert.deepEqual(Object.values(entry.stats), [raw.HP, raw.Atk, raw.Def, raw.SpAtk, raw.SpDef, raw.Spd])
  assert.deepEqual(entry.learnset, raw.LearnableMoves.Move.map(move => ({ level: move.LearningLv, moveId: String(move.ID) })))
  assert.equal(Object.values(entry.evYield).reduce((a, b) => a + b, 0), raw.YieldingEV.split(' ').map(Number).reduce((a, b) => a + b, 0))
}
for (const raw of rawMoves) {
  const move = moves[raw.ID]
  assert.equal(move.originalName, raw.Name)
  assert.deepEqual([move.power, move.pp, move.accuracy, move.priority], [raw.Power ?? 0, raw.MaxPP, raw.Accuracy, raw.Priority ?? 0])
  assert.equal(move.alwaysHit, Boolean(raw.MustHit))
  assert.equal(move.criticalRate, raw.Category === 4 ? 0 : (raw.CritRate ?? 1) / 16)
}
assert.equal(Object.keys(moves).length, rawMoves.length)
assert.deepEqual(fighter('fire-monkey', 5).moves.map(move => move.id), ['10006', '20004'])
assert.deepEqual(fighter('fire-monkey', 7).moves.map(move => move.id), ['10006', '20004', '10007'])
assert.deepEqual(fighter('pippi', 2).moves.map(move => move.id), ['10001'])
assert.deepEqual(fighter('bel', 6).moves.map(move => move.id), ['10001', '20035'])
assert.deepEqual(fighter('mushroom-boss', 10).moves.map(move => move.id), ['10001', '20004', '10042', '20020'])
assert.deepEqual(statsFor({ speciesId: 'blazing-ape', level: 100, ...neutral }), { hp: 293, attack: 244, defense: 178, specialAttack: 244, specialDefense: 178, speed: 252 })
assert.equal(statsFor({ speciesId: 'blazing-ape', level: 100, iv: 31, nature: 1, evs: { attack: 255 } }).attack, 338)
assert.equal(statsFor({ speciesId: 'fire-monkey', level: 5, iv: 0, nature: 21 }).hp, 19)

const attacker = fighter('blazing-ape', 57, ['10007', '10035', '20014', '10032'])
const target = fighter('mushroom-boss', 55)
const expected = Math.floor(((57 * 0.4 + 2) * 40 * statsFor(attacker).specialAttack / statsFor(target).specialDefense / 50 + 2) * 1.5 * 2)
assert.equal(damageFor(attacker, target, moves['10007']), expected)
assert.ok(damageFor(attacker, target, moves['10007'], 217) < expected)
assert.equal(damageFor(attacker, target, moves['10007'], 255, true), 145)
assert.ok(damageFor(attacker, fighter('bel', 55), moves['10007']) < expected)
assert.equal(damageFor(target, fighter('pippi', 55), moves['10014']), 0)
const leer = performMove(fighter('fire-monkey', 5), fighter('pippi', 2), '20004', 1, roll)
assert.equal(leer.damage, 0)
assert.equal(leer.defender.stages.defense, -1)
assert.equal(leer.attacker.moves.find(slot => slot.id === '20004').pp, 29)
assert.ok(damageFor(attacker, { ...target, stages: { defense: -1 } }, moves['10006']) > damageFor(attacker, target, moves['10006']))
const meditate = performMove(attacker, target, '20014', 1, roll)
assert.equal(meditate.attacker.stages.attack, 1)
assert.equal(meditate.attacker.stages.specialAttack, 1)
const punished = { ...target, stages: { attack: 3, defense: 2 } }
assert.ok(damageFor(attacker, punished, moves['10032']) > damageFor(attacker, { ...punished, stages: { defense: 2 } }, moves['10032']))
const multi = performMove(fighter('flame-monkey', 30), target, '10029', 1, roll)
assert.match(multi.lines[0], /4 hits/)
const miss = performMove(fighter('bean-sprout', 19), target, '20019', 1, () => 0.99)
assert.match(miss.lines[0], /Missed/)
assert.equal(miss.defender.conditions.length, 0)
assert.equal(accuracyFor({ ...attacker, stages: { accuracy: -6 } }, moves['10001']), 23.75)
const poison = performMove(fighter('bean-sprout', 19), target, '20020', 1, roll)
assert.equal(poison.defender.conditions[0].kind, 'poison')
assert.equal(finishRound(poison.defender).damage, Math.floor(statsFor(target).hp / 8))
const sleeping = performMove(fighter('bean-sprout', 19), target, '20019', 1, () => 0.1)
assert.equal(performMove(sleeping.defender, attacker, '10001', 1, roll).label, 'Unable')
assert.equal(performMove(attacker, sleeping.defender, '10006', 2, roll).defender.conditions.some(c => c.kind === 'sleep'), false)
const healed = performMove({ ...target, hp: 1 }, attacker, '20027', 1, roll)
assert.equal(healed.attacker.hp, 1 + Math.floor(statsFor(target).hp / 2))
const shield = performMove(target, attacker, '20055', 1, roll)
const blocked = performMove(attacker, shield.attacker, '10007', 1, roll)
assert.equal(blocked.damage, 0)
assert.equal(blocked.defender.shield, 0)
const recoil = performMove(attacker, target, '10035', 1, roll)
assert.equal(attacker.hp - recoil.attacker.hp, Math.floor(recoil.damage / 4))
const rest = performMove(target, attacker, '10115', 1, roll)
assert.equal(performMove(rest.attacker, attacker, '10001', 2, roll).label, 'Unable')
assert.notEqual(performMove(rest.attacker, attacker, '10001', 3, roll).label, 'Unable')
assert.equal(usableMoves({ ...attacker, moves: attacker.moves.map(slot => ({ ...slot, pp: 0 })) })[0].power, 40)

// Published 2010 per-level table values, independent of the curve implementation.
for (const [level, mediumSlow, slow] of [[1, 9, 10], [2, 48, 23], [3, 39, 47], [10, 182, 413], [14, 423, 788], [99, 32757, 37127]]) {
  assert.equal(xpToNextLevel({ speciesId: 'fire-monkey', level }), mediumSlow)
  assert.equal(xpToNextLevel({ speciesId: 'mushroom-boss', level }), slow)
}
assert.equal(totalXpAtLevel('fire-monkey', 100), 1059860)
assert.equal(xpToNextLevel({ speciesId: 'fire-monkey', level: 100 }), 0)
for (const observation of observations.battleExperience.observations) {
  const entry = Object.entries(species).find(([, item]) => item.number === observation.number)
  if (entry && [10, 30, 47].includes(observation.number)) assert.equal(battleXpFor({ speciesId: entry[0], level: observation.level }), observation.xp)
}

let save = newSave(roll)
save.roster[0] = { ...save.roster[0], ...neutral }
save = startBattle(save, planets[0], 1, day, roll)
const original = JSON.stringify(save)
const statusTurn = useMove(save, '20004', day, roll)
assert.equal(JSON.stringify(save), original, 'turns must not mutate saved state')
assert.equal(statusTurn.battle.opponent.stages.defense, -1)
assert.equal(setCreatureMoves(save, 1, ['10006']), save, 'loadouts are locked in battle')
assert.equal(useMove(save, '10035', day, roll), save, 'unlearned move is rejected')
for (let round = 0; !save.battle.result && round < 30; round++) save = useMove(save, '10006', day, roll)
assert.equal(save.battle.result, 'won')
assert.equal(save.roster[0].xp, 8)
assert.equal(save.roster[0].evs.attack, 1)
assert.equal(save.wildWins.pippi, 1)
assert.equal(stageStatus(save, planets[0], 2, day), 'daily-limit')
save = startBattle(save, planets[0], 1, day, roll)
for (let round = 0; !save.battle.result && round < 30; round++) save = useMove(save, '10006', day, roll)
save = startBattle(save, planets[0], 1, day, roll)
save = useMove(save, '10006', day, roll)
assert.equal(save.battle.result, undefined)
const caught = capture(save, day)
assert.equal(caught.battle.result, 'caught')
assert.equal(caught.roster[1].iv, save.battle.opponent.iv)
assert.equal(caught.roster[1].nature, save.battle.opponent.nature)
assert.equal(caught.roster[1].xp, 0)
assert.equal(evolutionOf({ id: 1, speciesId: 'fire-monkey', level: 13, xp: 0 }), undefined)
const ready = { ...newSave(roll), roster: [{ id: 1, speciesId: 'fire-monkey', level: 14, xp: 0, ...neutral }] }
assert.equal(evolve(ready, 1).roster[0].speciesId, 'flame-monkey')
assert.equal(evolutionOf({ ...ready.roster[0], speciesId: 'flame-monkey', level: 36 }), 'blazing-ape')
const normalizedCaught = restoreSave(JSON.stringify(caught))
assert.deepEqual(normalizedCaught.roster.map(({ moveIds, ...creature }) => creature), caught.roster)
assert.deepEqual(normalizedCaught.battle, caught.battle)
assert.deepEqual(restoreSave(JSON.stringify(normalizedCaught)), normalizedCaught)

const prioritySave = { ...newSave(roll), battle: { planetId: 'cross-star', stage: 1, turn: 1, player: fighter('pippi', 5, ['10008']), opponent: fighter('blazing-ape', 100, ['10006']), log: [] } }
assert.match(useMove(prioritySave, '10008', day, roll).battle.log[0], /^Pippi used/)
const bossSave = { ...newSave(roll), cleared: { 'cross-star': 9 }, roster: [{ id: 1, speciesId: 'flame-monkey', level: 14, xp: 0, ...neutral }] }
let boss = startBattle(bossSave, planets[0], 10, day, roll)
for (let round = 0; !boss.battle.result && round < 30; round++) boss = useMove(boss, '10007', day, roll)
assert.equal(boss.battle.result, 'won')
assert.equal(boss.cleared['cross-star'], 10)
const capped = { ...newSave(roll), roster: [{ id: 1, speciesId: 'blazing-ape', level: 100, xp: 0, ...neutral, evs: { attack: 255, speed: 255 } }] }
let capBattle = startBattle(capped, planets[0], 1, day, roll)
capBattle = useMove(capBattle, capBattle.battle.player.moves.find(slot => moves[slot.id].power > 0).id, day, roll)
assert.equal(capBattle.roster[0].level, 100)
assert.equal(capBattle.roster[0].xp, 0)
assert.equal(Object.values(capBattle.roster[0].evs).reduce((sum, value) => sum + value, 0), 510)

const legacy = { version: 1, cleared: { 'cross-star': 4 }, lastClearDay: day, roster: [{ id: 1, speciesId: 'ember-scout', level: 5, xp: 15 }], wildWins: { pippi: 2 }, leadId: 1, capsules: 7, battle: { planetId: 'cross-star', stage: 1, turn: 3, player: { speciesId: 'ember-scout', level: 5, hp: 15, moves: [{ id: 'hold-back', pp: 2 }] }, opponent: { speciesId: 'pippi', level: 2, hp: 6, moves: [{ id: 'tap', pp: 4 }] }, log: [] } }
const restored = restoreSave(JSON.stringify(legacy))
assert.equal(restored.version, 4)
assert.equal(restored.roster[0].speciesId, 'fire-monkey')
assert.equal(restored.roster[0].xp, Math.floor(xpToNextLevel(restored.roster[0]) / 2))
assert.deepEqual(restored.battle.player.moves.map(slot => slot.id), ['10006', '20004'])
assert.deepEqual(restored.cleared, legacy.cleared)
assert.equal(restored.capsules, 7)
assert.equal(restored.battle.turn, 3)
assert.equal(restored.battle.player.hp, Math.round(statsFor(restored.battle.player).hp / 2))
console.log('PASS: 36 species / 189 moves, original stat and XP examples, effects, PP, loadouts, battles, capture, evolution and save migration.')
