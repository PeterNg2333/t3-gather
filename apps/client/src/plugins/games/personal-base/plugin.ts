import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'

const personalBasePlugin = defineGame({
  kind: 'game',
  id: 'personal-base',
  name: 'My Base',
  icon: '🏡',
  defaultRoomId: 'home',
  visitLabel: 'Visit base',
  lobbyPortal: { label: 'My Base' },
  layout: 'panel',
  sync: { archetype: 'personal-space' },
  View: lazy(() => import('./PersonalBase.tsx')),
})

export default personalBasePlugin
