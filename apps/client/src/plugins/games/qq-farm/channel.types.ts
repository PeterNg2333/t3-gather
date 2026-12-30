import type { Uid } from '@/kernel/sdk.ts'
import type { FarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type {
  CropId,
  FarmAction,
  FarmActionFeedback,
  FarmRoomState,
  FarmTool,
  FarmEntrySummary,
} from '@/plugins/games/qq-farm/model/types.ts'

interface FarmUiSnapshot {
  locale: FarmLocale
  roomState: FarmRoomState | null
  farmSeats: Readonly<Record<Uid, number>> | null
  findingFriend: boolean
  ownerId: Uid
  selectedTool: FarmTool
  selectedSeed: CropId
  busy: boolean
  statusMessage: string
  statusTone: 'info' | 'success' | 'warning' | 'error'
  ready: boolean
  fieldReady: boolean
  entryReady: boolean
  entrySummary: FarmEntrySummary | null
}

interface FarmChannel {
  'farm:state': FarmUiSnapshot
  'farm:request-sync': Record<string, never>
  'farm:set-tool': { tool: FarmTool }
  'farm:set-seed': { cropId: CropId }
  'farm:set-owner': { ownerId: Uid }
  'farm:friend-interest': { source: 'rail' | 'friends' | 'bank'; uid: Uid; visible: boolean }
  'farm:find-next': Record<string, never>
  'farm:next-found': { ownerId: Uid | null }
  'farm:dispatch': { action: FarmAction }
  'farm:open-panel': { panel: FarmPanel; plotIndex?: number }
  'farm:set-locale': { locale: FarmLocale }
  'farm:interact': { plotIndex: number }
  'farm:panel-state': { open: boolean; fieldCovered?: boolean }
  'farm:request-panel-state': Record<string, never>
  'farm:feedback': { action: FarmAction; result: FarmActionFeedback }
  'farm:notice': { message: string; tone: FarmUiSnapshot['statusTone'] }
}

type FarmPanel =
  | 'shop'
  | 'barn'
  | 'friends'
  | 'soil'
  | 'log'
  | 'seeds'
  | 'tools'
  | 'dog'
  | 'menu'
  | 'plot'
  | 'confirm-clear'
  | 'pasture'
  | 'workshop'
  | 'pond'
  | 'decorations'
  | 'daily'
  | 'book'
  | 'training'
  | 'bank'
  | 'rat-shop'
  | 'sanctuary'
  | 'entry-summary'
  | null

export type { FarmChannel, FarmUiSnapshot, FarmPanel }
