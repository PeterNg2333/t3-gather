import type {
  CropId,
  CurrencyKind,
  OrderIngredient,
  PlayerItems,
  ProductId,
  WorkshopRecipeId,
} from './types.ts'
import { CROP_CATALOG } from './crops.catalog.ts'
import { ANIMAL_CATALOG, PASTURE_LIMITS } from './pasture.catalog.ts'
import { POND_CATALOG } from './pond.catalog.ts'
const RECIPE_IDS = [
  'craft-fert-normal',
  'craft-dog-food',
  'craft-fert-fast',
  'craft-fert-instant',
  'seed-crystal-berry',
  'seed-starfruit',
  'seed-golden-lotus',
  'cream',
  'jam',
  'bouquet',
  'cheese-cake',
  'knit-scarf',
  'truffle-pasta',
  'royal-feast',
] as const satisfies readonly WorkshopRecipeId[]
const PRODUCT_IDS = [
  'cream',
  'jam',
  'bouquet',
  'cheese-cake',
  'knit-scarf',
  'truffle-pasta',
  'royal-feast',
] as const satisfies readonly ProductId[]
type WorkshopIngredient = OrderIngredient | { kind: 'poop'; quantity: number }
type WorkshopOutput =
  | { kind: 'item'; id: keyof PlayerItems; quantity: number }
  | { kind: 'seed'; id: CropId; quantity: number }
  | { kind: 'product'; id: ProductId; quantity: number }
