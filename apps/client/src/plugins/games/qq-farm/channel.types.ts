import type { Uid } from '@/kernel/sdk.ts'
import type { CropId, FarmAction, FarmRoomState, FarmTool } from './types.ts'

interface FarmUiSnapshot {
  roomState: FarmRoomState | null
  ownerId: Uid
  selectedTool: FarmTool
  selectedSeed: CropId
  busy: boolean
  statusMessage: string
  statusTone: 'info' | 'success' | 'warning' | 'error'
  ready: boolean
}

interface FarmChannel {
  'farm:state': FarmUiSnapshot
  'farm:request-sync': Record<string, never>
  'farm:set-tool': { tool: FarmTool }
  'farm:set-seed': { cropId: CropId }
  'farm:set-owner': { ownerId: Uid }
  'farm:dispatch': { action: FarmAction }
  'farm:open-panel': { panel: 'shop' | 'barn' | 'friends' | 'soil' | 'log' | null }
}

export type { FarmChannel, FarmUiSnapshot }
