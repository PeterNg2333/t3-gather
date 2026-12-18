import type { HkTycoonCommand } from '../channel.types.ts'
import { tileById } from '../model/board.catalog.ts'
import { JAIL_BAIL } from '../model/constants.ts'
import { computePortfolio } from '../model/economy.helper.ts'
import type { GameState, PlayerState } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { PlayerAvatar } from './PlayerAvatar.tsx'

interface SelfDockProps {
  readonly runtime: HkTycoonRuntime
  readonly state: GameState
  readonly selfPlayer: PlayerState
  readonly isMyTurn: boolean
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onOpenDeeds: () => void
  readonly onOpenTrade: () => void
}

const formatPortfolioSummary = (
  locale: HkTycoonLocale,
  deeds: number,
  houses: number,
  hotels: number,
): string => {
  const parts = [hkText(locale, 'deedCount', { deeds })]
  if (houses > 0) parts.push(hkText(locale, 'houseCount', { houses }))
  if (hotels > 0) parts.push(hkText(locale, 'hotelCount', { hotels }))
  return parts.join(' · ')
}

const TurnActions = ({
  state,
  selfPlayer,
  isMyTurn,
  locale,
  onDispatch,
}: Pick<SelfDockProps, 'state' | 'selfPlayer' | 'isMyTurn' | 'locale' | 'onDispatch'>) => {
  if (!isMyTurn) return null
  if (state.phase === 'roll' && selfPlayer.jailTurns > 0) {
    return (
      <>
        {selfPlayer.jailFreeCards > 0 && (
          <button
            type="button"
            className="hkt-btn hkt-btn-primary"
            onClick={() => onDispatch({ type: 'use-bail-card' })}
          >
            {hkText(locale, 'usePass')}
          </button>
        )}
        {selfPlayer.cash >= JAIL_BAIL && (
          <button
            type="button"
            className="hkt-btn hkt-btn-primary"
            onClick={() => onDispatch({ type: 'pay-bail' })}
          >
            {hkText(locale, 'bail')}
          </button>
        )}
      </>
    )
  }
  if (state.phase === 'buy-prompt') {
    const currentTile = tileById(selfPlayer.pos)
    const buyPrice = currentTile.price ?? 0
    return (
      <>
        <button
          type="button"
          className="hkt-btn hkt-btn-primary"
          disabled={selfPlayer.cash < buyPrice || buyPrice <= 0}
          onClick={() => onDispatch({ type: 'buy' })}
        >
          {hkText(locale, 'buy')} {tileName(locale, currentTile)} {formatCash(buyPrice)}
        </button>
        <button type="button" className="hkt-btn" onClick={() => onDispatch({ type: 'decline' })}>
          {hkText(locale, 'pass')}
        </button>
      </>
    )
  }
  if (state.phase === 'action' && selfPlayer.cash < 0) {
    return (
      <button
        type="button"
        className="hkt-btn hkt-btn-danger"
        onClick={() => onDispatch({ type: 'bankrupt' })}
      >
        {hkText(locale, 'bankrupt')}
      </button>
    )
  }
  if (state.phase === 'action') {
    return (
      <button
        type="button"
        className="hkt-btn hkt-btn-primary"
        onClick={() => onDispatch({ type: 'end-turn' })}
      >
        {hkText(locale, 'endTurn')}
      </button>
    )
  }
  return null
}

const SelfDock = ({
  runtime,
  state,
  selfPlayer,
  isMyTurn,
  locale,
  onDispatch,
  onOpenDeeds,
  onOpenTrade,
}: SelfDockProps) => {
  const portfolio = computePortfolio(state, selfPlayer)
  return (
    <div className="hkt-bottom-row">
      <div className={`hkt-self-dock ${isMyTurn ? 'active' : ''}`}>
        <PlayerAvatar
          art={runtime.avatarArt(selfPlayer.avatar, 'down')}
          piece={selfPlayer.piece}
          color={selfPlayer.color}
          name={selfPlayer.name}
          size="lg"
        />
        <span className="hkt-self-cash">{formatCash(selfPlayer.cash)}</span>
        <span className="hkt-self-stats">
          {formatPortfolioSummary(locale, portfolio.deeds, portfolio.houses, portfolio.hotels)}
        </span>
        <TurnActions
          state={state}
          selfPlayer={selfPlayer}
          isMyTurn={isMyTurn}
          locale={locale}
          onDispatch={onDispatch}
        />
        <button type="button" className="hkt-btn" onClick={onOpenDeeds}>
          {hkText(locale, 'deeds')}
        </button>
        <button type="button" className="hkt-btn" onClick={onOpenTrade} disabled={!isMyTurn}>
          {hkText(locale, 'trade')}
        </button>
      </div>
    </div>
  )
}

export { SelfDock }
