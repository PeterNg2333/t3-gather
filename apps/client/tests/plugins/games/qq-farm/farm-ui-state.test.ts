import { describe, expect, test } from 'vitest'
import {
  animalStatus,
  canScoopFish,
  canStealPasture,
  farmBatchCounts,
  friendActionCounts,
  pastureCollectionFits,
  projectProduction,
} from '@/plugins/games/qq-farm/model/production-view.helper.ts'
import { ANIMAL_CATALOG } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { checkInView, rewardFits } from '@/plugins/games/qq-farm/model/daily-view.helper.ts'
import { utcDayKey } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { guardDogAsset } from '@/plugins/games/qq-farm/model/guard-dog.helper.ts'
import { BOOK_CATEGORIES } from '@/plugins/games/qq-farm/model/book.catalog.ts'
import { bookEntries } from '@/plugins/games/qq-farm/overlay/book.helper.ts'
import {
  friendsFor,
  nextActionableFriend,
} from '@/plugins/games/qq-farm/overlay/friend-rail.helper.ts'
import { seedOffer } from '@/plugins/games/qq-farm/overlay/seed-offer.helper.ts'
import { FARM_CANVAS } from '@/plugins/games/qq-farm/scene/canvas-layout.helper.ts'
import {
  productionContextLayout,
  friendRailLayout,
} from '@/plugins/games/qq-farm/scene/production-layout.helper.ts'
import {
  FARM_CHROME,
  MACHINE_ANCHORS,
  PASTURE_ANCHORS,
  PASTURE_FLOOR,
} from '@/plugins/games/qq-farm/scene/production-layout.catalog.ts'
import { act, stockOf } from './farm-overhaul.fixture.ts'
import { BASE_TIME, alice, bob, carol } from './farm.fixture.ts'
import { populatedRoom, stockedRoom } from './farm-ui.fixture.ts'

const freeze = (value: unknown): void => {
  if (!value || typeof value !== 'object') return
  Object.freeze(value)
  for (const child of Object.values(value)) freeze(child)
}

