import type { Teammate } from '@/kernel/sdk.ts'
import type { HkTycoonCommand } from '../channel.types.ts'
import {
  groupProgressForTile,
  listBuildableTileIds,
  type ActivityEntry,
} from '../model/activity.helper.ts'
import { AVENGERS_GROUP_COLORS, GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { JAIL_BAIL, MAX_JAIL_TURNS } from '../model/constants.ts'
import { computePortfolio } from '../model/economy.helper.ts'
import { boardThemeOf, type GameState, type PlayerState } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { activePlayerOf } from '../model/turn.reducer.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'
import { TileInspector } from './TileInspector.tsx'

interface ActionDeskPanelProps {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly state: GameState
  readonly selfPlayer: PlayerState | null
  readonly myUid: string
  readonly isMyTurn: boolean
  readonly selectedTileId: number | null
  readonly activityLog: readonly ActivityEntry[]
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onOpenDeeds: () => void
  readonly onOpenTrade: () => void
  readonly onCloseTile: () => void
}

const BuyOfferCard = ({
  state,
  selfPlayer,
  locale,
  onDispatch,
}: {
  readonly state: GameState
  readonly selfPlayer: PlayerState
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
}) => {
  const tile = tileById(selfPlayer.pos)
  const theme = boardThemeOf(state)
  const groupColors = theme === 'avengers' ? AVENGERS_GROUP_COLORS : GROUP_COLORS
  const price = tile.price ?? 0
  const canAfford = selfPlayer.cash >= price && price > 0
  const bandColor = tile.group ? groupColors[tile.group] : '#0284c7'
  const progress = groupProgressForTile(state, selfPlayer.uid, tile.id)
  return (
    <div className="hkt-offer-card">
      <div className="hkt-offer-band" style={{ background: bandColor }}>
        <span>{tileName(locale, tile, theme)}</span>
        <span>{formatCash(price)}</span>
      </div>
      <div className="hkt-offer-body">
        <div className="hkt-kv-row">
          <span className="hkt-muted-sm">
            {hkText(locale, 'cashAfter')}{' '}
            <strong className={canAfford ? 'hkt-cash-inline' : 'hkt-cash-neg'}>
              {formatCash(selfPlayer.cash - price)}
            </strong>
            {progress && ` · ${progress.owned}/${progress.total}`}
          </span>
          {progress?.willCompleteMonopoly && (
            <span className="hkt-mini-pill success">{hkText(locale, 'monopolyReady')}</span>
          )}
        </div>
        {tile.rents && (
          <div className="hkt-offer-rents">
            <span>
              {hkText(locale, 'rent')} {formatCash(tile.rents[0])}
            </span>
            <span>1H {formatCash(tile.rents[1])}</span>
            <span>★ {formatCash(tile.rents[5])}</span>
          </div>
        )}
        {tile.kind === 'railroad' && (
          <div className="hkt-muted-sm">{hkText(locale, 'mtrRentHint')}</div>
        )}
        {tile.kind === 'utility' && (
          <div className="hkt-muted-sm">{hkText(locale, 'utilRentHint')}</div>
        )}
        <div className="hkt-offer-btns">
          <button
            type="button"
            className="hkt-btn hkt-btn-go hkt-btn-lg"
            disabled={!canAfford}
            onClick={() => onDispatch({ type: 'buy' })}
          >
            {hkText(locale, 'buy')} {formatCash(price)}
          </button>
          <button
            type="button"
            className="hkt-btn hkt-btn-lg"
            onClick={() => onDispatch({ type: 'decline' })}
          >
            {hkText(locale, 'pass')}
          </button>
        </div>
      </div>
    </div>
  )
}

const PrimaryActions = ({
  state,
  selfPlayer,
  isMyTurn,
  buildableCount,
  locale,
  onDispatch,
  onOpenDeeds,
}: {
  readonly state: GameState
  readonly selfPlayer: PlayerState
  readonly isMyTurn: boolean
  readonly buildableCount: number
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onOpenDeeds: () => void
}) => {
  if (!isMyTurn || state.status !== 'playing') return null
  if (state.phase === 'roll') {
    const inJail = selfPlayer.jailTurns > 0
    return (
      <div className="hkt-action-stack">
        <button
          type="button"
          className="hkt-btn hkt-btn-go hkt-go-roll-btn"
          onClick={() => onDispatch({ type: 'roll' })}
        >
          <span className="hkt-go-roll-badge">{hkText(locale, 'goRollLabel')}</span>
          <span className="hkt-go-roll-label">
            🎲 {hkText(locale, inJail ? 'rollForDoubles' : 'rollDice')}
          </span>
        </button>
        {inJail && (
          <div className="hkt-offer-btns">
            {selfPlayer.jailFreeCards > 0 && (
              <button
                type="button"
                className="hkt-btn"
                onClick={() => onDispatch({ type: 'use-bail-card' })}
              >
                {hkText(locale, 'usePass')}
              </button>
            )}
            <button
              type="button"
              className="hkt-btn hkt-btn-gold"
              disabled={selfPlayer.cash < JAIL_BAIL}
              onClick={() => onDispatch({ type: 'pay-bail' })}
            >
              {hkText(locale, 'bail')}
            </button>
          </div>
        )}
      </div>
    )
  }
  if (state.phase === 'buy-prompt') {
    return (
      <BuyOfferCard state={state} selfPlayer={selfPlayer} locale={locale} onDispatch={onDispatch} />
    )
  }
  if (selfPlayer.cash < 0) {
    return (
      <div className="hkt-debt-box">
        <strong>
          {hkText(locale, 'debtShortfall', { amount: formatCash(Math.abs(selfPlayer.cash)) })}
        </strong>
        <div className="hkt-offer-btns">
          <button type="button" className="hkt-btn hkt-btn-go" onClick={onOpenDeeds}>
            {hkText(locale, 'deeds')}
          </button>
          <button
            type="button"
            className="hkt-btn hkt-btn-danger"
            onClick={() => onDispatch({ type: 'bankrupt' })}
          >
            {hkText(locale, 'bankrupt')}
          </button>
        </div>
      </div>
    )
  }
  const canRollAgain =
    Boolean(state.lastRoll?.isDoubles) && selfPlayer.doublesStreak > 0 && selfPlayer.jailTurns === 0
  return (
    <div className="hkt-action-stack">
      <button
        type="button"
        className={`hkt-btn hkt-btn-cta ${canRollAgain ? 'hkt-btn-gold' : 'hkt-btn-primary'}`}
        onClick={() => onDispatch({ type: 'end-turn' })}
      >
        {canRollAgain ? `🎲 ${hkText(locale, 'rollAgain')}` : hkText(locale, 'endTurn')}
      </button>
      {buildableCount > 0 && (
        <button type="button" className="hkt-nudge-chip" onClick={onOpenDeeds}>
          ⬆ {hkText(locale, 'buildableHint', { count: buildableCount })}
        </button>
      )}
    </div>
  )
}

const ActivityLogDock = ({
  activityLog,
  locale,
}: {
  readonly activityLog: readonly ActivityEntry[]
  readonly locale: HkTycoonLocale
}) => {
  if (activityLog.length === 0) return null
  const preview = activityLog.slice(0, 2)
  return (
    <div className="hkt-log-dock" tabIndex={0} aria-label={hkText(locale, 'recentActivity')}>
      <div className="hkt-log-head">
        <span className="hkt-log-title">{hkText(locale, 'recentActivity')}</span>
        <span className="hkt-log-meta">
          <span>{activityLog.length}</span>
          <span aria-hidden="true">▲</span>
        </span>
      </div>
      <div className="hkt-log-preview">
        {preview.map((entry) => (
          <div key={entry.id} className="hkt-log-line">
            <span className={`hkt-feed-dot tone-${entry.tone}`} />
            <span className="hkt-log-text">{entry.text}</span>
          </div>
        ))}
      </div>
      <div className="hkt-log-popover" role="region" aria-label={hkText(locale, 'recentActivity')}>
        <div className="hkt-log-popover-head">
          <span className="hkt-log-title">{hkText(locale, 'recentActivity')}</span>
          <span className="hkt-log-meta">{activityLog.length}</span>
        </div>
        <div className="hkt-log-popover-list">
          {activityLog.map((entry) => (
            <div key={entry.id} className="hkt-log-item">
              <span className={`hkt-feed-dot tone-${entry.tone}`} />
              <span>{entry.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const TurnBanner = ({
  runtime,
  teammates,
  active,
  isMyTurn,
  lastRoll,
  locale,
}: {
  readonly runtime: HkTycoonRuntime
  readonly teammates: readonly Teammate[]
  readonly active: PlayerState
  readonly isMyTurn: boolean
  readonly lastRoll: GameState['lastRoll']
  readonly locale: HkTycoonLocale
}) => (
  <div className={`hkt-turn-banner ${isMyTurn ? 'mine' : ''}`}>
    <div className="hkt-turn-head">
      <div className="hkt-turn-who">
        <PlayerAvatar runtime={runtime} teammates={teammates} player={active} size="sm" />
        <span className="hkt-turn-title">
          {isMyTurn
            ? hkText(locale, 'yourTurn')
            : hkText(locale, 'playerTurn', { name: active.name })}
        </span>
      </div>
      {lastRoll && (
        <span className="hkt-dice-pill">
          {lastRoll.d1}+{lastRoll.d2}
          {lastRoll.isDoubles && ' ★'}
        </span>
      )}
    </div>
    {active.jailTurns > 0 && (
      <span className="hkt-mini-pill warn">
        🔒 #{active.jailTurns}/{MAX_JAIL_TURNS}
      </span>
    )}
    {active.cash < 0 && (
      <span className="hkt-mini-pill danger">
        {hkText(locale, 'debtShortfall', { amount: formatCash(Math.abs(active.cash)) })}
      </span>
    )}
  </div>
)

const ActionDeskPanel = ({
  runtime,
  teammates,
  state,
  selfPlayer,
  myUid,
  isMyTurn,
  selectedTileId,
  activityLog,
  locale,
  onDispatch,
  onOpenDeeds,
  onOpenTrade,
  onCloseTile,
}: ActionDeskPanelProps) => {
  const active = activePlayerOf(state)
  const myPortfolio = selfPlayer ? computePortfolio(state, selfPlayer) : null
  const buildableCount =
    selfPlayer && isMyTurn ? listBuildableTileIds(state, selfPlayer.uid).length : 0

  return (
    <aside className="hkt-rail hkt-rail-right">
      {active && (
        <TurnBanner
          runtime={runtime}
          teammates={teammates}
          active={active}
          isMyTurn={isMyTurn}
          lastRoll={state.lastRoll}
          locale={locale}
        />
      )}

      {selfPlayer && (
        <>
          <PrimaryActions
            state={state}
            selfPlayer={selfPlayer}
            isMyTurn={isMyTurn}
            buildableCount={buildableCount}
            locale={locale}
            onDispatch={onDispatch}
            onOpenDeeds={onOpenDeeds}
          />

          <div className="hkt-quick-bar">
            <button
              type="button"
              className="hkt-btn hkt-quick-btn"
              aria-label={hkText(locale, 'deeds')}
              onClick={onOpenDeeds}
            >
              <span>{hkText(locale, 'deeds')}</span>
              <span className="hkt-quick-count" aria-hidden="true">
                {myPortfolio?.deeds ?? 0}
              </span>
              {buildableCount > 0 && <span className="hkt-build-dot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="hkt-btn hkt-quick-btn"
              aria-label={hkText(locale, 'trade')}
              onClick={onOpenTrade}
              disabled={!isMyTurn || state.status !== 'playing'}
            >
              <span>{hkText(locale, 'trade')}</span>
            </button>
          </div>
        </>
      )}

      <div className={`hkt-desk-lower ${selectedTileId === null ? 'log-mode' : ''}`}>
        {selectedTileId !== null ? (
          <TileInspector
            state={state}
            tileId={selectedTileId}
            myUid={myUid}
            isMyTurn={isMyTurn}
            locale={locale}
            onDispatch={onDispatch}
            onClose={onCloseTile}
          />
        ) : (
          <ActivityLogDock activityLog={activityLog} locale={locale} />
        )}
      </div>
    </aside>
  )
}

export { ActionDeskPanel }
