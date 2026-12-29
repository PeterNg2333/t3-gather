import { useState } from 'react'
import type { HkTycoonCommand } from '../channel.types.ts'
import { GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { ownershipOf, playerOwnedTileIds } from '../model/economy.helper.ts'
import { boardThemeOf, type GameState } from '../model/game.dto.ts'
import { formatCash, hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'

interface TradeModalProps {
  readonly state: GameState
  readonly myUid: string
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onClose: () => void
}

const toggleInList = (list: readonly number[], id: number): number[] =>
  list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

const sumTradeValue = (cash: number, tileIds: readonly number[]): number =>
  cash + tileIds.reduce((total, id) => total + (tileById(id).price ?? 0), 0)

const TradeSideColumn = ({
  label,
  cash,
  maxCash,
  onCashChange,
  tileIds,
  selectedIds,
  locale,
  theme,
  onToggle,
}: {
  readonly label: string
  readonly cash: number
  readonly maxCash: number
  readonly onCashChange: (value: number) => void
  readonly tileIds: readonly number[]
  readonly selectedIds: readonly number[]
  readonly locale: HkTycoonLocale
  readonly theme: ReturnType<typeof boardThemeOf>
  readonly onToggle: (id: number) => void
}) => (
  <div className="hkt-trade-col">
    <div className="hkt-kv-row">
      <span className="hkt-section-label">{label}</span>
      <span className="hkt-muted-sm">{formatCash(maxCash)}</span>
    </div>
    <input
      type="number"
      min={0}
      max={Math.max(0, maxCash)}
      className="hkt-input"
      value={cash}
      onChange={(event) => onCashChange(Math.max(0, Number(event.target.value) || 0))}
      aria-label={label}
    />
    <div className="hkt-deed-list">
      {tileIds.length === 0 && <span className="hkt-muted-sm">{hkText(locale, 'noDeeds')}</span>}
      {tileIds.map((id) => {
        const tile = tileById(id)
        const selected = selectedIds.includes(id)
        return (
          <button
            key={id}
            type="button"
            className={`hkt-option-tile hkt-trade-tile ${selected ? 'selected' : ''}`}
            onClick={() => onToggle(id)}
          >
            <span className="hkt-deed-item-name">
              <span
                className="hkt-swatch"
                style={{ background: tile.group ? GROUP_COLORS[tile.group] : '#0f766e' }}
              />
              <span>{tileName(locale, tile, theme)}</span>
            </span>
            <span className="hkt-muted-sm">{formatCash(tile.price ?? 0)}</span>
          </button>
        )
      })}
    </div>
  </div>
)

const TradeModal = ({ state, myUid, locale, onDispatch, onClose }: TradeModalProps) => {
  const me = state.players.find((player) => player.uid === myUid)
  const partners = state.players.filter((player) => !player.bankrupt && player.uid !== myUid)
  const [partnerUid, setPartnerUid] = useState<string>(partners[0]?.uid ?? '')
  const [offerTiles, setOfferTiles] = useState<number[]>([])
  const [requestTiles, setRequestTiles] = useState<number[]>([])
  const [offerCash, setOfferCash] = useState<number>(0)
  const [requestCash, setRequestCash] = useState<number>(0)

  const partner = partners.find((item) => item.uid === partnerUid) ?? null
  const myTiles = playerOwnedTileIds(state, myUid).filter(
    (id) => (ownershipOf(state, id)?.houses ?? 0) === 0,
  )
  const partnerTiles = partnerUid
    ? playerOwnedTileIds(state, partnerUid).filter(
        (id) => (ownershipOf(state, id)?.houses ?? 0) === 0,
      )
    : []

  const offerTotal = sumTradeValue(offerCash, offerTiles)
  const requestTotal = sumTradeValue(requestCash, requestTiles)
  const isEmpty =
    offerTiles.length === 0 && requestTiles.length === 0 && offerCash === 0 && requestCash === 0
  const exceedsCash = offerCash > (me?.cash ?? 0) || requestCash > (partner?.cash ?? 0)
  const canSend = Boolean(partner && !isEmpty && !exceedsCash)

  const submit = (): void => {
    if (!canSend || !partnerUid) return
    onDispatch({
      type: 'propose-trade',
      draft: {
        toUid: partnerUid,
        offerTileIds: offerTiles,
        requestTileIds: requestTiles,
        offerCash,
        requestCash,
      },
    })
    onClose()
  }

  return (
    <div className="hkt-modal-backdrop" onClick={onClose}>
      <div
        className="hkt-modal"
        role="dialog"
        aria-label={hkText(locale, 'trade')}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="hkt-modal-head">
          <span className="hkt-modal-title">{hkText(locale, 'trade')}</span>
          <button type="button" className="hkt-btn" onClick={onClose}>
            {hkText(locale, 'close')}
          </button>
        </div>

        <div className="hkt-toggle-row">
          {partners.map((candidate) => (
            <button
              key={candidate.uid}
              type="button"
              className={`hkt-option-tile ${partnerUid === candidate.uid ? 'selected' : ''}`}
              onClick={() => {
                setPartnerUid(candidate.uid)
                setRequestTiles([])
                setRequestCash(0)
              }}
            >
              <span>{candidate.name}</span>
              <span className="hkt-cash-inline">{formatCash(candidate.cash)}</span>
            </button>
          ))}
        </div>

        <div className="hkt-trade-cols">
          <TradeSideColumn
            label={hkText(locale, 'offer')}
            cash={offerCash}
            maxCash={Math.max(0, me?.cash ?? 0)}
            onCashChange={setOfferCash}
            tileIds={myTiles}
            selectedIds={offerTiles}
            locale={locale}
            theme={boardThemeOf(state)}
            onToggle={(id) => setOfferTiles((prev) => toggleInList(prev, id))}
          />
          <TradeSideColumn
            label={hkText(locale, 'request')}
            cash={requestCash}
            maxCash={Math.max(0, partner?.cash ?? 0)}
            onCashChange={setRequestCash}
            tileIds={partnerTiles}
            selectedIds={requestTiles}
            locale={locale}
            theme={boardThemeOf(state)}
            onToggle={(id) => setRequestTiles((prev) => toggleInList(prev, id))}
          />
        </div>

        <div className="hkt-trade-footer">
          <span className="hkt-muted-sm">
            {isEmpty
              ? hkText(locale, 'emptyTradeHint')
              : hkText(locale, 'tradeValue', {
                  offer: formatCash(offerTotal),
                  request: formatCash(requestTotal),
                })}
          </span>
          <button
            type="button"
            className="hkt-btn hkt-btn-primary"
            disabled={!canSend}
            onClick={submit}
          >
            {hkText(locale, 'sendTrade')}
          </button>
        </div>
      </div>
    </div>
  )
}

export { TradeModal }
