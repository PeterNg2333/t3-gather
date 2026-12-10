import type { DecorationId } from './types.ts'
const DECORATION_IDS = [
  'stone-fence',
  'windmill',
  'flower-arch',
  'gazebo',
  'wooden-cottage',
  'golden-fountain',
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
    cost: 1500,
    buyXp: 60,
    harvestXpBonus: 0.02,
  },
  windmill: {
    id: 'windmill',
    name: 'Garden Windmill',
    level: 5,
    cost: 5000,
    buyXp: 150,
    harvestXpBonus: 0.03,
  },
  'flower-arch': {
    id: 'flower-arch',
    name: 'Flower Arch',
    level: 8,
    cost: 10000,
    buyXp: 280,
    harvestXpBonus: 0.04,
  },
  gazebo: {
    id: 'gazebo',
    name: 'Golden Gazebo',
    level: 12,
    cost: 18000,
    buyXp: 450,
    harvestXpBonus: 0.05,
  },
  'wooden-cottage': {
    id: 'wooden-cottage',
    name: 'Timber Villa',
    level: 18,
    cost: 45000,
    buyXp: 900,
    harvestXpBonus: 0.05,
  },
  'golden-fountain': {
    id: 'golden-fountain',
    name: 'Golden Fountain',
    level: 24,
    cost: 120000,
    buyXp: 1800,
    harvestXpBonus: 0.06,
  },
}
const MAX_DECORATION_XP_BONUS = 0.25
const decorationXpBonus = (owned: readonly DecorationId[]): number =>
  Math.min(
    MAX_DECORATION_XP_BONUS,
    [...new Set(owned)].reduce((bonus, id) => bonus + DECORATION_CATALOG[id].harvestXpBonus, 0),
  )
export { DECORATION_IDS, DECORATION_CATALOG, MAX_DECORATION_XP_BONUS, decorationXpBonus }
export type { DecorationSpec }
