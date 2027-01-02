const LUNAR_NEW_YEAR_SKIN_CONFIG = {
  id: 'lunar-new-year',
  name: '777 新春賀歲 · Lunar New Year',
  availableUntil: '2027-03-01T00:00:00+08:00',
  tileSize: 32,
  zoom: 1.5,
  background: '#3d1518' as const,
  nameTag: {
    color: '#fff9e6' as const,
    background: '#5e1319' as const,
  },
  tokens: {
    '--surface': '#2a0d12',
    '--surface-muted': '#47161e',
    '--text': '#fff8e7',
    '--accent': '#f5b82e',
  },
} as const

export { LUNAR_NEW_YEAR_SKIN_CONFIG }
