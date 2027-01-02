import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/lunar-new-year/assets/lunar-festival-thumbnail.webp?url'
import { LUNAR_GAME_ID, LUNAR_ROOM_ID } from './constants.ts'
import { festivalSync } from './model/festival.sync.ts'

const lunarNewYearPlugin = defineGame({
  kind: 'game',
  id: LUNAR_GAME_ID,
  name: '新春抽獎＆紅包',
  icon: '🧧',
  thumbnail: thumbnailUrl,
  defaultRoomId: LUNAR_ROOM_ID,
  visitLabel: '進入新春會場',
  lobbyPortal: { label: '新春會場' },
  layout: 'panel',
  sync: festivalSync,
  View: lazy(() => import('./LunarNewYear.tsx')),
})

export default lunarNewYearPlugin
