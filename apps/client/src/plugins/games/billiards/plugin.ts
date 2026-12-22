import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/billiards/assets/billiards-thumbnail.webp?url'
import { BILLIARDS_PLUGIN_ID, ROOM_DOC } from './model/constants.ts'
import { billiardsSync } from './model/sync.dto.ts'

const billiardsPlugin = defineGame({
  kind: 'game',
  id: BILLIARDS_PLUGIN_ID,
  name: 'Billiards',
  icon: '🎱',
  thumbnail: thumbnailUrl,
  defaultRoomId: ROOM_DOC.defaultRoomId,
  supportsInvite: true,
  layout: 'panel',
  sync: billiardsSync,
  View: lazy(() => import('./Billiards.tsx')),
})

export default billiardsPlugin
