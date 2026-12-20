import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/water-balloon-arena/assets/water-balloon-arena-thumbnail.webp?url'
import { arenaSync } from './model/sync.dto.ts'

export default defineGame({
  kind: 'game',
  id: 'water-balloon-arena',
  name: 'Water Balloon Arena',
  icon: '💧',
  thumbnail: thumbnailUrl,
  defaultRoomId: 'arena',
  lobbyPortal: { label: 'Water Balloon' },
  layout: 'panel',
  sync: arenaSync,
  View: lazy(() => import('./Arena.tsx')),
})
