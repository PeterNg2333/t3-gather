import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import { BILLIARDS_PLUGIN_ID } from './model/constants.ts'

const billiardsPlugin = defineGame({
  kind: 'game',
  id: BILLIARDS_PLUGIN_ID,
  name: 'Billiards',
  icon: '🎱',
  defaultRoomId: 'practice',
  layout: 'panel',
  View: lazy(() => import('./Billiards.tsx')),
})

export default billiardsPlugin
