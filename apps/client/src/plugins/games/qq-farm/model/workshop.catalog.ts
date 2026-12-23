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
  'carp-soup',
  'koi-bowl',
  'grilled-trout',
  'smoked-catfish',
  'reef-tank',
  'seafood-rice',
  'dragon-tank',
  'seed-snow-lotus',
  'seed-treasure-bowl',
  'jasmine-tea',
  'bamboo-feast',
  'amber-elixir',
  'celestial-banquet',
  'seahorse-lantern',
  'manta-platter',
  'king-crab-hotpot',
  'jelly-lamp',
  'sailfish-steak',
  'ocean-sanctuary',
] as const satisfies readonly WorkshopRecipeId[]
const PRODUCT_IDS = [
  'cream',
  'jam',
  'bouquet',
  'cheese-cake',
  'knit-scarf',
  'truffle-pasta',
  'royal-feast',
  'carp-soup',
  'koi-bowl',
  'grilled-trout',
  'smoked-catfish',
  'reef-tank',
  'seafood-rice',
  'dragon-tank',
  'jasmine-tea',
  'bamboo-feast',
  'amber-elixir',
  'celestial-banquet',
  'seahorse-lantern',
  'manta-platter',
  'king-crab-hotpot',
  'jelly-lamp',
  'sailfish-steak',
  'ocean-sanctuary',
] as const satisfies readonly ProductId[]
type WorkshopIngredient = OrderIngredient | { kind: 'poop'; quantity: number }
type WorkshopOutput =
  | { kind: 'item'; id: keyof PlayerItems; quantity: number }
  | { kind: 'seed'; id: CropId; quantity: number }
  | { kind: 'product'; id: ProductId; quantity: number }
