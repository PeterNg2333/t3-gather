import { describe, expect, test } from 'vitest'
import { hasBit } from '@/plugins/games/qq-farm/model/bitmask.helper.ts'
import {
  ANIMAL_IDS,
  ANIMAL_CATALOG,
  CAT_SPEC,
} from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import {
  pastureStage,
  settlePasture,
  pastureHazards,
  FODDER_UNIT,
} from '@/plugins/games/qq-farm/model/pasture.helper.ts'
import { applyFarmTransition, changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { FarmRoomStateSchema } from '@/plugins/games/qq-farm/model/state.dto.ts'
import { establishedRoom, act, readyPasture, stockOf } from './farm-overhaul.fixture.ts'
import { alice, bob, carol, BASE_TIME } from './farm.fixture.ts'

describe('every pasture animal has a complete real lifecycle', () => {
  test('visitor actions lazily patch a CP-1 save missing new feed accounting without rewriting a third player', () => {
    const old = establishedRoom()
    delete old.players.alice.production!.fodderUsed
    const sibling = structuredClone(old.players.carol)
    const next = act(
      old,
      { type: 'help-fodder', ownerId: alice.uid, source: 'barn' },
      BASE_TIME,
      bob,
    )
    expect(next.players.alice.production).toMatchObject({ fodder: 10, fodderUsed: 0 })
    expect(next.players.carol).toEqual(sibling)
    expect(old.players.alice.production!.fodderUsed).toBeUndefined()
  })

  test('a missing sequence counter resumes beyond existing animal IDs', () => {
    const old = establishedRoom()
    const stock = stockOf(old)
    stock.animals = [
      {
        id: 'a-1',
        species: 'chicken',
        enclosure: 'nest',
        placedAt: BASE_TIME,
        lastProducedAt: BASE_TIME,
        cyclesDone: 0,
        readyBatches: 0,
        stolenBySeats: 0,
      },
    ]
    delete old.players.alice.production!.animalSeq
    const next = act(old, { type: 'buy-animal', species: 'chicken' })
    expect(next.players.alice.production!.animals!.map((animal) => animal.id)).toEqual([
      'a-1',
      'a-2',
    ])
    expect(next.players.alice.production!.animalSeq).toBe(3)
  })

  test.for(ANIMAL_IDS)(
    '%s grows, pauses without feed, resumes, produces, supports theft and whole harvest',
    (species) => {
      const spec = ANIMAL_CATALOG[species]
      let room = establishedRoom()
      room = act(room, { type: 'upgrade-enclosure', enclosure: spec.enclosure })
      room = act(room, { type: 'upgrade-enclosure', enclosure: spec.enclosure })
      room = act(room, { type: 'add-fodder', quantity: spec.fodderPerCycle, source: 'barn' })
      const beforeBuy = structuredClone(room)
      const purchase = { type: 'buy-animal', species } as const
      room = act(room, purchase)
      expect(act(beforeBuy, purchase)).toEqual(room)
      expect(beforeBuy.players.alice.production!.animals).toEqual([])
      const animalId = stockOf(room).animals[0].id
      expect(pastureStage(stockOf(room).animals[0], BASE_TIME)).toBe('cub')
      expect(pastureStage(stockOf(room).animals[0], BASE_TIME + spec.growMs * 0.4)).toBe('growing')
      expect(pastureStage(stockOf(room).animals[0], BASE_TIME + spec.growMs)).toBe('producing')
      const firstReady = BASE_TIME + spec.growMs + spec.cycleMs
      expect(() => act(room, { type: 'collect-pasture', animalId }, firstReady - 1)).toThrow(
        /ready/,
      )
      room = act(room, { type: 'collect-pasture', animalId }, firstReady)
      expect(stockOf(room).byproducts[spec.byproductId]).toBe(spec.batchQty)
      expect(stockOf(room).fodder).toBe(0)
      const refilledAt = firstReady + spec.cycleMs * 3
      expect(() => act(room, { type: 'collect-pasture', animalId }, refilledAt)).toThrow(/ready/)
      room = act(
        room,
        { type: 'add-fodder', quantity: spec.fodderPerCycle, source: 'barn' },
        refilledAt,
      )
      expect(stockOf(room).animals[0].cyclesDone).toBe(1)
      expect(stockOf(room).animals[0].fedMs).toBe(0)
      const secondReady = refilledAt + spec.cycleMs
      const beforeTheft = structuredClone(room)
      room = act(room, { type: 'steal-pasture', ownerId: alice.uid, animalId }, secondReady, bob)
      expect(
        act(beforeTheft, { type: 'steal-pasture', ownerId: alice.uid, animalId }, secondReady, bob),
      ).toEqual(room)
      expect(stockOf(room, bob.uid).byproducts[spec.byproductId]).toBe(1)
      expect(
        stockOf(room).animals[0].readyBatches * spec.batchQty -
          stockOf(room).animals[0].stolenCount!,
      ).toBe(spec.batchQty - 1)
      expect(() =>
        act(room, { type: 'steal-pasture', ownerId: alice.uid, animalId }, secondReady, bob),
      ).toThrow(/visited|reserved/)
      expect(() =>
        act(room, { type: 'steal-pasture', ownerId: alice.uid, animalId }, secondReady, carol),
      ).toThrow(/visited|reserved/)
      room = act(room, { type: 'collect-pasture', animalId }, secondReady)
      const remaining = spec.maxCycles - 2
      room = act(
        room,
        { type: 'add-fodder', quantity: remaining * spec.fodderPerCycle, source: 'barn' },
        secondReady,
      )
      const lastReady = secondReady + remaining * spec.cycleMs
      room = act(room, { type: 'collect-all-pasture' }, lastReady)
      expect(stockOf(room).byproducts[spec.byproductId]).toBe(spec.maxCycles * spec.batchQty - 1)
      if (species === 'cow') expect(stockOf(room).milk).toBe(stockOf(room).byproducts.milk)
      expect(pastureStage(stockOf(room).animals[0], lastReady)).toBe('harvestable')
      const beforeCoins = room.players.alice.coins
      room = act(room, { type: 'harvest-animal', animalId }, lastReady)
      expect(room.players.alice.coins).toBe(beforeCoins + spec.wholeHarvestCoins)
      expect(stockOf(room).animals).toEqual([])
      expect(hasBit(stockOf(room).animalBook, ANIMAL_IDS.indexOf(species))).toBe(true)
      expect(() => act(room, { type: 'harvest-animal', animalId }, lastReady)).toThrow(/no longer/)
      expect(FarmRoomStateSchema.safeParse(room).success).toBe(true)
    },
  )
  test('all twelve coexist, and feed accounting is equal for one long interval or many reloads', () => {
    let room = establishedRoom()
    for (const enclosure of ['nest', 'pen'] as const)
      for (let level = 1; level < 3; level++)
        room = act(room, { type: 'upgrade-enclosure', enclosure })
    room = act(room, { type: 'add-fodder', quantity: 1000, source: 'barn' })
    for (const species of ANIMAL_IDS.slice(0, 12)) room = act(room, { type: 'buy-animal', species })
    const coarse = structuredClone(stockOf(room))
    const fine = structuredClone(stockOf(room))
    const end =
      BASE_TIME +
      Math.max(
        ...ANIMAL_IDS.slice(0, 12).map(
          (id) =>
            ANIMAL_CATALOG[id].growMs + ANIMAL_CATALOG[id].cycleMs * ANIMAL_CATALOG[id].maxCycles,
        ),
      )
    settlePasture(coarse, end)
    for (let now = BASE_TIME + 60000; now <= end; now += 60000) settlePasture(fine, now)
    expect(fine).toEqual(coarse)
    expect(
      coarse.animals.every(
        (animal) => animal.cyclesDone === ANIMAL_CATALOG[animal.species].maxCycles,
      ),
    ).toBe(true)
    const spent = ANIMAL_IDS.slice(0, 12).reduce(
      (sum, id) => sum + ANIMAL_CATALOG[id].maxCycles * ANIMAL_CATALOG[id].fodderPerCycle,
      0,
    )
    expect(coarse.fodder).toBe(1000 - spent)
    expect(coarse.fodderUsed).toBe(0)
    expect(pastureHazards(coarse, end)).toEqual({ poop: 3, mosquitoes: 3 })
    expect(stockOf(room).animals.every((animal) => animal.cyclesDone === 0)).toBe(true)
  })
  test('collect-all takes what fits, leaves full products on the animals and says so', () => {
    const room = readyPasture(['chicken', 'chicken', 'cow'], {
      egg: 999 - ANIMAL_CATALOG.chicken.batchQty,
      milk: 0,
    })
    const result = applyFarmTransition(
      room,
      { type: 'collect-all-pasture' },
      { player: alice, now: BASE_TIME },
    )
    const stock = stockOf(result.state)
    expect(stock.byproducts.egg).toBe(999)
    expect(stock.milk).toBe(ANIMAL_CATALOG.cow.batchQty)
    expect(stock.animals.map((animal) => animal.readyBatches)).toEqual([0, 1, 0])
    expect(result.feedback.message).toContain('Storage is full for the rest.')
    expect(() => act(result.state, { type: 'collect-all-pasture' })).toThrow('Storage is full')
    stock.byproducts.egg = 0
    const retried = act(result.state, { type: 'collect-all-pasture' })
    expect(stockOf(retried).byproducts.egg).toBe(ANIMAL_CATALOG.chicken.batchQty)
  })
  test('partial production survives true trough depletion and does not accrue while empty', () => {
    let room = act(establishedRoom(), { type: 'buy-animal', species: 'cow' })
    room = act(room, { type: 'add-fodder', quantity: 1, source: 'barn' })
    const stock = stockOf(room)
    const spec = ANIMAL_CATALOG.cow
    settlePasture(stock, BASE_TIME + spec.growMs + spec.cycleMs * 10)
    expect(stock.fodder).toBe(0)
    expect(stock.animals[0].fedMs).toBe(spec.cycleMs / spec.fodderPerCycle)
    expect(stock.animals[0].cyclesDone).toBe(0)
    const resumedAt = stock.troughUpdatedAt
    room = act(room, { type: 'add-fodder', quantity: 2, source: 'barn' }, resumedAt)
    room = act(
      room,
      { type: 'collect-pasture', animalId: stock.animals[0].id },
      resumedAt + (spec.cycleMs * 2) / 3,
    )
    expect(stockOf(room).milk).toBe(2)
    expect(stockOf(room).fodder).toBe(0)
    expect(FODDER_UNIT % (spec.cycleMs / spec.fodderPerCycle)).toBe(0)
  })
  test('owner and visitors swat, sweep and top up with capped rewards and owner poop delivery', () => {
    let room = act(establishedRoom(), { type: 'buy-animal', species: 'chicken' })
    const now = BASE_TIME + 40 * 60000
    room = act(room, { type: 'swat-mosquito', ownerId: alice.uid }, now)
    const bobXp = room.players.bob.pastureProgress!.xp
    const bobCoins = room.players.bob.coins
    room = act(room, { type: 'swat-mosquito', ownerId: alice.uid }, now, bob)
    expect(room.players.bob.pastureProgress!.xp).toBe(bobXp + 4)
    expect(room.players.bob.coins).toBe(bobCoins + 1)
    room = act(room, { type: 'sweep-poop', ownerId: alice.uid }, now, bob)
    expect(stockOf(room).poop).toBe(1)
    expect(stockOf(room, bob.uid).poop).toBe(0)
    expect(room.players.bob.coins).toBe(bobCoins + 6)
    room = act(room, { type: 'sweep-poop', ownerId: alice.uid }, now)
    expect(stockOf(room).poop).toBe(2)
    room = act(room, { type: 'help-fodder', ownerId: alice.uid, source: 'barn' }, now, bob)
    expect(room.players.bob.barn.fodder).toBe(990)
    expect(stockOf(room).fodder).toBe(10)
    expect(room.players.bob.coins).toBe(bobCoins + 66)
    room.players.bob.dailyHelps.count = 150
    const capped = room.players.bob.coins
    room = act(room, { type: 'help-fodder', ownerId: alice.uid, source: 'coins' }, now, bob)
    expect(room.players.bob.coins).toBe(capped - 50)
    expect(room.players.bob.dailyHelps.count).toBe(150)
  })
  test('cat gives exactly ten pet XP, a five-minute cooldown and stronger mosquito-adjusted produce XP', () => {
    let noCat = establishedRoom()
    const stock = stockOf(noCat)
    stock.animals = [
      {
        id: 'a-0',
        species: 'deer',
        enclosure: 'pen',
        placedAt: BASE_TIME - 3600000,
        lastProducedAt: BASE_TIME,
        cyclesDone: 1,
        readyBatches: 1,
        stolenBySeats: 0,
      },
    ]
    stock.poopClearedAt = stock.mosquitoClearedAt = BASE_TIME - 3600000
    let withCat = act(structuredClone(noCat), { type: 'adopt-animal', animal: 'cat' })
    const xp = withCat.players.alice.pastureProgress!.xp
    withCat = act(withCat, { type: 'pet-cat' })
    expect(withCat.players.alice.pastureProgress!.xp).toBe(xp + 10)
    expect(() => act(withCat, { type: 'pet-cat' }, BASE_TIME + CAT_SPEC.petCooldownMs - 1)).toThrow(
      /purring/,
    )
    expect(() =>
      act(withCat, { type: 'pet-cat' }, BASE_TIME + CAT_SPEC.petCooldownMs),
    ).not.toThrow()
    const before = withCat.players.alice.pastureProgress!.xp
    noCat = act(noCat, { type: 'collect-pasture', animalId: 'a-0' })
    withCat = act(withCat, { type: 'collect-pasture', animalId: 'a-0' })
    expect(noCat.players.alice.pastureProgress!.xp).toBe(
      Math.round((ANIMAL_CATALOG.deer.wholeHarvestXp / ANIMAL_CATALOG.deer.maxCycles) * 0.85),
    )
    expect(withCat.players.alice.pastureProgress!.xp - before).toBe(
      Math.round(
        (ANIMAL_CATALOG.deer.wholeHarvestXp / ANIMAL_CATALOG.deer.maxCycles) * 0.925 * 1.1,
      ),
    )
  })
  test('rejects capacity, level, stock and permission failures without altering the input', () => {
    let room = establishedRoom()
    room = act(room, { type: 'buy-animal', species: 'chicken' })
    room = act(room, { type: 'buy-animal', species: 'chicken' })
    const before = structuredClone(room)
    expect(() => act(room, { type: 'buy-animal', species: 'chicken' })).toThrow(/full/)
    expect(() => act(room, { type: 'steal-pasture', ownerId: alice.uid, animalId: 'a-0' })).toThrow(
      /own/,
    )
    expect(() => act(room, { type: 'add-fodder', quantity: -1, source: 'barn' })).toThrow(
      /quantity/,
    )
    expect(() => act(room, { type: 'add-fodder', quantity: 1001, source: 'barn' })).toThrow(
      /quantity/,
    )
    expect(room).toEqual(before)
    room.players.alice.pastureProgress = { xp: 0, level: 1 }
    expect(() => act(room, { type: 'buy-animal', species: 'swan' })).toThrow(/unlocked/)
    room = establishedRoom()
    stockOf(room).poop = 999
    stockOf(room).animals = [
      {
        id: 'a-0',
        species: 'cow',
        enclosure: 'pen',
        placedAt: BASE_TIME,
        lastProducedAt: BASE_TIME,
        cyclesDone: 0,
        readyBatches: 0,
        stolenBySeats: 0,
      },
    ]
    expect(() =>
      changeFarm(
        room,
        { type: 'sweep-poop', ownerId: alice.uid },
        { player: bob, now: BASE_TIME + 900000 },
      ),
    ).toThrow(/full/)
    expect(stockOf(room).poop).toBe(999)
  })
})
