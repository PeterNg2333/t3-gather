import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import type { HkTycoonChannel } from './channel.types.ts'
import { HK_TYCOON_DEFAULT_ROOM_ID, HK_TYCOON_PLUGIN_ID } from './model/constants.ts'
import { hkTycoonSync } from './model/sync.dto.ts'

const hkTycoonPlugin = defineGame<HkTycoonChannel, typeof hkTycoonSync>({
  kind: 'game',
  id: HK_TYCOON_PLUGIN_ID,
  name: 'HK Tycoon',
  icon: '🏙️',
  defaultRoomId: HK_TYCOON_DEFAULT_ROOM_ID,
  supportsInvite: true,
  lobbyPortal: { label: 'HK Tycoon' },
  layout: 'scene',
  sync: hkTycoonSync,
  load: () => import('./tycoon.module.ts').then((module) => module.hkTycoonModule),
  overlay: lazy(() => import('./overlay/HkTycoonOverlay.tsx')),
})

export { hkTycoonPlugin }
export default hkTycoonPlugin
