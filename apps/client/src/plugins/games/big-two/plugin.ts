import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/big-two/assets/big-two-thumbnail.webp?url'
import { BIG_TWO_PLUGIN_ID } from '@/plugins/games/big-two/model/constants.ts'
import { bigTwoSync } from './model/sync.dto.ts'

const bigTwoPlugin = defineGame({
  kind: 'game',
  id: BIG_TWO_PLUGIN_ID,
  name: '鋤大Dee',
  icon: '🀄',
  thumbnail: thumbnailUrl,
  defaultRoomId: 'lobby',
  layout: 'panel',
  sync: bigTwoSync,
  View: lazy(() => import('./BigTwo.tsx')),
})

export default bigTwoPlugin
