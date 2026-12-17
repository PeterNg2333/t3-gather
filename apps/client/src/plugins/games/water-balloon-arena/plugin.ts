import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import { arenaSync } from './model/sync.dto.ts'

export default defineGame({
  kind: 'game',
  id: 'water-balloon-arena',
  name: 'Water Balloon Arena',
  icon: '💧',
  defaultRoomId: 'arena',
  lobbyPortal: { label: 'Water Balloon' },
  layout: 'panel',
  sync: arenaSync,
  View: lazy(() => import('./Arena.tsx')),
})
