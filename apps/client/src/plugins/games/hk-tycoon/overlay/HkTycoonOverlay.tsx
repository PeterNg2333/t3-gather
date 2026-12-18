import { useCallback, useState } from 'react'
import type { GameOverlayProps } from '@/kernel/sdk.ts'
import type { HkTycoonChannel, HkTycoonCommand } from '../channel.types.ts'
import '../hk-tycoon.css'
import { tileById } from '../model/board.catalog.ts'
import { cardById } from '../model/cards.catalog.ts'
import type { GameState, PendingTrade, PlayerState } from '../model/game.dto.ts'
import {
  cardLabel,
  formatCash,
  hkText,
  tileName,
  type HkTycoonLocale,
} from '../model/locale.helper.ts'
import type { HkTycoonRuntime, hkTycoonSync } from '../model/sync.dto.ts'
import { activePlayerOf } from '../model/turn.reducer.ts'
import { DeedModal } from './DeedModal.tsx'
import { LobbySheet } from './LobbySheet.tsx'
import { OpponentBar } from './OpponentBar.tsx'
import { SelfDock } from './SelfDock.tsx'
import { TileInspector } from './TileInspector.tsx'
import { TradeModal } from './TradeModal.tsx'
import { useEscapeDismiss, useHkTycoonState } from './tycoon-overlay.hooks.ts'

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
  return (
    <div className="hkt-card-toast" role="status">
      <span>{cardLabel(locale, card)}</span>
      {state.activeCard.actorUid === myUid && (
        <button
          type="button"
          className="hkt-btn"
          onClick={() => onDispatch({ type: 'dismiss-card' })}
        >
          ×
        </button>
      )}
    </div>
  )
}

const IncomingTradeToast = ({
  trade,
  locale,
  onDispatch,
}: {
  readonly trade: PendingTrade
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => (
  <div className="hkt-card-toast" style={{ top: 102 }} role="dialog">
    <span>
      {hkText(locale, 'trade')}:{' '}
      {trade.offerTileIds.map((id) => tileName(locale, tileById(id))).join(', ')}{' '}
      {trade.offerCash > 0 ? formatCash(trade.offerCash) : ''} ↔{' '}
      {trade.requestTileIds.map((id) => tileName(locale, tileById(id))).join(', ')}{' '}
      {trade.requestCash > 0 ? formatCash(trade.requestCash) : ''}
    </span>
    <button
      type="button"
      className="hkt-btn hkt-btn-primary"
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
)

const WinnerDialog = ({
  state,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const winner = state.players.find((player) => player.uid === state.winnerUid) ?? null
  return (
    <div className="hkt-modal-backdrop">
      <div className="hkt-modal" role="dialog" aria-label={hkText(locale, 'winner')}>
        <div className="hkt-modal-head">
          <span className="hkt-modal-title">
            🏆 {hkText(locale, 'winner')}: {winner?.name ?? '-'}
          </span>
        </div>
        <button
          type="button"
          className="hkt-btn hkt-btn-primary"
          onClick={() => onDispatch({ type: 'reset' })}
        >
          {hkText(locale, 'playAgain')}
        </button>
      </div>
    </div>
  )
}

const OverlayDialogs = ({
  runtime,
  state,
  selfPlayer,
  selectedTileId,
  isMyTurn,
  locale,
  deedsOpen,
  tradeOpen,
  onDispatch,
  onCloseTile,
  onCloseDeeds,
  onCloseTrade,
}: {
  readonly runtime: HkTycoonRuntime
  readonly state: GameState
  readonly selfPlayer: PlayerState | null
  readonly selectedTileId: number | null
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly deedsOpen: boolean
  readonly tradeOpen: boolean
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onCloseTile: () => void
  readonly onCloseDeeds: () => void
  readonly onCloseTrade: () => void
}) => {
  const myUid = runtime.me.uid
  const incomingTrade =
    state.pendingTrade && state.pendingTrade.toUid === myUid ? state.pendingTrade : null
  return (
    <>
      <CardToast state={state} myUid={myUid} locale={locale} onDispatch={onDispatch} />
      {incomingTrade && (
        <IncomingTradeToast trade={incomingTrade} locale={locale} onDispatch={onDispatch} />
      )}
      {selectedTileId !== null && state.status === 'playing' && (
        <TileInspector
          state={state}
          tileId={selectedTileId}
          myUid={myUid}
          isMyTurn={isMyTurn}
          locale={locale}
          onDispatch={onDispatch}
          onClose={onCloseTile}
        />
      )}
      {state.status === 'lobby' && (
        <LobbySheet runtime={runtime} state={state} locale={locale} onDispatch={onDispatch} />
      )}
      {state.status === 'finished' && (
        <WinnerDialog state={state} locale={locale} onDispatch={onDispatch} />
      )}
      {deedsOpen && selfPlayer && (
        <DeedModal
          state={state}
          myUid={myUid}
          isMyTurn={isMyTurn}
          locale={locale}
          onDispatch={onDispatch}
          onClose={onCloseDeeds}
        />
      )}
      {tradeOpen && selfPlayer && (
        <TradeModal
          state={state}
          myUid={myUid}
          locale={locale}
          onDispatch={onDispatch}
          onClose={onCloseTrade}
        />
      )}
    </>
  )
}

const HkTycoonOverlay = ({ runtime }: GameOverlayProps<HkTycoonChannel, typeof hkTycoonSync>) => {
  const { state, selectedTileId, locale, dispatch, selectTile, toggleLocale } =
    useHkTycoonState(runtime)
  const [deedsOpen, setDeedsOpen] = useState(false)
  const [tradeOpen, setTradeOpen] = useState(false)

  const handleEscape = useCallback(() => {
    if (deedsOpen) setDeedsOpen(false)
    else if (tradeOpen) setTradeOpen(false)
    else if (selectedTileId !== null) selectTile(null)
  }, [deedsOpen, tradeOpen, selectedTileId, selectTile])

  useEscapeDismiss(handleEscape)

  if (!state) return null

  const myUid = runtime.me.uid
  const selfPlayer = state.players.find((player) => player.uid === myUid) ?? null
  const opponents = state.players.filter((player) => player.uid !== myUid)
  const active = activePlayerOf(state)
  const isMyTurn = Boolean(state.status === 'playing' && active && active.uid === myUid)

  return (
    <div className="hkt-overlay">
      <OpponentBar
        runtime={runtime}
        state={state}
        opponents={opponents}
        activeUid={active?.uid ?? null}
        locale={locale}
        onToggleLocale={toggleLocale}
      />

      <OverlayDialogs
        runtime={runtime}
        state={state}
        selfPlayer={selfPlayer}
        selectedTileId={selectedTileId}
        isMyTurn={isMyTurn}
        locale={locale}
        deedsOpen={deedsOpen}
        tradeOpen={tradeOpen}
        onDispatch={dispatch}
        onCloseTile={() => selectTile(null)}
        onCloseDeeds={() => setDeedsOpen(false)}
        onCloseTrade={() => setTradeOpen(false)}
      />

      {selfPlayer && state.status === 'playing' ? (
        <SelfDock
          runtime={runtime}
          state={state}
          selfPlayer={selfPlayer}
          isMyTurn={isMyTurn}
          locale={locale}
          onDispatch={dispatch}
          onOpenDeeds={() => setDeedsOpen(true)}
          onOpenTrade={() => setTradeOpen(true)}
        />
      ) : (
        <div />
      )}
    </div>
  )
}

export default HkTycoonOverlay
