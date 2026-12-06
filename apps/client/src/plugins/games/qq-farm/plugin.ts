import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import { FARM_DEFAULT_ROOM_ID, FARM_PLUGIN_ID } from '@/plugins/games/qq-farm/model/constants.ts'

const qqFarmPlugin = defineGame<FarmChannel>({
  kind: 'game',
  id: FARM_PLUGIN_ID,
  name: 'QQ Farm',
  icon: '🌾',
  defaultRoomId: FARM_DEFAULT_ROOM_ID,
  visitLabel: 'Visit Farm',
  supportsInvite: true,
  lobbyPortal: { label: 'QQ Farm' },
  layout: 'scene',
  load: () => import('./farm.module.ts').then((module) => module.farmModule),
  overlay: lazy(() => import('@/plugins/games/qq-farm/overlay/FarmOverlay.tsx')),
})

export { qqFarmPlugin }
export default qqFarmPlugin
