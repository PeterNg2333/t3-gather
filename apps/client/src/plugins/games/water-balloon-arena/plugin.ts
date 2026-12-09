import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'

export default defineGame({
  kind: 'game',
  id: 'water-balloon-arena',
  name: 'Water Balloon Arena',
  icon: '💧',
  defaultRoomId: 'arena',
  layout: 'panel',
  View: lazy(() => import('./Arena.tsx')),
})
