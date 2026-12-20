import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import thumbnailUrl from '@/plugins/games/personal-base/assets/personal-base-thumbnail.webp?url'

const personalBasePlugin = defineGame({
  kind: 'game',
  id: 'personal-base',
  name: 'My Base',
  icon: '🏡',
  thumbnail: thumbnailUrl,
  defaultRoomId: 'home',
  visitLabel: 'Visit base',
  lobbyPortal: { label: 'My Base' },
  layout: 'panel',
  sync: { archetype: 'personal-space' },
  View: lazy(() => import('./PersonalBase.tsx')),
})

export default personalBasePlugin
