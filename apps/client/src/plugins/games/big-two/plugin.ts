import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import { BIG_TWO_PLUGIN_ID } from '@/plugins/games/big-two/model/constants.ts'
import { bigTwoSync } from './model/sync.dto.ts'

const bigTwoPlugin = defineGame({
  kind: 'game',
  id: BIG_TWO_PLUGIN_ID,
  name: '鋤大D Big Two',
  icon: '🀄',
  defaultRoomId: 'lobby',
  layout: 'panel',
  sync: bigTwoSync,
  View: lazy(() => import('./BigTwo.tsx')),
})

export default bigTwoPlugin
