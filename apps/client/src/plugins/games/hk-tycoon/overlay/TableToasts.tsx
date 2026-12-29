import type { Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonCommand, RoomSlotSummary } from '../channel.types.ts'
import { standingsByNetWorth } from '../model/activity.helper.ts'
import { tileById } from '../model/board.catalog.ts'
import { cardById } from '../model/cards.catalog.ts'
import { ROOM_IDS } from '../model/constants.ts'
import {
  boardThemeOf,
  type BoardThemeId,
  type GameState,
  type PendingTrade,
} from '../model/game.dto.ts'
import type { HkTycoonTextKey } from '../model/locale.catalog.ts'
import {
  cardLabel,
  formatCash,
  hkText,
  tileName,
  type HkTycoonLocale,
} from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { isTeammateInTycoon } from '../session/tycoon-session.service.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

const cardBadgeKey = (theme: BoardThemeId, isChance: boolean): HkTycoonTextKey => {
  if (theme === 'avengers') return isChance ? 'avengersCardChance' : 'avengersCardChest'
  return isChance ? 'cardChance' : 'cardChest'
}

const CardToast = ({
  state,
  myUid,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly myUid: string
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  if (state.status !== 'playing' || !state.activeCard) return null
  const card = cardById(state.activeCard.cardId)
  if (!card) return null
  const theme = boardThemeOf(state)
  const isChance = card.deck === 'chance'
  return (
    <div className={`hkt-card-toast ${isChance ? 'chance' : 'chest'}`} role="status">
      <span className="hkt-card-badge">{hkText(locale, cardBadgeKey(theme, isChance))}</span>
      <span className="hkt-card-text">{cardLabel(locale, card, theme)}</span>
      {state.activeCard.actorUid === myUid && (
        <button
          type="button"
          className="hkt-btn hkt-btn-go"
          onClick={() => onDispatch({ type: 'dismiss-card' })}
        >
          {hkText(locale, 'ok')}
        </button>
      )}
    </div>
  )
}

const IncomingTradeToast = ({
  state,
  trade,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly trade: PendingTrade
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const theme = boardThemeOf(state)
  const sender = state.players.find((player) => player.uid === trade.fromUid)
  const offerNames = trade.offerTileIds.map((id) => tileName(locale, tileById(id), theme))
  const reqNames = trade.requestTileIds.map((id) => tileName(locale, tileById(id), theme))
  if (trade.offerCash > 0) offerNames.push(formatCash(trade.offerCash))
  if (trade.requestCash > 0) reqNames.push(formatCash(trade.requestCash))
  return (
    <div className="hkt-trade-toast" role="dialog" aria-label={hkText(locale, 'trade')}>
      <div className="hkt-trade-toast-head">
        <strong>{hkText(locale, 'fromPlayer', { name: sender?.name ?? '?' })}</strong>
      </div>
      <div className="hkt-trade-toast-body">
        <span>
          {hkText(locale, 'youGet')}: <strong>{offerNames.join(', ') || '-'}</strong>
        </span>
        <span>
          {hkText(locale, 'youGive')}: <strong>{reqNames.join(', ') || '-'}</strong>
        </span>
      </div>
      <div className="hkt-offer-btns">
        <button
          type="button"
          className="hkt-btn hkt-btn-go"
          onClick={() => onDispatch({ type: 'respond-trade', accept: true })}
        >
          {hkText(locale, 'accept')}
        </button>
        <button
          type="button"
          className="hkt-btn"
          onClick={() => onDispatch({ type: 'respond-trade', accept: false })}
        >
          {hkText(locale, 'decline')}
        </button>
      </div>
    </div>
  )
}

const SpectatorBanner = ({
  state,
  teammates,
  myUid,
  activeRoomId,
  roomSlots,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly teammates: readonly Teammate[]
  readonly myUid: string
  readonly activeRoomId: string
  readonly roomSlots: readonly RoomSlotSummary[]
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const anySeatedHumanPresent = state.players.some(
    (player) => !player.isBot && isTeammateInTycoon(teammates, player.uid, myUid),
  )
  const openSlot =
    roomSlots.find(
      (slot) =>
        slot.roomId !== activeRoomId && (slot.status === 'empty' || slot.status === 'lobby'),
    ) ?? ROOM_IDS.filter((id) => id !== activeRoomId).map((roomId) => ({ roomId }))[0]

  return (
    <div className="hkt-spectator-toast" role="status">
      <span>{hkText(locale, 'spectatingBanner')}</span>
      <div className="hkt-toggle-row">
        {openSlot && (
          <button
            type="button"
            className="hkt-btn hkt-btn-go"
            onClick={() => onDispatch({ type: 'switch-room', roomId: openSlot.roomId })}
          >
            {hkText(locale, 'switchOpenRoom')}
          </button>
        )}
        {!anySeatedHumanPresent && (
          <button
            type="button"
            className="hkt-btn hkt-btn-gold"
            onClick={() => onDispatch({ type: 'reclaim-room' })}
          >
            {hkText(locale, 'resetTable')}
          </button>
        )}
      </div>
    </div>
  )
}

const WinnerDialog = ({
  runtime,
  teammates,
  state,
  locale,
  onDispatch,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const winner = state.players.find((player) => player.uid === state.winnerUid) ?? null
  const standings = standingsByNetWorth(state)
  return (
    <div className="hkt-modal-backdrop">
      <div className="hkt-modal" role="dialog" aria-label={hkText(locale, 'winner')}>
        <div className="hkt-modal-head">
          <span className="hkt-modal-title">
            🏆 {hkText(locale, 'winner')}: {winner?.name ?? '-'}
          </span>
        </div>
        <div className="hkt-section-label">{hkText(locale, 'standings')}</div>
        <div className="hkt-lobby-players">
          {standings.map(({ player, portfolio }, index) => (
            <div key={player.uid} className="hkt-lobby-row">
              <div className="hkt-inline-owner">
                <strong>#{index + 1}</strong>
                <PlayerAvatar runtime={runtime} teammates={teammates} player={player} size="sm" />
                <strong>{player.name}</strong>
              </div>
              <span className={player.bankrupt ? 'hkt-muted-sm' : 'hkt-opp-cash'}>
                {player.bankrupt ? hkText(locale, 'bankruptTag') : formatCash(portfolio.netWorth)}
              </span>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="hkt-btn hkt-btn-go hkt-btn-cta"
          onClick={() => onDispatch({ type: 'reset' })}
        >
          {hkText(locale, 'playAgain')}
        </button>
      </div>
    </div>
  )
}

export { CardToast, IncomingTradeToast, SpectatorBanner, WinnerDialog }
