import { lazy } from 'react'
import { defineGame } from '@/kernel/sdk.ts'
import { OFFICE_RADIO_GAME_ID, OFFICE_RADIO_ROOM_ID } from './constants.ts'
import { officeRadioSync } from './radio.sync.ts'

const officeRadioPlugin = defineGame({
  kind: 'game',
  id: OFFICE_RADIO_GAME_ID,
  name: 'Office Radio',
  icon: '📻',
  defaultRoomId: OFFICE_RADIO_ROOM_ID,
  visitLabel: 'Open radio',
  lobbyPortal: { label: 'Radio' },
  layout: 'panel',
  sync: officeRadioSync,
  View: lazy(() => import('./OfficeRadio.tsx')),
})

export default officeRadioPlugin
