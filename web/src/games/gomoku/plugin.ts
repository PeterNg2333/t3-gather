import { lazy } from 'react'
import type { GamePlugin } from '../../core/games'

export default {
  id: 'gomoku',
  name: 'Gomoku',
  description: 'Challenge a teammate to five-in-a-row with live turn sync.',
  icon: '●',
  defaultRoomId: 'table-1',
  View: lazy(() => import('./Gomoku').then(module => ({ default: module.Gomoku }))),
} satisfies GamePlugin
