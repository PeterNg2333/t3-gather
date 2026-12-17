const CHRISTMAS_SKIN_CONFIG = {
  id: 'christmas',
  name: 'Snowy 777 Christmas',
  availableUntil: '2027-01-01T00:00:00+08:00',
  tileSize: 32,
  zoom: 1.5,
  background: '#dcebf5' as const,
  nameTag: {
    color: '#fffdf7' as const,
    background: '#22382f' as const,
  },
  tokens: {
    '--surface': '#1b2b24',
    '--surface-muted': '#294036',
    '--text': '#fdf9f2',
    '--accent': '#dc3c3c',
  },
} as const

export { CHRISTMAS_SKIN_CONFIG }
