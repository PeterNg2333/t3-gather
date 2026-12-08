const FURNITURE = {
  chair: { name: 'Chair', icon: '🪑', price: 40 },
  table: { name: 'Table', icon: '🪵', price: 80 },
  plant: { name: 'Plant', icon: '🪴', price: 30 },
  lamp: { name: 'Lamp', icon: '💡', price: 60 },
  rug: { name: 'Rug', icon: '🟫', price: 50 },
  bookshelf: { name: 'Bookshelf', icon: '📚', price: 100 },
  custom: { name: 'Custom furniture', icon: '🖼️', price: 20 },
} as const
const FURNITURE_KINDS = ['chair', 'table', 'plant', 'lamp', 'rug', 'bookshelf', 'custom'] as const
const BASE_BACKGROUNDS = ['meadow', 'sunset', 'night'] as const
const BASE_LIMITS = {
  columns: 12,
  rows: 8,
  maxItems: 24,
  initialCoins: 500,
  allowanceCoins: 100,
  allowanceCap: 1000,
  allowanceIntervalMs: 86_400_000,
  maxCoins: 2200,
  maxPurchases: 1000000,
} as const

export { FURNITURE, FURNITURE_KINDS, BASE_BACKGROUNDS, BASE_LIMITS }
