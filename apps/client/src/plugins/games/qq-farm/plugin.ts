import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/qq-farm/assets/qq-farm-thumbnail.webp?url'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'
import { FARM_DEFAULT_ROOM_ID, FARM_PLUGIN_ID } from '@/plugins/games/qq-farm/model/constants.ts'
import { farmSync } from './farm.sync.ts'

const qqFarmPlugin = defineGame<FarmChannel, typeof farmSync>({
  kind: 'game',
  id: FARM_PLUGIN_ID,
  name: 'Farm',
  icon: '🌾',
  thumbnail: thumbnailUrl,
  defaultRoomId: FARM_DEFAULT_ROOM_ID,
  visitLabel: 'Visit Farm',
  supportsInvite: true,
  lobbyPortal: { label: 'Farm' },
  layout: 'scene',
  sync: farmSync,
  load: () => import('./farm.module.ts').then((module) => module.farmModule),
  overlay: lazy(() => import('@/plugins/games/qq-farm/overlay/FarmOverlay.tsx')),
})

export { qqFarmPlugin }
export default qqFarmPlugin
