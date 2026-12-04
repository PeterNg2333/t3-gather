import { lazy } from 'react'
import type { GamePlugin } from '../../core/games'

export default {
  id: 'starship',
  name: 'Starship',
  description: 'Explore the star map and raise your squad. Progress saves on this device.',
  icon: '✦',
  defaultRoomId: 'campaign',
  View: lazy(() => import('./Starship').then(module => ({ default: module.Starship }))),
} satisfies GamePlugin