interface WorkshopRecipe {
  id: WorkshopRecipeId
  tab: 'items' | 'seeds' | 'goods' | 'aquatics'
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
const pondRecipe = (
  id: ProductId,
  name: string,
  level: number,
  hours: number,
  ingredients: WorkshopIngredient[],
  workshop?: number,
): WorkshopRecipe => ({
  id,
  name,
  level,
  tab: 'aquatics',
  workshop: workshop ?? (level >= 8 ? 2 : 1),
  ingredients,
  durationMs: hours * 3_600_000,
  output: { kind: 'product', id, quantity: 1 },
  value: 0,
  valueCurrency: 'coins',
  craftXp: 0,
})
const BASE_WORKSHOP_RECIPES: Readonly<Record<WorkshopRecipeId, WorkshopRecipe>> = {
  'carp-soup': pondRecipe('carp-soup', 'Carp Soup', 1, 0.5, [
    { kind: 'fish', id: 'carp', quantity: 2 },
  ]),
  'koi-bowl': pondRecipe('koi-bowl', 'Garden Fishbowl', 7, 2, [
    { kind: 'fish', id: 'koi', quantity: 1 },
    { kind: 'fish', id: 'goldfish', quantity: 1 },
  ]),
  'grilled-trout': pondRecipe('grilled-trout', 'Grilled Trout', 4, 1, [
    { kind: 'fish', id: 'trout', quantity: 2 },
  ]),
  'smoked-catfish': pondRecipe('smoked-catfish', 'Smoked Catfish', 6, 1.5, [
    { kind: 'fish', id: 'catfish', quantity: 2 },
  ]),
  'reef-tank': pondRecipe('reef-tank', 'Reef Aquarium', 11, 3, [
    { kind: 'fish', id: 'discus', quantity: 1 },
    { kind: 'fish', id: 'clownfish', quantity: 1 },
  ]),
  'seafood-rice': pondRecipe('seafood-rice', 'Seafood Rice', 18, 6, [
    { kind: 'fish', id: 'crab', quantity: 1 },
    { kind: 'fish', id: 'salmon', quantity: 1 },
  ]),
  'dragon-tank': pondRecipe('dragon-tank', 'Golden Dragon Aquarium', 26, 8, [
    { kind: 'fish', id: 'arowana', quantity: 1 },
  ]),
  'seahorse-lantern': pondRecipe(
    'seahorse-lantern',
    'Seahorse Aquarium',
    36,
    10,
    [
      { kind: 'fish', id: 'seahorse', quantity: 1 },
      { kind: 'fish', id: 'discus', quantity: 1 },
    ],
    4,
  ),
  'manta-platter': pondRecipe(
    'manta-platter',
    'Manta Sashimi',
    48,
    12,
    [{ kind: 'fish', id: 'manta', quantity: 2 }],
    5,
  ),
  'king-crab-hotpot': pondRecipe(
    'king-crab-hotpot',
    'King Crab Hotpot',
    62,
    14,
    [
      { kind: 'fish', id: 'king-crab', quantity: 1 },
      { kind: 'fish', id: 'crab', quantity: 2 },
    ],
    6,
  ),
  'jelly-lamp': pondRecipe(
    'jelly-lamp',
    'Crystal Jellyfish Tank',
    75,
    16,
    [
      { kind: 'fish', id: 'crystal-jelly', quantity: 1 },
      { kind: 'fish', id: 'arowana', quantity: 1 },
    ],
    7,
  ),
  'sailfish-steak': pondRecipe(
    'sailfish-steak',
    'Glazed Sailfish Steak',
    88,
    18,
    [{ kind: 'fish', id: 'sailfish', quantity: 2 }],
    7,
  ),
  'ocean-sanctuary': pondRecipe(
    'ocean-sanctuary',
    'Ocean Sanctuary Tank',
    100,
    24,
    [
      { kind: 'fish', id: 'whale-shark', quantity: 1 },
      { kind: 'fish', id: 'crystal-jelly', quantity: 1 },
    ],
    8,
  ),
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
    value: 600,
    valueCurrency: 'coins',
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
    value: 2000,
    valueCurrency: 'coins',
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
  'seed-snow-lotus': {
    id: 'seed-snow-lotus',
    tab: 'seeds',
    name: 'Snow Lotus Seed',
    level: 80,
    workshop: 7,
    durationMs: 22 * 3_600_000,
    ingredients: [
      { kind: 'crop', id: 'cherry', quantity: 3 },
      { kind: 'crop', id: 'mango', quantity: 2 },
      { kind: 'byproduct', id: 'bamboo-shoot', quantity: 1 },
    ],
    output: { kind: 'seed', id: 'snow-lotus', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 0,
  },
  'seed-treasure-bowl': {
    id: 'seed-treasure-bowl',
    tab: 'seeds',
    name: 'Treasure Bowl Seed',
    level: 100,
    workshop: 8,
    durationMs: 24 * 3_600_000,
    ingredients: [
      { kind: 'crop', id: 'peony', quantity: 3 },
      { kind: 'crop', id: 'baobab', quantity: 2 },
      { kind: 'byproduct', id: 'star-horn', quantity: 1 },
    ],
    output: { kind: 'seed', id: 'treasure-bowl', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 0,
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
  'jasmine-tea': {
    id: 'jasmine-tea',
    tab: 'goods',
    name: 'Jasmine Tea',
    level: 64,
    workshop: 6,
    durationMs: 16 * 3_600_000,
    ingredients: [
      { kind: 'crop', id: 'jasmine', quantity: 3 },
      { kind: 'crop', id: 'coconut', quantity: 2 },
    ],
    output: { kind: 'product', id: 'jasmine-tea', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 0,
  },
  'bamboo-feast': {
    id: 'bamboo-feast',
    tab: 'goods',
    name: 'Bamboo Fruit Platter',
    level: 74,
    workshop: 7,
    durationMs: 18 * 3_600_000,
    ingredients: [
      { kind: 'crop', id: 'cherry', quantity: 2 },
      { kind: 'byproduct', id: 'bamboo-shoot', quantity: 2 },
      { kind: 'crop', id: 'kiwi', quantity: 2 },
    ],
    output: { kind: 'product', id: 'bamboo-feast', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 0,
  },
  'amber-elixir': {
    id: 'amber-elixir',
    tab: 'goods',
    name: 'Amber Nectar',
    level: 88,
    workshop: 7,
    durationMs: 22 * 3_600_000,
    ingredients: [
      { kind: 'crop', id: 'mango', quantity: 2 },
      { kind: 'crop', id: 'loquat', quantity: 2 },
      { kind: 'byproduct', id: 'acacia-leaf', quantity: 2 },
    ],
    output: { kind: 'product', id: 'amber-elixir', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 0,
  },
  'celestial-banquet': {
    id: 'celestial-banquet',
    tab: 'goods',
    name: 'Celestial Banquet',
    level: 100,
    workshop: 8,
    durationMs: 24 * 3_600_000,
    ingredients: [
      { kind: 'crop', id: 'peony', quantity: 2 },
      { kind: 'byproduct', id: 'star-horn', quantity: 1 },
      { kind: 'fish', id: 'whale-shark', quantity: 1 },
    ],
    output: { kind: 'product', id: 'celestial-banquet', quantity: 1 },
    value: 0,
    valueCurrency: 'coins',
    craftXp: 0,
  },
}
const RECIPE_BALANCE: Readonly<
  Partial<Record<WorkshopRecipeId, { level: number; hours: number }>>
> = {
  'craft-fert-normal': { level: 1, hours: 0.5 },
  'craft-dog-food': { level: 4, hours: 1 },
  'craft-fert-fast': { level: 12, hours: 2 },
  'craft-fert-instant': { level: 30, hours: 4 },
  'seed-crystal-berry': { level: 32, hours: 6 },
  'seed-starfruit': { level: 44, hours: 12 },
  'seed-golden-lotus': { level: 55, hours: 20 },
  cream: { level: 1, hours: 1 },
  jam: { level: 8, hours: 2 },
  bouquet: { level: 15, hours: 4 },
  'cheese-cake': { level: 20, hours: 6 },
  'knit-scarf': { level: 25, hours: 8 },
  'truffle-pasta': { level: 35, hours: 12 },
  'royal-feast': { level: 50, hours: 24 },
}
const ingredientUnitPrice = (ingredient: WorkshopIngredient): number => {
  switch (ingredient.kind) {
    case 'poop':
      return PASTURE_LIMITS.poopPrice
    case 'crop':
      return CROP_CATALOG[ingredient.id].sellPrice
    case 'fish':
      return POND_CATALOG[ingredient.id].sellPrice
    case 'byproduct':
      return Object.values(ANIMAL_CATALOG).find((animal) => animal.byproductId === ingredient.id)!
        .byproductPrice
    case 'product':
      return BASE_WORKSHOP_RECIPES[ingredient.id].value
  }
}

const ingredientValue = (ingredient: WorkshopIngredient): number =>
  ingredient.quantity * ingredientUnitPrice(ingredient)
const WORKSHOP_RECIPES = Object.fromEntries(
  RECIPE_IDS.map((id) => {
    const base = BASE_WORKSHOP_RECIPES[id]
    const balance = RECIPE_BALANCE[id] ?? { level: base.level, hours: base.durationMs / 3_600_000 }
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
        craftXp: Math.round(balance.hours ** 0.96 * (60 + balance.level * 4.5)),
        value: base.output.kind === 'product' ? Math.ceil(rawValue * 1.6) : base.value,
      },
    ]
  }),
) as Readonly<Record<WorkshopRecipeId, WorkshopRecipe>>
const WORKSHOP_UPGRADES = [
  { level: 1, cost: 500, slots: 1 },
  { level: 8, cost: 1500, slots: 2 },
  { level: 18, cost: 4000, slots: 3 },
  { level: 28, cost: 10000, slots: 4 },
  { level: 40, cost: 20000, slots: 5 },
  { level: 50, cost: 40000, slots: 6 },
  { level: 70, cost: 110000, slots: 7 },
  { level: 90, cost: 240000, slots: 8 },
] as const
const ORDER_CONFIG = {
  active: 3,
  minIngredients: 2,
  maxIngredients: 3,
  coinMultiplier: 1.6,
  baseXp: 55,
  xpPerLevel: 25,
  dailyCap: 10,
  refreshMs: 30 * 60_000,
} as const
export { RECIPE_IDS, PRODUCT_IDS, WORKSHOP_RECIPES, WORKSHOP_UPGRADES, ORDER_CONFIG }
export type { WorkshopRecipe, WorkshopIngredient, WorkshopOutput }
