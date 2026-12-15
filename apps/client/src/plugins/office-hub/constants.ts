import type { LunchCategory } from '@/kernel/sdk.ts'

type OfficeHubTab = 'vote' | 'roulette' | 'sign' | 'bell'

interface StarterLunchPlace {
  readonly name: string
  readonly category: LunchCategory
}

interface PollDurationPreset {
  readonly label: string
  readonly ms: number
}

interface FootVotePreset {
  readonly label: string
  readonly question: string
  readonly optionA: string
  readonly optionB: string
}

const OFFICE_HUB_CONFIG = {
  pluginId: 'office-hub',
  kudosSidebarId: 'kudos-wall',
  topbarId: 'office-topbar',
  sidebarOrder: 22,
  kudosSidebarOrder: 23,
  topbarOrder: 10,
  defaultLunchDistrict: 'Hong Kong',
  storageKeys: {
    muted: 't3-gather:office-hub:muted',
    lunchDistrict: 't3-gather:office-hub:lunch-district',
  },
  freshBellMaxAgeMs: 15_000,
  freshKudosMaxAgeMs: 15_000,
  bellBannerDurationMs: 25_000,
  rouletteSpinDurationMs: 4_000,
  rouletteRandomBatchSize: 6,
  pollDurationPresets: [
    { label: '30s', ms: 30_000 },
    { label: '60s', ms: 60_000 },
    { label: '2m', ms: 120_000 },
  ] as readonly PollDurationPreset[],
  footVotePresets: [
    {
      label: 'Lunch: Pizza vs Sushi',
      question: 'What should we eat for lunch?',
      optionA: 'Pizza',
      optionB: 'Sushi',
    },
    {
      label: 'Drinks: Coffee vs Milk Tea',
      question: 'Afternoon drink run?',
      optionA: 'Coffee',
      optionB: 'Milk Tea',
    },
  ] as readonly FootVotePreset[],
} as const

const DEFAULT_LUNCH_PLACES: readonly StarterLunchPlace[] = [
  { name: 'TamJai SamGor', category: 'noodles' },
  { name: 'Ichiran Ramen', category: 'noodles' },
  { name: 'Cafe de Coral', category: 'rice' },
  { name: 'Sushiro', category: 'rice' },
  { name: 'Heytea', category: 'drinks' },
  { name: 'NOC Coffee', category: 'cafe' },
  { name: 'Bakehouse', category: 'cafe' },
  { name: 'Saizeriya', category: 'other' },
]

const ROULETTE_SLICE_COLORS: readonly string[] = [
  '#e07a5f',
  '#f2cc8f',
  '#81b29a',
  '#90b8d8',
  '#d99b9b',
  '#b5c99a',
  '#e9b872',
  '#a69cac',
  '#d48a6a',
  '#8fb8a4',
  '#c9a66b',
  '#89a7c2',
]

const LUNCH_CATEGORY_LABELS: Readonly<Record<'all' | LunchCategory, string>> = {
  all: 'All',
  noodles: 'Noodles',
  rice: 'Rice',
  drinks: 'Drinks',
  cafe: 'Cafe',
  other: 'Other',
}

export { DEFAULT_LUNCH_PLACES, LUNCH_CATEGORY_LABELS, OFFICE_HUB_CONFIG, ROULETTE_SLICE_COLORS }
export type { FootVotePreset, OfficeHubTab, PollDurationPreset, StarterLunchPlace }
