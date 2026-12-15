import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import type { TomatoChannel } from './channel.types.ts'
import { TOMATO_DEFAULT_ROOM_ID, TOMATO_PLUGIN_ID } from './constants.ts'

const tomatoKingdomPlugin = defineGame<TomatoChannel>({
  kind: 'game',
  id: TOMATO_PLUGIN_ID,
  name: 'Tomato Kingdom',
  icon: '🍅',
  defaultRoomId: TOMATO_DEFAULT_ROOM_ID,
  lobbyPortal: { label: 'Tomato Kingdom' },
  layout: 'scene',
  load: () => import('./tomato.module.ts').then((module) => module.tomatoModule),
  overlay: lazy(() => import('@/plugins/games/tomato-kingdom/overlay/TomatoOverlay.tsx')),
})

export { tomatoKingdomPlugin }
export default tomatoKingdomPlugin
