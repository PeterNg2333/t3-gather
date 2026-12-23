import { useCallback, useState } from 'react'
import type { GameOverlayProps, Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonChannel, HkTycoonCommand } from '../channel.types.ts'
import '../hk-tycoon.css'
import { standingsByNetWorth, type ActivityEntry } from '../model/activity.helper.ts'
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
import { ActionDeskPanel } from './ActionDeskPanel.tsx'
import { DeedModal } from './DeedModal.tsx'
import { LobbySheet } from './LobbySheet.tsx'
import { OpponentTooltip } from './OpponentTooltip.tsx'
import { PlayerAvatar } from './PlayerAvatar.tsx'
import { PlayerRosterPanel } from './PlayerRosterPanel.tsx'
import { RulesModal } from './RulesModal.tsx'
import { TradeModal } from './TradeModal.tsx'
import { useEscapeDismiss, useHkTycoonState, useLiveTeammates } from './tycoon-overlay.hooks.ts'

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
  const isChance = card.deck === 'chance'
  return (
    <div className={`hkt-card-toast ${isChance ? 'chance' : 'chest'}`} role="status">
      <span className="hkt-card-badge">
        {hkText(locale, isChance ? 'cardChance' : 'cardChest')}
      </span>
      <span className="hkt-card-text">{cardLabel(locale, card)}</span>
      {state.activeCard.actorUid === myUid && (
        <button
          type="button"
          className="hkt-btn hkt-btn-primary"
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
  const sender = state.players.find((player) => player.uid === trade.fromUid)
  const offerNames = trade.offerTileIds.map((id) => tileName(locale, tileById(id)))
  const reqNames = trade.requestTileIds.map((id) => tileName(locale, tileById(id)))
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
          className="hkt-btn hkt-btn-primary hkt-btn-cta"
          onClick={() => onDispatch({ type: 'reset' })}
        >
          {hkText(locale, 'playAgain')}
        </button>
      </div>
    </div>
  )
}

const OverlayModals = ({
  runtime,
  teammates,
  state,
  selfPlayer,
  isMyTurn,
  locale,
  deedsOpen,
  tradeOpen,
  rulesOpen,
  onDispatch,
  onToggleLocale,
  onOpenRules,
  onCloseDeeds,
  onCloseTrade,
  onCloseRules,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly selfPlayer: PlayerState | null
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly deedsOpen: boolean
  readonly tradeOpen: boolean
  readonly rulesOpen: boolean
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onToggleLocale: () => void
  readonly onOpenRules: () => void
  readonly onCloseDeeds: () => void
  readonly onCloseTrade: () => void
  readonly onCloseRules: () => void
}) => (
  <>
    {state.status === 'lobby' && (
      <LobbySheet
        runtime={runtime}
        teammates={teammates}
        state={state}
        locale={locale}
        onDispatch={onDispatch}
        onToggleLocale={onToggleLocale}
        onOpenRules={onOpenRules}
      />
    )}
    {state.status === 'finished' && (
      <WinnerDialog
        runtime={runtime}
        teammates={teammates}
        state={state}
        locale={locale}
        onDispatch={onDispatch}
      />
    )}
    {deedsOpen && selfPlayer && (
      <DeedModal
        state={state}
        myUid={runtime.me.uid}
        isMyTurn={isMyTurn}
        locale={locale}
        onDispatch={onDispatch}
        onClose={onCloseDeeds}
      />
    )}
    {tradeOpen && selfPlayer && (
      <TradeModal
        state={state}
        myUid={runtime.me.uid}
        locale={locale}
        onDispatch={onDispatch}
        onClose={onCloseTrade}
      />
    )}
    {rulesOpen && <RulesModal locale={locale} onClose={onCloseRules} />}
  </>
)

const HkTycoonTableHud = ({
  runtime,
  teammates,
  state,
  selfPlayer,
  selectedTileId,
  activityLog,
  isMyTurn,
  locale,
  onDispatch,
  onToggleLocale,
  onOpenRules,
  onOpenDeeds,
  onOpenTrade,
  onCloseTile,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly selfPlayer: PlayerState | null
  readonly selectedTileId: number | null
  readonly activityLog: readonly ActivityEntry[]
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onToggleLocale: () => void
  readonly onOpenRules: () => void
  readonly onOpenDeeds: () => void
  readonly onOpenTrade: () => void
  readonly onCloseTile: () => void
}) => {
  const [hoveredUid, setHoveredUid] = useState<string | null>(null)
  const [pinnedUid, setPinnedUid] = useState<string | null>(null)
  const myUid = runtime.me.uid
  const active = activePlayerOf(state)
  const openOpponentUid = hoveredUid ?? pinnedUid
  const openOpponent = openOpponentUid
    ? (state.players.find((player) => player.uid === openOpponentUid && player.uid !== myUid) ??
      null)
    : null
  const incomingTrade =
    state.pendingTrade && state.pendingTrade.toUid === myUid ? state.pendingTrade : null

  return (
    <>
      <PlayerRosterPanel
        runtime={runtime}
        teammates={teammates}
        state={state}
        myUid={myUid}
        activeUid={active?.uid ?? null}
        openOpponentUid={openOpponent?.uid ?? null}
        locale={locale}
        onHoverOpponent={setHoveredUid}
        onPinOpponent={(uid) => setPinnedUid((prev) => (prev === uid ? null : uid))}
        onToggleLocale={onToggleLocale}
        onOpenRules={onOpenRules}
      />

      {openOpponent && (
        <OpponentTooltip
          runtime={runtime}
          teammates={teammates}
          state={state}
          opponent={openOpponent}
          locale={locale}
          onClose={() => {
            setHoveredUid(null)
            setPinnedUid(null)
          }}
        />
      )}

      <div className="hkt-center-stage">
        <CardToast state={state} myUid={myUid} locale={locale} onDispatch={onDispatch} />
        {incomingTrade && (
          <IncomingTradeToast
            state={state}
            trade={incomingTrade}
            locale={locale}
            onDispatch={onDispatch}
          />
        )}
      </div>

      <ActionDeskPanel
        runtime={runtime}
        teammates={teammates}
        state={state}
        selfPlayer={selfPlayer}
        myUid={myUid}
        isMyTurn={isMyTurn}
        selectedTileId={selectedTileId}
        activityLog={activityLog}
        locale={locale}
        onDispatch={onDispatch}
        onOpenDeeds={onOpenDeeds}
        onOpenTrade={onOpenTrade}
        onCloseTile={onCloseTile}
      />
    </>
  )
}

const HkTycoonOverlay = ({ runtime }: GameOverlayProps<HkTycoonChannel, typeof hkTycoonSync>) => {
  const teammates = useLiveTeammates(runtime)
  const { state, selectedTileId, locale, activityLog, dispatch, selectTile, toggleLocale } =
    useHkTycoonState(runtime)
  const [deedsOpen, setDeedsOpen] = useState(false)
  const [tradeOpen, setTradeOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)

  const handleEscape = useCallback(() => {
    if (rulesOpen) setRulesOpen(false)
    else if (deedsOpen) setDeedsOpen(false)
    else if (tradeOpen) setTradeOpen(false)
    else if (selectedTileId !== null) selectTile(null)
  }, [rulesOpen, deedsOpen, tradeOpen, selectedTileId, selectTile])

  useEscapeDismiss(handleEscape)

  if (!state) return null

  const selfPlayer = state.players.find((player) => player.uid === runtime.me.uid) ?? null
  const active = activePlayerOf(state)
  const isMyTurn = Boolean(state.status === 'playing' && active && active.uid === runtime.me.uid)

  return (
    <div className="hkt-overlay">
      {state.status !== 'lobby' && (
        <HkTycoonTableHud
          runtime={runtime}
          teammates={teammates}
          state={state}
          selfPlayer={selfPlayer}
          selectedTileId={selectedTileId}
          activityLog={activityLog}
          isMyTurn={isMyTurn}
          locale={locale}
          onDispatch={dispatch}
          onToggleLocale={toggleLocale}
          onOpenRules={() => setRulesOpen(true)}
          onOpenDeeds={() => setDeedsOpen(true)}
          onOpenTrade={() => setTradeOpen(true)}
          onCloseTile={() => selectTile(null)}
        />
      )}

      <OverlayModals
        runtime={runtime}
        teammates={teammates}
        state={state}
        selfPlayer={selfPlayer}
        isMyTurn={isMyTurn}
        locale={locale}
        deedsOpen={deedsOpen}
        tradeOpen={tradeOpen}
        rulesOpen={rulesOpen}
        onDispatch={dispatch}
        onToggleLocale={toggleLocale}
        onOpenRules={() => setRulesOpen(true)}
        onCloseDeeds={() => setDeedsOpen(false)}
        onCloseTrade={() => setTradeOpen(false)}
        onCloseRules={() => setRulesOpen(false)}
      />
    </div>
  )
}

export default HkTycoonOverlay
