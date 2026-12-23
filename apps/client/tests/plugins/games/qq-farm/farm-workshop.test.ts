import { describe, expect, test } from 'vitest'
import { hasBit } from '@/plugins/games/qq-farm/model/bitmask.helper.ts'
import {
  RECIPE_IDS,
  WORKSHOP_RECIPES,
  WORKSHOP_UPGRADES,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import type {
  WorkshopIngredient,
  WorkshopRecipe,
} from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { orderFor, ordersFor } from '@/plugins/games/qq-farm/model/orders.helper.ts'
import { byproductCount, setByproduct } from '@/plugins/games/qq-farm/model/production.helper.ts'
import { ingredientCount } from '@/plugins/games/qq-farm/actions/workshop.reducer.ts'
import { establishedRoom, act, stockOf } from './farm-overhaul.fixture.ts'
import { alice, BASE_TIME } from './farm.fixture.ts'
import type { FarmRoomState } from '@/plugins/games/qq-farm/model/types.ts'

const supply = (room: FarmRoomState, ingredients: readonly WorkshopIngredient[], multiple = 1) => {
  const stock = stockOf(room)
  for (const item of ingredients) {
    const quantity = item.quantity * multiple
    if (item.kind === 'crop') room.players.alice.barn[item.id] = quantity
    else if (item.kind === 'byproduct') setByproduct(stock, item.id, quantity)
    else if (item.kind === 'fish') stock.fish[item.id] = quantity
    else if (item.kind === 'product') stock.products[item.id] = quantity
    else stock.poop = quantity
  }
}
const outputCount = (room: FarmRoomState, recipe: WorkshopRecipe): number => {
  const { output } = recipe
  if (output.kind === 'item') return room.players.alice.items[output.id]
  if (output.kind === 'seed') return room.players.alice.seeds[output.id]
  return stockOf(room).products[output.id] ?? 0
}
describe('all 33 recipes and eight real machine slots', () => {
  test.for(RECIPE_IDS)(
    '%s consumes exact inputs, finishes once and credits the correct inventory',
    (id) => {
      let room = establishedRoom()
      for (const offer of WORKSHOP_UPGRADES) {
        const before = room.players.alice.coins
        room = act(room, { type: 'upgrade-workshop' })
        expect(room.players.alice.coins).toBe(before - offer.cost)
      }
      const recipe = WORKSHOP_RECIPES[id]
      supply(room, recipe.ingredients)
      const beforeOutput = outputCount(room, recipe)
      const original = structuredClone(room)
      room = act(room, { type: 'start-machine', slot: 7, recipeId: id })
      expect(act(original, { type: 'start-machine', slot: 7, recipeId: id })).toEqual(room)
      const context = { state: room, self: room.players.alice, player: alice, now: BASE_TIME }
      for (const ingredient of recipe.ingredients)
        expect(ingredientCount(context, ingredient)).toBe(0)
      expect(stockOf(room).milk).toBe(byproductCount(stockOf(room), 'milk'))
      expect(() =>
        act(room, { type: 'collect-machine', slot: 7 }, BASE_TIME + recipe.durationMs - 1),
      ).toThrow(/ready/)
      room = act(room, { type: 'collect-machine', slot: 7 }, BASE_TIME + recipe.durationMs)
      expect(outputCount(room, recipe)).toBe(beforeOutput + recipe.output.quantity)
      expect(stockOf(room).machines).toEqual([])
      expect(hasBit(stockOf(room).recipeBook, RECIPE_IDS.indexOf(id))).toBe(true)
      expect(() =>
        act(room, { type: 'collect-machine', slot: 7 }, BASE_TIME + recipe.durationMs),
      ).toThrow(/ready/)
    },
  )
  test('eight machines run in parallel with independent deadlines and busy-slot protection', () => {
    let room = establishedRoom()
    for (let i = 0; i < 8; i++) room = act(room, { type: 'upgrade-workshop' })
    supply(room, WORKSHOP_RECIPES.cream.ingredients, 8)
    for (let slot = 0; slot < 8; slot++)
      room = act(room, { type: 'start-machine', slot, recipeId: 'cream' }, BASE_TIME + slot * 60000)
    expect(stockOf(room).machines).toHaveLength(8)
    expect(stockOf(room).milk).toBe(0)
    expect(() => act(room, { type: 'start-machine', slot: 0, recipeId: 'cream' })).toThrow(
      /current/,
    )
    room = act(
      room,
      { type: 'collect-machine', slot: 0 },
      BASE_TIME + WORKSHOP_RECIPES.cream.durationMs,
    )
    expect(stockOf(room).machines).toHaveLength(7)
    expect(stockOf(room).products.cream).toBe(1)
    expect(() =>
      act(
        room,
        { type: 'collect-machine', slot: 1 },
        BASE_TIME + WORKSHOP_RECIPES.cream.durationMs,
      ),
    ).toThrow(/ready/)
    for (let slot = 1; slot < 8; slot++)
      room = act(
        room,
        { type: 'collect-machine', slot },
        BASE_TIME + WORKSHOP_RECIPES.cream.durationMs + 420000,
      )
    expect(stockOf(room).products.cream).toBe(8)
  })
  test('full output storage preserves the ready job, and selling permits a safe retry', () => {
    let room = establishedRoom()
    stockOf(room).workshop = 1
    stockOf(room).products.cream = 999
    supply(room, WORKSHOP_RECIPES.cream.ingredients)
    room = act(room, { type: 'start-machine', slot: 0, recipeId: 'cream' })
    const ready = structuredClone(room)
    expect(() =>
      act(
        room,
        { type: 'collect-machine', slot: 0 },
        BASE_TIME + WORKSHOP_RECIPES.cream.durationMs,
      ),
    ).toThrow(/full/)
    expect(room).toEqual(ready)
    room = act(
      room,
      { type: 'sell-product', productId: 'cream' },
      BASE_TIME + WORKSHOP_RECIPES.cream.durationMs,
    )
    room = act(
      room,
      { type: 'collect-machine', slot: 0 },
      BASE_TIME + WORKSHOP_RECIPES.cream.durationMs,
    )
    expect(stockOf(room).products.cream).toBe(1)
  })
  test('rejects missing ingredients, locked levels, invalid slots and maximum upgrades atomically', () => {
    const room = establishedRoom()
    stockOf(room).workshop = 8
    const before = structuredClone(room)
    expect(() => act(room, { type: 'start-machine', slot: 0, recipeId: 'royal-feast' })).toThrow(
      /ingredients/,
    )
    expect(() => act(room, { type: 'upgrade-workshop' })).toThrow(/fully/)
    supply(room, WORKSHOP_RECIPES.cream.ingredients)
    for (const slot of [-1, 8, 0.5, NaN])
      expect(() => act(room, { type: 'start-machine', slot, recipeId: 'cream' })).toThrow(/slot/)
    room.players.alice.workshopProgress = { xp: 0, level: 1 }
    expect(() => act(room, { type: 'start-machine', slot: 0, recipeId: 'jam' })).toThrow(/Unlocks/)
    expect(before.players.alice.production!.machines).toEqual([])
  })
})
describe('deterministic hot orders', () => {
  test('three stable orders contain only unlocked items and viewing never mutates the save', () => {
    const room = establishedRoom()
    stockOf(room).workshop = 6
    for (const level of [1, 2, 4, 10, 30]) {
      const farm = structuredClone(room.players.alice)
      farm.level = level
      farm.pastureProgress = { xp: 0, level }
      farm.workshopProgress = { xp: 0, level }
      const before = structuredClone(farm)
      const board = ordersFor(farm, BASE_TIME)
      expect(board).toHaveLength(3)
      expect(ordersFor(farm, BASE_TIME)).toEqual(board)
      for (const order of board) {
        expect(order.ingredients.length).toBeGreaterThanOrEqual(2)
        expect(order.ingredients.length).toBeLessThanOrEqual(3)
        expect(new Set(order.ingredients.map((item) => item.kind + ':' + item.id)).size).toBe(
          order.ingredients.length,
        )
      }
      expect(farm).toEqual(before)
    }
  })
  test('fulfills ten orders with exact rewards, replaces only its slot and resets on the next UTC day', () => {
    let room = establishedRoom()
    stockOf(room).workshop = 6
    const board = ordersFor(room.players.alice, BASE_TIME)
    for (let index = 0; index < 10; index++) {
      const order = orderFor(room.players.alice, BASE_TIME, 0)
      supply(room, order.ingredients)
      const before = room.players.alice.coins
      const original = structuredClone(room)
      room = act(room, {
        type: 'complete-order',
        slot: 0,
        dayKey: order.dayKey,
        generation: order.generation,
      })
      expect(
        act(original, {
          type: 'complete-order',
          slot: 0,
          dayKey: order.dayKey,
          generation: order.generation,
        }),
      ).toEqual(room)
      const levelBonus =
        room.players.alice.workshopProgress!.level > original.players.alice.workshopProgress!.level
          ? room.players.alice.workshopProgress!.level * 150
          : 0
      expect(room.players.alice.coins).toBe(before + order.coins + levelBonus)
      for (const item of order.ingredients)
        expect(
          ingredientCount(
            { state: room, self: room.players.alice, player: alice, now: BASE_TIME },
            item,
          ),
        ).toBe(0)
      if (index === 0)
        expect(ordersFor(room.players.alice, BASE_TIME).slice(1)).toEqual(board.slice(1))
    }
    expect(stockOf(room).ordersCompletedToday).toBe(10)
    const capped = orderFor(room.players.alice, BASE_TIME, 0)
    expect(() =>
      act(room, {
        type: 'complete-order',
        slot: 0,
        dayKey: capped.dayKey,
        generation: capped.generation,
      }),
    ).toThrow(/limit/)
    const tomorrow = BASE_TIME + 86400000
    const order = orderFor(room.players.alice, tomorrow, 0)
    supply(room, order.ingredients)
    room = act(
      room,
      { type: 'complete-order', slot: 0, dayKey: order.dayKey, generation: order.generation },
      tomorrow,
    )
    expect(stockOf(room).ordersCompletedToday).toBe(1)
  })
  test('refresh is deterministic, changes one slot, respects thirty minutes and rejects invalid slots', () => {
    let room = establishedRoom()
    const board = ordersFor(room.players.alice, BASE_TIME)
    const original = structuredClone(room)
    room = act(room, {
      type: 'refresh-order',
      slot: 1,
      dayKey: board[1].dayKey,
      generation: board[1].generation,
    })
    expect(
      act(original, {
        type: 'refresh-order',
        slot: 1,
        dayKey: board[1].dayKey,
        generation: board[1].generation,
      }),
    ).toEqual(room)
    const next = ordersFor(room.players.alice, BASE_TIME)
    expect(next[0]).toEqual(board[0])
    expect(next[2]).toEqual(board[2])
    expect(next[1].ingredients).not.toEqual(board[1].ingredients)
    expect(() =>
      act(
        room,
        {
          type: 'refresh-order',
          slot: 0,
          dayKey: board[0].dayKey,
          generation: board[0].generation,
        },
        BASE_TIME + 1799999,
      ),
    ).toThrow(/Wait/)
    expect(() =>
      act(
        room,
        {
          type: 'refresh-order',
          slot: 0,
          dayKey: board[0].dayKey,
          generation: board[0].generation,
        },
        BASE_TIME + 1800000,
      ),
    ).not.toThrow()
    for (const slot of [-1, 3, 0.5])
      expect(() =>
        act(original, { type: 'complete-order', slot, dayKey: board[0].dayKey, generation: 0 }),
      ).toThrow(/slot/)
  })
  test('missing ingredients cannot pay out or consume a partial order', () => {
    const room = establishedRoom()
    const before = structuredClone(room)
    const order = orderFor(room.players.alice, BASE_TIME, 0)
    expect(() =>
      act(room, {
        type: 'complete-order',
        slot: 0,
        dayKey: order.dayKey,
        generation: order.generation,
      }),
    ).toThrow(/ingredients/)
    expect(room).toEqual(before)
  })
  test('stale completions, refreshes and previous-day actions cannot affect a replacement order', () => {
    let room = establishedRoom()
    const order = orderFor(room.players.alice, BASE_TIME, 0)
    supply(room, order.ingredients)
    room = act(room, {
      type: 'complete-order',
      slot: 0,
      dayKey: order.dayKey,
      generation: order.generation,
    })
    const before = structuredClone(room)
    expect(() =>
      act(room, {
        type: 'complete-order',
        slot: 0,
        dayKey: order.dayKey,
        generation: order.generation,
      }),
    ).toThrow(/changed/)
    expect(() =>
      act(
        room,
        { type: 'refresh-order', slot: 0, dayKey: order.dayKey, generation: order.generation },
        BASE_TIME + 1800000,
      ),
    ).toThrow(/changed/)
    expect(() =>
      act(
        room,
        { type: 'complete-order', slot: 0, dayKey: order.dayKey, generation: order.generation },
        BASE_TIME + 86400000,
      ),
    ).toThrow(/changed/)
    expect(room).toEqual(before)
  })
})