describe('CP-4 state projection is deterministic and read-only', () => {
  test('rendering future production does not migrate or settle the live snapshot', () => {
    const room = populatedRoom()
    const before = JSON.stringify(room)
    freeze(room)
    const now = BASE_TIME + 24 * 60 * 60_000
    const first = projectProduction(room.players.alice, now)
    const second = projectProduction(room.players.alice, now)
    expect(first).toEqual(second)
    expect(first.animals.some((animal) => animal.readyBatches > 0)).toBe(true)
    expect(JSON.stringify(room)).toBe(before)
    first.animals.length = 0
    expect(room.players.alice.production?.animals).toHaveLength(12)
  })

  test('a legacy read presents the cow and in-flight job without writing defaults to either player', () => {
    const room = stockedRoom()
    const legacy = room.players.alice.production!
    delete legacy.animals
    delete legacy.machines
    legacy.cow = true
    legacy.milk = 5
    legacy.job = { recipeId: 'cream', readyAt: BASE_TIME + 60_000 }
    const before = structuredClone(room)
    freeze(room)
    const stock = projectProduction(room.players.alice, BASE_TIME)
    expect(stock.animals[0].species).toBe('cow')
    expect(stock.milk).toBe(5)
    expect(stock.machines).toEqual([{ slot: 0, recipeId: 'cream', readyAt: BASE_TIME + 60_000 }])
    expect(room).toEqual(before)
  })

  test('the visible pasture pauses without food and resumes from accumulated fed time', () => {
    let room = stockedRoom()
    stockOf(room).fodder = 0
    room = act(room, { type: 'buy-animal', species: 'cow' })
    const spec = ANIMAL_CATALOG.cow
    const now = BASE_TIME + spec.growMs + spec.cycleMs
    const paused = projectProduction(room.players.alice, now)
    expect(animalStatus(paused.animals[0], paused, now).paused).toBe(true)
    room = act(room, { type: 'add-fodder', quantity: 10, source: 'coins' }, now)
    const later = now + spec.cycleMs / 2
    const stock = projectProduction(room.players.alice, later)
    const status = animalStatus(stock.animals[0], stock, later)
    expect(status.paused).toBe(false)
    expect(status.remaining).toBe(spec.cycleMs / 2)
  })

  test('collect-all checks the combined output of two animals of the same species', () => {
    let room = stockedRoom()
    room = act(room, { type: 'buy-animal', species: 'chicken' })
    room = act(room, { type: 'buy-animal', species: 'chicken' })
    const stock = stockOf(room)
    for (const animal of stock.animals) animal.readyBatches = 1
    stock.byproducts.egg = 996
    expect(pastureCollectionFits(stock)).toBe(false)
    stock.byproducts.egg = 995
    expect(pastureCollectionFits(stock)).toBe(true)
  })

  test('friends expose crop, pasture, fish and care opportunities, with no false offers after stealing', () => {
    let room = stockedRoom()
    room = act(room, { type: 'buy-animal', species: 'cow' }, BASE_TIME, bob)
    room = act(room, { type: 'plant-fry', slot: 0, fishId: 'carp' }, BASE_TIME, bob)
    room = act(
      room,
      { type: 'plant', plotIndex: 0, cropId: 'radish', autoBuy: true },
      BASE_TIME,
      bob,
    )
    const now = BASE_TIME + ANIMAL_CATALOG.cow.growMs + ANIMAL_CATALOG.cow.cycleMs
    const counts = friendActionCounts(room.players.bob, room.players.alice.seat, now)
    expect(counts.crops).toBe(1)
    expect(counts.pasture).toBe(1)
    expect(counts.fish).toBe(1)
    expect(counts.care).toBeGreaterThan(0)
    const stock = projectProduction(room.players.bob, now)
    expect(canStealPasture(stock.animals[0])).toBe(true)
    expect(canScoopFish(stock.pondSlots[0], room.players.alice.seat, now)).toBe(true)
    room = act(
      room,
      { type: 'steal-pasture', ownerId: bob.uid, animalId: stock.animals[0].id },
      now,
    )
    room = act(room, { type: 'steal-fish', ownerId: bob.uid, slot: 0 }, now)
    const after = friendActionCounts(room.players.bob, room.players.alice.seat, now)
    expect(after.pasture).toBe(0)
    expect(after.fish).toBe(0)
    expect(friendActionCounts(room.players.bob, undefined, now).total).toBe(0)
    const friends = friendsFor(alice.uid, [alice, bob, carol], room, now)
    expect(friends.map((friend) => friend.uid)).not.toContain(alice.uid)
    expect(new Set(friends.map((friend) => friend.uid)).size).toBe(friends.length)
    expect(nextActionableFriend(friends, alice.uid)).toBe(bob.uid)
    expect(nextActionableFriend([], alice.uid)).toBeUndefined()
    expect(nextActionableFriend(friendsFor(alice.uid, [], null, now), alice.uid)).toBeUndefined()
    const partial = { ...room, players: { alice: room.players.alice } }
    const unloaded = friendsFor(alice.uid, [bob, carol], partial, now, { alice: 0, bob: 1 })
    expect(unloaded.find((friend) => friend.uid === bob.uid)).toMatchObject({
      hasFarm: true,
      counts: null,
    })
    expect(unloaded.find((friend) => friend.uid === carol.uid)).toMatchObject({
      hasFarm: false,
      counts: null,
    })
  })

  test('empty farms and zero resources never advertise work', () => {
    expect(farmBatchCounts(undefined, BASE_TIME)).toEqual({ harvest: 0, plow: 0, care: 0 })
    expect(friendActionCounts(undefined, 0, BASE_TIME).total).toBe(0)
  })

  test.each(['crystal-berry', 'starfruit', 'golden-lotus'] as const)(
    '%s cannot appear as a free shop purchase',
    (id) => {
      const farm = stockedRoom().players.alice
      expect(seedOffer(farm, id).crop.source).toBe('workshop')
      expect(seedOffer(farm, id).affordable).toBe(false)
      expect(() =>
        act(
          { schemaVersion: 1, players: { alice: farm } },
          { type: 'buy-seed', cropId: id, quantity: 1 },
        ),
      ).toThrow('Craft this seed')
    },
  )

  test.each([
    'shiba',
    'spotted',
    'dachshund',
    'husky',
    'shepherd',
    'bulldog',
    'mastiff',
    'panda-guard',
  ] as const)('%s uses the correct awake and sleeping art', (breed) => {
    const prefix = breed === 'shiba' ? 'dog' : `dog-${breed}`
    expect(guardDogAsset({ breed, fedUntil: BASE_TIME + 1 }, BASE_TIME)).toBe(`${prefix}-awake`)
    expect(guardDogAsset({ breed, fedUntil: BASE_TIME }, BASE_TIME)).toBe(`${prefix}-sleeping`)
    expect(guardDogAsset(undefined, BASE_TIME)).toBe('dog-kennel')
  })
})

