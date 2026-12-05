import { lazy } from 'react'
import type { GamePlugin } from '../../core/games'

export default {
  id: 'farm',
  name: 'Garden',
  description: 'Grow a little garden. Drop by a teammate’s plots.',
  icon: '🌱',
  defaultRoomId: 'team-garden',
  visitLabel: 'Visit farm',
  layout: 'scene',
  View: lazy(() => import('./Farm').then(module => ({ default: module.Farm }))),
} satisfies GamePlugin
