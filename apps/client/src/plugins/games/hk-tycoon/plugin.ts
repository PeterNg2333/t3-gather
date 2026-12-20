import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/hk-tycoon/assets/hk-tycoon-thumbnail.webp?url'
import type { HkTycoonChannel } from './channel.types.ts'
import { HK_TYCOON_DEFAULT_ROOM_ID, HK_TYCOON_PLUGIN_ID } from './model/constants.ts'
import { hkTycoonSync } from './model/sync.dto.ts'

const hkTycoonPlugin = defineGame<HkTycoonChannel, typeof hkTycoonSync>({
  kind: 'game',
  id: HK_TYCOON_PLUGIN_ID,
  name: 'HK Tycoon',
  icon: '🏙️',
  thumbnail: thumbnailUrl,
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
