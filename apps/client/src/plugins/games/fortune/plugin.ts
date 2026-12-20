import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/fortune/assets/fortune-thumbnail.webp?url'
import { fortuneSync } from './fortune.sync.ts'

const fortunePlugin = defineGame({
  kind: 'game',
  id: 'fortune',
  name: '每日求籤',
  icon: '🎋',
  thumbnail: thumbnailUrl,
  defaultRoomId: 'daily',
  visitLabel: '求一支籤',
  lobbyPortal: { label: '求籤' },
  layout: 'panel',
  sync: fortuneSync,
  View: lazy(() => import('./Fortune.tsx')),
})

export default fortunePlugin
