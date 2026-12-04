import test from 'node:test'
import assert from 'node:assert/strict'
import { capture, captureWinsRequired, dayInJapan, moves, newSave, planets, restoreSave, species,
  stageStatus, startBattle, usableMoves, useMove } from '../web/src/games/starship/game.ts'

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
