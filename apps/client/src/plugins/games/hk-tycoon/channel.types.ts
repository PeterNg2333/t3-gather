import type {
  BoardThemeId,
  GameSettings,
  GameState,
  GameStatus,
  HomeStyleId,
  PieceId,
} from './model/game.dto.ts'
import type { HkTycoonLocale } from './model/locale.helper.ts'
import type { TradeDraft } from './model/trade.reducer.ts'

interface RoomSlotSummary {
  readonly roomId: string
  readonly status: GameStatus | 'empty'
  readonly playerCount: number
  readonly humanCount: number
  readonly theme: BoardThemeId
  readonly hasSelf: boolean
}

type HkTycoonCommand =
  | { readonly type: 'join' }
  | { readonly type: 'leave' }
  | { readonly type: 'claim-host' }
  | { readonly type: 'kick-player'; readonly targetUid: string }
  | { readonly type: 'reclaim-room' }
  | { readonly type: 'switch-room'; readonly roomId: string }
  | { readonly type: 'retry-sync' }
  | { readonly type: 'loadout'; readonly piece?: PieceId; readonly homeStyle?: HomeStyleId }
  | { readonly type: 'settings'; readonly patch: Partial<GameSettings> }
  | { readonly type: 'add-bot' }
  | { readonly type: 'remove-bot'; readonly botUid: string }
  | { readonly type: 'start' }
  | { readonly type: 'roll' }
  | { readonly type: 'buy' }
  | { readonly type: 'decline' }
  | { readonly type: 'pay-bail' }
  | { readonly type: 'use-bail-card' }
  | { readonly type: 'build'; readonly tileId: number }
  | { readonly type: 'sell'; readonly tileId: number }
  | { readonly type: 'mortgage'; readonly tileId: number }
  | { readonly type: 'unmortgage'; readonly tileId: number }
  | { readonly type: 'propose-trade'; readonly draft: TradeDraft }
  | { readonly type: 'respond-trade'; readonly accept: boolean }
  | { readonly type: 'bankrupt' }
  | { readonly type: 'end-turn' }
  | { readonly type: 'dismiss-card' }
  | { readonly type: 'reset' }

interface HkTycoonChannel {
  'state:changed': GameState | null
  'rooms:changed': {
    readonly activeRoomId: string
    readonly slots: readonly RoomSlotSummary[]
    readonly error: string | null
  }
  'state:request-sync': Record<string, never>
  'cmd:dispatch': HkTycoonCommand
  'tile:selected': { readonly tileId: number | null }
  'dice:clicked': { readonly at: number }
  'locale:changed': { readonly locale: HkTycoonLocale }
}

export type { HkTycoonChannel, HkTycoonCommand, RoomSlotSummary }
