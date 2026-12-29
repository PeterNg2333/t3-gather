import { useCallback, useState } from 'react'
import type { GameOverlayProps, Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonChannel, HkTycoonCommand, RoomSlotSummary } from '../channel.types.ts'
import '../hk-tycoon.css'
import type { ActivityEntry } from '../model/activity.helper.ts'
import { boardThemeOf, type GameState, type PlayerState } from '../model/game.dto.ts'
import { hkText, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime, hkTycoonSync } from '../model/sync.dto.ts'
import { activePlayerOf } from '../model/turn.reducer.ts'
import { isTeammateInTycoon } from '../session/tycoon-session.service.ts'
import { ActionDeskPanel } from './ActionDeskPanel.tsx'
import { DeedModal } from './DeedModal.tsx'
import { LobbySheet } from './LobbySheet.tsx'
import { OpponentTooltip } from './OpponentTooltip.tsx'
import { PlayerRosterPanel } from './PlayerRosterPanel.tsx'
import { RulesModal } from './RulesModal.tsx'
import { CardToast, IncomingTradeToast, SpectatorBanner, WinnerDialog } from './TableToasts.tsx'
import { TradeModal } from './TradeModal.tsx'
import { useEscapeDismiss, useHkTycoonState, useLiveTeammates } from './tycoon-overlay.hooks.ts'

const OverlayModals = ({
  runtime,
  teammates,
  state,
  activeRoomId,
  roomSlots,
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
  readonly activeRoomId: string
  readonly roomSlots: readonly RoomSlotSummary[]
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
        activeRoomId={activeRoomId}
        roomSlots={roomSlots}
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
  activeRoomId,
  roomSlots,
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
  readonly activeRoomId: string
  readonly roomSlots: readonly RoomSlotSummary[]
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
  const hostPresent = isTeammateInTycoon(teammates, state.hostUid, myUid)
  const canResetToLobby = Boolean(
    state.hostUid === myUid || (selfPlayer && !hostPresent) || state.status === 'finished',
  )

  return (
    <>
      <PlayerRosterPanel
        runtime={runtime}
        teammates={teammates}
        state={state}
        myUid={myUid}
        activeUid={active?.uid ?? null}
        openOpponentUid={openOpponent?.uid ?? null}
        canResetToLobby={canResetToLobby}
        locale={locale}
        onHoverOpponent={setHoveredUid}
        onPinOpponent={(uid) => setPinnedUid((prev) => (prev === uid ? null : uid))}
        onToggleLocale={onToggleLocale}
        onOpenRules={onOpenRules}
        onResetToLobby={() => onDispatch({ type: 'reset' })}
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
        {state.status === 'playing' && !selfPlayer && (
          <SpectatorBanner
            state={state}
            teammates={teammates}
            myUid={myUid}
            activeRoomId={activeRoomId}
            roomSlots={roomSlots}
            locale={locale}
            onDispatch={onDispatch}
          />
        )}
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
  const {
    state,
    activeRoomId,
    roomSlots,
    syncError,
    selectedTileId,
    locale,
    activityLog,
    dispatch,
    selectTile,
    toggleLocale,
  } = useHkTycoonState(runtime)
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

  if (!state) {
    if (!syncError) return null
    return (
      <div className="hkt-overlay" data-theme="avengers">
        <div className="hkt-modal-backdrop">
          <div className="hkt-modal" role="alert">
            <div className="hkt-modal-head">
              <span className="hkt-modal-title">{hkText(locale, 'syncErrorTitle')}</span>
            </div>
            <p className="hkt-deed-desc">{syncError}</p>
            <button
              type="button"
              className="hkt-btn hkt-btn-go hkt-btn-cta"
              onClick={() => dispatch({ type: 'retry-sync' })}
            >
              {hkText(locale, 'retrySync')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const selfPlayer = state.players.find((player) => player.uid === runtime.me.uid) ?? null
  const active = activePlayerOf(state)
  const isMyTurn = Boolean(state.status === 'playing' && active && active.uid === runtime.me.uid)
  const theme = boardThemeOf(state)

  return (
    <div className="hkt-overlay" data-theme={theme}>
      {state.status !== 'lobby' && (
        <HkTycoonTableHud
          runtime={runtime}
          teammates={teammates}
          state={state}
          activeRoomId={activeRoomId}
          roomSlots={roomSlots}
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
        activeRoomId={activeRoomId}
        roomSlots={roomSlots}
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
