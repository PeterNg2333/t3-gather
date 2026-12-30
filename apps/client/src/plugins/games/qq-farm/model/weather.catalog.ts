import type { CropMutationId, WeatherId } from './types.ts'

interface WeatherSpec {
  id: WeatherId
  icon: string
  weight: number
  mutationMultiplier: number
  favoredVariant: CropMutationId | null
  bonusPinecones: number
}

const WEATHER_WINDOW_MS = 2 * 60 * 60_000

const WEATHER_IDS = [
  'sunny',
  'rainy',
  'breezy',
  'golden-hour',
  'starlight',
  'rainbow',
] as const satisfies readonly WeatherId[]

const WEATHER_CATALOG: Readonly<Record<WeatherId, WeatherSpec>> = {
  sunny: {
    id: 'sunny',
    icon: '☀️',
    weight: 30,
    mutationMultiplier: 1,
    favoredVariant: null,
    bonusPinecones: 0,
  },
  rainy: {
    id: 'rainy',
    icon: '🌧️',
    weight: 22,
    mutationMultiplier: 1.4,
    favoredVariant: 'dewy',
    bonusPinecones: 0,
  },
  breezy: {
    id: 'breezy',
    icon: '🍃',
    weight: 18,
    mutationMultiplier: 1.3,
    favoredVariant: 'giant',
    bonusPinecones: 0,
  },
  'golden-hour': {
    id: 'golden-hour',
    icon: '🌅',
    weight: 14,
    mutationMultiplier: 1.8,
    favoredVariant: 'golden',
    bonusPinecones: 1,
  },
  starlight: {
    id: 'starlight',
    icon: '✨',
    weight: 10,
    mutationMultiplier: 2,
    favoredVariant: 'rainbow',
    bonusPinecones: 1,
  },
  rainbow: {
    id: 'rainbow',
    icon: '🌈',
    weight: 6,
    mutationMultiplier: 2.5,
    favoredVariant: 'rainbow',
    bonusPinecones: 2,
  },
}

const WEATHER_TOTAL_WEIGHT = WEATHER_IDS.reduce((sum, id) => sum + WEATHER_CATALOG[id].weight, 0)

export { WEATHER_CATALOG, WEATHER_IDS, WEATHER_TOTAL_WEIGHT, WEATHER_WINDOW_MS }
export type { WeatherSpec }
