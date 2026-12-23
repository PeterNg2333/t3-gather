import type { DecorationId } from './types.ts'
const DECORATION_IDS = [
  'stone-fence',
  'windmill',
  'flower-arch',
  'gazebo',
  'wooden-cottage',
  'golden-fountain',
  'sakura-pavilion',
  'amethyst-greenhouse',
  'sky-observatory',
  'celestial-arch',
] as const satisfies readonly DecorationId[]
interface DecorationSpec {
  id: DecorationId
  name: string
  level: number
  cost: number
  buyXp: number
  harvestXpBonus: number
}
const DECORATION_CATALOG: Readonly<Record<DecorationId, DecorationSpec>> = {
  'stone-fence': {
    id: 'stone-fence',
    name: 'Stone Fence',
    level: 3,
    cost: 1000,
    buyXp: 200,
    harvestXpBonus: 0.02,
  },
  windmill: {
    id: 'windmill',
    name: 'Garden Windmill',
    level: 5,
    cost: 3000,
    buyXp: 600,
    harvestXpBonus: 0.03,
  },
  'flower-arch': {
    id: 'flower-arch',
    name: 'Flower Arch',
    level: 8,
    cost: 6000,
    buyXp: 1200,
    harvestXpBonus: 0.04,
  },
  gazebo: {
    id: 'gazebo',
    name: 'Golden Gazebo',
    level: 12,
    cost: 10000,
    buyXp: 2000,
    harvestXpBonus: 0.05,
  },
  'wooden-cottage': {
    id: 'wooden-cottage',
    name: 'Timber Villa',
    level: 18,
    cost: 25000,
    buyXp: 5000,
    harvestXpBonus: 0.05,
  },
  'golden-fountain': {
    id: 'golden-fountain',
    name: 'Golden Fountain',
    level: 24,
    cost: 50000,
    buyXp: 10000,
    harvestXpBonus: 0.06,
  },
  'sakura-pavilion': {
    id: 'sakura-pavilion',
    name: 'Sakura Pavilion',
    level: 38,
    cost: 90000,
    buyXp: 18000,
    harvestXpBonus: 0.05,
  },
  'amethyst-greenhouse': {
    id: 'amethyst-greenhouse',
    name: 'Amethyst Greenhouse',
    level: 60,
    cost: 180000,
    buyXp: 36000,
    harvestXpBonus: 0.06,
  },
  'sky-observatory': {
    id: 'sky-observatory',
    name: 'Sky Observatory',
    level: 78,
    cost: 320000,
    buyXp: 64000,
    harvestXpBonus: 0.07,
  },
  'celestial-arch': {
    id: 'celestial-arch',
    name: 'Celestial Crystal Arch',
    level: 94,
    cost: 550000,
    buyXp: 110000,
    harvestXpBonus: 0.07,
  },
}
const MAX_DECORATION_XP_BONUS = 0.5
const decorationXpBonus = (owned: readonly DecorationId[]): number =>
  Math.min(
    MAX_DECORATION_XP_BONUS,
    [...new Set(owned)].reduce((bonus, id) => bonus + DECORATION_CATALOG[id].harvestXpBonus, 0),
  )
export { DECORATION_IDS, DECORATION_CATALOG, MAX_DECORATION_XP_BONUS, decorationXpBonus }
export type { DecorationSpec }
