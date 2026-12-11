import { describe, expect, test } from 'vitest'
import { changeFarm } from '@/plugins/games/qq-farm/actions/farm.service.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { computeReadyAt } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { LAND_EXPANSION_TABLE, SOIL_CATALOG } from '@/plugins/games/qq-farm/model/land.catalog.ts'
import { alice, BASE_TIME, seedRoomWithPlayers } from './farm.fixture.ts'

const turn = { player: alice, now: BASE_TIME }

describe('farm purchase affordability', () => {
  test('a 500-coin wallet funds a strawberry and recovers its cost at the first harvest', () => {
    let room = seedRoomWithPlayers(alice)
    room.players.alice.level = 24
    expect(CROP_CATALOG.strawberry.seedCost).toBe(446)
    const before = structuredClone(room)
    const action = { type: 'plant', plotIndex: 0, cropId: 'strawberry' } as const
    const planted = changeFarm(room, action, turn)
    expect(changeFarm(room, action, turn)).toEqual(planted)
    expect(room).toEqual(before)
    expect(planted.players.alice.coins).toBe(54)

    const harvestTurn = {
      player: alice,
      now: computeReadyAt(planted.players.alice.plots[0]),
    }
    room = changeFarm(planted, { type: 'harvest', plotIndex: 0 }, harvestTurn)
    room = changeFarm(room, { type: 'sell-all' }, harvestTurn)
    expect(room.players.alice.coins).toBeGreaterThan(500)
    expect(room.players.alice.plots[0].season).toBe(2)
    const coins = room.players.alice.coins
    room = changeFarm(room, { type: 'buy-seed', cropId: 'strawberry', quantity: 1 }, harvestTurn)
    expect(room.players.alice.coins).toBe(coins - 446)
    expect(room.players.alice.seeds.strawberry).toBe(1)
    expect(room.players.alice.plots[0].season).toBe(2)
  })

  test('every purchased seed can recover its cost from half of one basic harvest', () => {
    for (const crop of Object.values(CROP_CATALOG).filter((entry) => entry.source === 'shop')) {
      const reducedHarvest = Math.floor(crop.baseYield / 2) * crop.sellPrice
      expect(reducedHarvest - crop.seedCost, crop.id).toBeGreaterThan(0)
    }
  })

  test.each(
    LAND_EXPANSION_TABLE.flatMap((spec) => [
      { spec, currency: 'coins' as const, price: spec.cost },
      { spec, currency: 'vouchers' as const, price: spec.voucherCost },
    ]),
  )('charges exactly $price $currency for plot $spec.plotIndex', ({ spec, currency, price }) => {
    const room = seedRoomWithPlayers(alice)
    const farm = room.players.alice
    farm.level = spec.unlockLevel
    farm.plots.forEach((plot) => {
      plot.unlocked = plot.index < spec.plotIndex
    })
    farm[currency] = price - 1
    const action = { type: 'expand-plot', plotIndex: spec.plotIndex, currency } as const
    const before = structuredClone(room)
    expect(() => changeFarm(room, action, turn)).toThrow(/Need/)
    expect(room).toEqual(before)

    farm[currency] = price
    const expanded = changeFarm(room, action, turn)
    expect(expanded.players.alice[currency]).toBe(0)
    expect(expanded.players.alice.plots[spec.plotIndex].unlocked).toBe(true)
    expect(() => changeFarm(expanded, action, turn)).toThrow(/already unlocked/)
    expect(changeFarm(room, action, turn)).toEqual(expanded)
    expect(farm[currency]).toBe(price)
  })

  test('keeps expansion prices increasing within the reduced late-game budget', () => {
    expect(LAND_EXPANSION_TABLE[0]).toMatchObject({ cost: 1000, voucherCost: 80 })
    expect(LAND_EXPANSION_TABLE.at(-1)).toMatchObject({ cost: 42000, voucherCost: 720 })
    for (let index = 1; index < LAND_EXPANSION_TABLE.length; index++) {
      expect(LAND_EXPANSION_TABLE[index].cost).toBeGreaterThan(LAND_EXPANSION_TABLE[index - 1].cost)
      expect(LAND_EXPANSION_TABLE[index].voucherCost).toBeGreaterThan(
        LAND_EXPANSION_TABLE[index - 1].voucherCost,
      )
    }
  })

  test.each([
    { from: 'ordinary', to: 'red', coins: 4000, vouchers: 160 },
    { from: 'red', to: 'black', coins: 15000, vouchers: 360 },
    { from: 'black', to: 'gold', coins: 40000, vouchers: 640 },
  ] as const)(
    'upgrades $from soil to $to at the reduced price',
    ({ from, to, coins, vouchers }) => {
      expect(SOIL_CATALOG[to]).toMatchObject({ upgradeCost: coins, voucherCost: vouchers })
      for (const currency of ['coins', 'vouchers'] as const) {
        const room = seedRoomWithPlayers(alice)
        const farm = room.players.alice
        farm.level = 55
        farm.coins = coins
        farm.vouchers = vouchers
        farm.plots.forEach((plot) => {
          plot.unlocked = true
          plot.soil = from
        })
        const action = { type: 'upgrade-soil', plotIndex: 0, currency } as const
        const upgraded = changeFarm(room, action, turn)
        expect(upgraded.players.alice.plots[0].soil).toBe(to)
        expect(upgraded.players.alice[currency]).toBe(0)
        expect(farm.plots[0].soil).toBe(from)
      }
    },
  )
})
