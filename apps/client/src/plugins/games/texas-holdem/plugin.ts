import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import { HOLDEM_PLUGIN_ID } from '@/plugins/games/texas-holdem/model/constants.ts'
import { holdemSync } from './model/sync.dto.ts'

const texasHoldemPlugin = defineGame({
  kind: 'game',
  id: HOLDEM_PLUGIN_ID,
  name: "Texas Hold'em",
  icon: '🃏',
  defaultRoomId: 'lobby',
  layout: 'panel',
  sync: holdemSync,
  View: lazy(() => import('./Holdem.tsx')),
})

export default texasHoldemPlugin