interface WorkshopRecipe {
  id: WorkshopRecipeId
  tab: 'items' | 'seeds' | 'goods'
  name: string
  level: number
  workshop: number
  durationMs: number
  ingredients: readonly WorkshopIngredient[]
  output: WorkshopOutput
  value: number
  valueCurrency: CurrencyKind
  craftXp: number
}
const BASE_WORKSHOP_RECIPES: Readonly<Record<WorkshopRecipeId, WorkshopRecipe>> = {
  'craft-fert-normal': {
    id: 'craft-fert-normal',
    tab: 'items',
    name: 'Normal Fertilizer',
    level: 1,
    workshop: 1,
    durationMs: 10 * 60_000,
    ingredients: [
      { kind: 'poop', quantity: 2 },
      { kind: 'crop', id: 'radish', quantity: 2 },
    ],
    output: { kind: 'item', id: 'fertilizerNormal', quantity: 1 },
    value: 150,
    valueCurrency: 'coins',
    craftXp: 18,
  },
  'craft-dog-food': {
    id: 'craft-dog-food',
    tab: 'items',
    name: 'Guard Dog Food',
    level: 4,
    workshop: 1,
    durationMs: 10 * 60_000,
    ingredients: [
      { kind: 'crop', id: 'corn', quantity: 2 },
      { kind: 'crop', id: 'carrot', quantity: 2 },
      { kind: 'byproduct', id: 'milk', quantity: 1 },
    ],
    output: { kind: 'item', id: 'dogFood', quantity: 1 },
    value: 200,
    valueCurrency: 'coins',
    craftXp: 24,
  },
  'craft-fert-fast': {
    id: 'craft-fert-fast',
    tab: 'items',
    name: 'Fast Fertilizer',
    level: 7,
    workshop: 2,
    durationMs: 15 * 60_000,
    ingredients: [
      { kind: 'poop', quantity: 3 },
      { kind: 'crop', id: 'corn', quantity: 2 },
      { kind: 'byproduct', id: 'egg', quantity: 1 },
    ],
    output: { kind: 'item', id: 'fertilizerFast', quantity: 1 },
    value: 20,
    valueCurrency: 'vouchers',
    craftXp: 35,
  },
  'craft-fert-instant': {
    id: 'craft-fert-instant',
    tab: 'items',
    name: 'Instant Fertilizer',
    level: 17,
    workshop: 4,
    durationMs: 25 * 60_000,
    ingredients: [
      { kind: 'poop', quantity: 4 },
      { kind: 'crop', id: 'strawberry', quantity: 2 },
      { kind: 'byproduct', id: 'peacock-plume', quantity: 1 },
    ],
    output: { kind: 'item', id: 'fertilizerInstant', quantity: 1 },
    value: 50,
    valueCurrency: 'vouchers',
    craftXp: 75,
  },
  'seed-crystal-berry': {
    id: 'seed-crystal-berry',
    tab: 'seeds',
    name: 'Crystal Berry Seed',
    level: 12,
    workshop: 3,
    durationMs: 15 * 60_000,
    ingredients: [
      { kind: 'crop', id: 'strawberry', quantity: 3 },
      { kind: 'crop', id: 'watermelon', quantity: 2 },
      { kind: 'byproduct', id: 'down-feather', quantity: 1 },
    ],
    output: { kind: 'seed', id: 'crystal-berry', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 55,
  },
  'seed-starfruit': {
    id: 'seed-starfruit',
    tab: 'seeds',
    name: 'Starfruit Seed',
    level: 20,
    workshop: 5,
    durationMs: 20 * 60_000,
    ingredients: [
      { kind: 'crop', id: 'grape', quantity: 3 },
      { kind: 'crop', id: 'blueberry', quantity: 2 },
      { kind: 'byproduct', id: 'alpaca-fleece', quantity: 1 },
    ],
    output: { kind: 'seed', id: 'starfruit', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 110,
  },
  'seed-golden-lotus': {
    id: 'seed-golden-lotus',
    tab: 'seeds',
    name: 'Golden Lotus Seed',
    level: 28,
    workshop: 6,
    durationMs: 30 * 60_000,
    ingredients: [
      { kind: 'crop', id: 'dragonfruit', quantity: 3 },
      { kind: 'crop', id: 'peach', quantity: 2 },
      { kind: 'byproduct', id: 'antler-velvet', quantity: 1 },
    ],
    output: { kind: 'seed', id: 'golden-lotus', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 200,
  },
  cream: {
    id: 'cream',
    tab: 'goods',
    name: 'Fresh Cream',
    level: 1,
    workshop: 1,
    durationMs: 10 * 60_000,
    ingredients: [{ kind: 'byproduct', id: 'milk', quantity: 2 }],
    output: { kind: 'product', id: 'cream', quantity: 1 },
    value: 160,
    valueCurrency: 'coins',
    craftXp: 22,
  },
  jam: {
    id: 'jam',
    tab: 'goods',
    name: 'Strawberry Jam',
    level: 6,
    workshop: 1,
    durationMs: 15 * 60_000,
    ingredients: [{ kind: 'crop', id: 'strawberry', quantity: 3 }],
    output: { kind: 'product', id: 'jam', quantity: 1 },
    value: 280,
    valueCurrency: 'coins',
    craftXp: 38,
  },
  bouquet: {
    id: 'bouquet',
    tab: 'goods',
    name: 'Golden Bouquet',
    level: 8,
    workshop: 2,
    durationMs: 20 * 60_000,
    ingredients: [
      { kind: 'crop', id: 'rose', quantity: 3 },
      { kind: 'crop', id: 'lavender', quantity: 2 },
    ],
    output: { kind: 'product', id: 'bouquet', quantity: 1 },
    value: 440,
    valueCurrency: 'coins',
    craftXp: 55,
  },
  'cheese-cake': {
    id: 'cheese-cake',
    tab: 'goods',
    name: 'Berry Cheesecake',
    level: 10,
    workshop: 2,
    durationMs: 20 * 60_000,
    ingredients: [
      { kind: 'byproduct', id: 'egg', quantity: 2 },
      { kind: 'byproduct', id: 'milk', quantity: 2 },
      { kind: 'crop', id: 'watermelon', quantity: 2 },
    ],
    output: { kind: 'product', id: 'cheese-cake', quantity: 1 },
    value: 440,
    valueCurrency: 'coins',
    craftXp: 72,
  },
  'knit-scarf': {
    id: 'knit-scarf',
    tab: 'goods',
    name: 'Cozy Wool Scarf',
    level: 13,
    workshop: 3,
    durationMs: 20 * 60_000,
    ingredients: [
      { kind: 'byproduct', id: 'wool', quantity: 2 },
      { kind: 'byproduct', id: 'rabbit-fur', quantity: 2 },
    ],
    output: { kind: 'product', id: 'knit-scarf', quantity: 1 },
    value: 460,
    valueCurrency: 'coins',
    craftXp: 80,
  },
  'truffle-pasta': {
    id: 'truffle-pasta',
    tab: 'goods',
    name: 'Truffle Pasta',
    level: 18,
    workshop: 4,
    durationMs: 25 * 60_000,
    ingredients: [
      { kind: 'byproduct', id: 'truffle', quantity: 2 },
      { kind: 'crop', id: 'tomato', quantity: 2 },
      { kind: 'byproduct', id: 'goat-milk', quantity: 2 },
    ],
    output: { kind: 'product', id: 'truffle-pasta', quantity: 1 },
    value: 1180,
    valueCurrency: 'coins',
    craftXp: 145,
  },
  'royal-feast': {
    id: 'royal-feast',
    tab: 'goods',
    name: 'Royal Feast',
    level: 25,
    workshop: 5,
    durationMs: 35 * 60_000,
    ingredients: [
      { kind: 'byproduct', id: 'antler-velvet', quantity: 2 },
      { kind: 'byproduct', id: 'golden-egg', quantity: 2 },
      { kind: 'fish', id: 'salmon', quantity: 2 },
    ],
    output: { kind: 'product', id: 'royal-feast', quantity: 1 },
    value: 4400,
    valueCurrency: 'coins',
    craftXp: 340,
  },
}
const RECIPE_BALANCE: Readonly<Record<WorkshopRecipeId, { level: number; hours: number }>> = {
  'craft-fert-normal': { level: 1, hours: 0.5 },
  'craft-dog-food': { level: 4, hours: 1 },
  'craft-fert-fast': { level: 12, hours: 2 },
  'craft-fert-instant': { level: 30, hours: 4 },
  'seed-crystal-berry': { level: 35, hours: 6 },
  'seed-starfruit': { level: 45, hours: 12 },
  'seed-golden-lotus': { level: 55, hours: 24 },
  cream: { level: 1, hours: 1 },
  jam: { level: 8, hours: 2 },
  bouquet: { level: 15, hours: 4 },
  'cheese-cake': { level: 20, hours: 6 },
  'knit-scarf': { level: 25, hours: 8 },
  'truffle-pasta': { level: 35, hours: 12 },
  'royal-feast': { level: 50, hours: 24 },
}
const ingredientValue = (ingredient: WorkshopIngredient): number => {
  const price =
    ingredient.kind === 'poop'
      ? PASTURE_LIMITS.poopPrice
      : ingredient.kind === 'crop'
        ? CROP_CATALOG[ingredient.id].sellPrice
        : ingredient.kind === 'fish'
          ? POND_CATALOG[ingredient.id].sellPrice
          : ingredient.kind === 'byproduct'
            ? Object.values(ANIMAL_CATALOG).find((animal) => animal.byproductId === ingredient.id)!
                .byproductPrice
            : BASE_WORKSHOP_RECIPES[ingredient.id].value
  return ingredient.quantity * price
}
const WORKSHOP_RECIPES = Object.fromEntries(
  RECIPE_IDS.map((id) => {
    const base = BASE_WORKSHOP_RECIPES[id]
    const balance = RECIPE_BALANCE[id]
    const rawValue = base.ingredients.reduce(
      (sum, ingredient) => sum + ingredientValue(ingredient),
      0,
    )
    return [
      id,
      {
        ...base,
        level: balance.level,
        durationMs: Math.round(balance.hours * 3_600_000),
        craftXp: Math.round((30 + balance.level * 2) * Math.sqrt(balance.hours)),
        value: base.output.kind === 'product' ? Math.ceil(rawValue * 1.6) : base.value,
      },
    ]
  }),
) as Readonly<Record<WorkshopRecipeId, WorkshopRecipe>>
const WORKSHOP_UPGRADES = [
  { level: 1, cost: 500, slots: 1 },
  { level: 8, cost: 2000, slots: 2 },
  { level: 18, cost: 5500, slots: 3 },
  { level: 28, cost: 14000, slots: 4 },
  { level: 40, cost: 32000, slots: 5 },
  { level: 50, cost: 70000, slots: 6 },
] as const
const ORDER_CONFIG = {
  active: 3,
  minIngredients: 2,
  maxIngredients: 3,
  coinMultiplier: 1.6,
  baseXp: 45,
  xpPerLevel: 18,
  dailyCap: 10,
  refreshMs: 30 * 60_000,
} as const
export { RECIPE_IDS, PRODUCT_IDS, WORKSHOP_RECIPES, WORKSHOP_UPGRADES, ORDER_CONFIG }
export type { WorkshopRecipe, WorkshopIngredient, WorkshopOutput }