describe('CP-4 daily and collection views', () => {
  test('check-in rolls over after day seven, resets after a missed day, and blocks full inventory', () => {
    const farm = stockedRoom().players.alice
    const stock = projectProduction(farm, BASE_TIME)
    const day = utcDayKey(BASE_TIME)
    stock.checkIn = { lastDayKey: day - 1, streak: 7 }
    expect(checkInView(stock, BASE_TIME).streak).toBe(1)
    stock.checkIn = { lastDayKey: day, streak: 3 }
    expect(checkInView(stock, BASE_TIME).claimed).toBe(true)
    stock.checkIn.lastDayKey = day - 2
    expect(checkInView(stock, BASE_TIME).streak).toBe(1)
    stock.fodder = 1000
    expect(rewardFits(farm, stock, { fodder: 20 })).toBe(false)
    farm.items.fertilizerNormal = 999
    expect(rewardFits(farm, stock, { items: { fertilizerNormal: 1 } })).toBe(false)
    expect(rewardFits(farm, stock, { coins: 250 })).toBe(true)
    expect(rewardFits(undefined, stock, { coins: 250 })).toBe(false)
  })

  test.each(BOOK_CATEGORIES)(
    '%s uses its own full-width bitmask, including the final catalog entry',
    (category) => {
      const stock = projectProduction(stockedRoom().players.alice, BASE_TIME)
      const fields = {
        crops: 'cropBook',
        animals: 'animalBook',
        fish: 'fishBook',
        recipes: 'recipeBook',
      } as const
      const entries = bookEntries('tc', category, stock)
      stock[fields[category]] = 2 ** (entries.length - 1)
      const last = bookEntries('tc', category, stock)
      expect(last.filter((entry) => entry.discovered)).toHaveLength(1)
      expect(last.at(-1)?.discovered).toBe(true)
      stock[fields[category]] = 2 ** entries.length - 1
      expect(bookEntries('tc', category, stock).every((entry) => entry.discovered)).toBe(true)
      expect(new Set(entries.map((entry) => entry.asset)).size).toBe(entries.length)
    },
  )
})

describe('CP-4 scene and context geometry', () => {
  test.each([
    { width: 1280, height: 720 },
    { width: 900, height: 500 },
    { width: 644, height: 362 },
    { width: 640, height: 480 },
    { width: 390, height: 320 },
    { width: 1440, height: 900 },
  ])('keeps readable context bounds inside $width × $height', (size) => {
    for (const point of [
      ...MACHINE_ANCHORS,
      ...PASTURE_ANCHORS.pen,
      ...PASTURE_ANCHORS.nest,
      { x: 0, y: 0 },
      { x: 1280, y: 720 },
    ]) {
      const layout = productionContextLayout(size, point)
      expect(layout.left).toBeGreaterThanOrEqual(layout.frame.left + 7.999)
      expect(layout.top).toBeGreaterThanOrEqual(layout.frame.top + 7.999)
      expect(layout.left + layout.width).toBeLessThanOrEqual(
        layout.frame.left + FARM_CANVAS.width * layout.frame.scale - 7.999,
      )
      expect(layout.top + layout.height).toBeLessThanOrEqual(
        layout.frame.top + FARM_CANVAS.height * layout.frame.scale - 7.999,
      )
      expect(layout.width).toBeLessThanOrEqual(layout.frame.compact ? 260 : 320)
      expect(layout.height).toBeLessThanOrEqual(layout.frame.compact ? 208 : 260)
    }
  })

  test('HUD and bottom tools occupy at most fifteen percent of the logical scene', () => {
    for (const chrome of Object.values(FARM_CHROME)) {
      const covered = chrome.hudWidth * chrome.hudHeight + chrome.toolsWidth * chrome.toolsHeight
      expect(covered / (1280 * 720)).toBeLessThanOrEqual(0.15)
    }
  })
  test.each([
    { width: 390, height: 320 },
    { width: 644, height: 362 },
    { width: 900, height: 500 },
    { width: 1280, height: 720 },
  ])(
    'expanded friends stay inside $width × $height without clipping the bottom controls',
    (size) => {
      const rail = friendRailLayout(size, true)
      const frame = productionContextLayout(size, { x: 0, y: 0 }).frame
      const canvasWidth = FARM_CANVAS.width * frame.scale
      const dockHeight = canvasWidth <= 640 ? 64 : canvasWidth <= 1050 ? 82 : 100
      expect(rail.left).toBeGreaterThanOrEqual(frame.left)
      expect(rail.left + rail.width).toBeLessThanOrEqual(
        frame.left + FARM_CANVAS.width * frame.scale - 7.999,
      )
      expect(rail.top + rail.maxHeight).toBeLessThanOrEqual(
        frame.top + FARM_CANVAS.height * frame.scale - dockHeight - 19.999,
      )
      expect(rail.maxHeight).toBeGreaterThanOrEqual(
        Math.min(140, FARM_CANVAS.height * frame.scale - dockHeight - 28),
      )
    },
  )

  test('all animals have unique anchors on the shared pasture and all eight machine pads are distinct', () => {
    const allPoints = Object.values(PASTURE_ANCHORS).flat()
    expect(new Set(allPoints.map((point) => `${point.x}:${point.y}`)).size).toBe(24)
    for (const points of Object.values(PASTURE_ANCHORS)) {
      expect(points).toHaveLength(12)
      expect(new Set(points.map((point) => `${point.x}:${point.y}`)).size).toBe(12)
      for (const point of points) {
        expect(point.x).toBeGreaterThan(PASTURE_FLOOR.left)
        expect(point.x).toBeLessThan(PASTURE_FLOOR.right)
        expect(point.y).toBeLessThan(540)
      }
    }
    expect(new Set(MACHINE_ANCHORS.map((point) => `${point.x}:${point.y}`)).size).toBe(8)
  })
})
