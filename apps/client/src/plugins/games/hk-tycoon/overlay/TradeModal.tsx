import { useState } from 'react'
import type { HkTycoonCommand } from '../channel.types.ts'
import { GROUP_COLORS, tileById } from '../model/board.catalog.ts'
import { ownershipOf, playerOwnedTileIds } from '../model/economy.helper.ts'
import type { GameState } from '../model/game.dto.ts'
import { hkText, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'

interface TradeModalProps {
  readonly state: GameState
  readonly myUid: string
  readonly locale: HkTycoonLocale
  readonly onDispatch: (command: HkTycoonCommand) => void
  readonly onClose: () => void
}

const toggleInList = (list: readonly number[], id: number): number[] =>
  list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

const TradeSideColumn = ({
  label,
  cash,
  onCashChange,
  tileIds,
  selectedIds,
  locale,
  onToggle,
}: {
  readonly label: string
  readonly cash: number
  readonly onCashChange: (value: number) => void
  readonly tileIds: readonly number[]
  readonly selectedIds: readonly number[]
  readonly locale: HkTycoonLocale
  readonly onToggle: (id: number) => void
}) => (
  <div style={{ display: 'grid', gap: 6 }}>
    <div className="hkt-section-label">{label}</div>
    <input
      type="number"
      min={0}
      className="hkt-input"
      value={cash}
      onChange={(event) => onCashChange(Math.max(0, Number(event.target.value) || 0))}
      aria-label={label}
    />
    <div className="hkt-deed-list">
      {tileIds.map((id) => {
        const tile = tileById(id)
        const selected = selectedIds.includes(id)
        return (
          <button
            key={id}
            type="button"
            className={`hkt-option-tile ${selected ? 'selected' : ''}`}
            onClick={() => onToggle(id)}
          >
            <span
              className="hkt-swatch"
              style={{ background: tile.group ? GROUP_COLORS[tile.group] : '#0f766e' }}
            />
            <span>{tileName(locale, tile)}</span>
          </button>
        )
      })}
    </div>
  </div>
)

const TradeModal = ({ state, myUid, locale, onDispatch, onClose }: TradeModalProps) => {
  const partners = state.players.filter((player) => !player.bankrupt && player.uid !== myUid)
  const [partnerUid, setPartnerUid] = useState<string>(partners[0]?.uid ?? '')
  const [offerTiles, setOfferTiles] = useState<number[]>([])
  const [requestTiles, setRequestTiles] = useState<number[]>([])
  const [offerCash, setOfferCash] = useState<number>(0)
  const [requestCash, setRequestCash] = useState<number>(0)

  const myTiles = playerOwnedTileIds(state, myUid).filter(
    (id) => (ownershipOf(state, id)?.houses ?? 0) === 0,
  )
  const partnerTiles = partnerUid
    ? playerOwnedTileIds(state, partnerUid).filter(
        (id) => (ownershipOf(state, id)?.houses ?? 0) === 0,
      )
    : []

  const submit = (): void => {
    if (!partnerUid) return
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
          {partners.map((partner) => (
            <button
              key={partner.uid}
              type="button"
              className={`hkt-option-tile ${partnerUid === partner.uid ? 'selected' : ''}`}
              onClick={() => {
                setPartnerUid(partner.uid)
                setRequestTiles([])
              }}
            >
              {partner.name}
            </button>
          ))}
        </div>

        <div className="hkt-trade-cols">
          <TradeSideColumn
            label={hkText(locale, 'offer')}
            cash={offerCash}
            onCashChange={setOfferCash}
            tileIds={myTiles}
            selectedIds={offerTiles}
            locale={locale}
            onToggle={(id) => setOfferTiles((prev) => toggleInList(prev, id))}
          />
          <TradeSideColumn
            label={hkText(locale, 'request')}
            cash={requestCash}
            onCashChange={setRequestCash}
            tileIds={partnerTiles}
            selectedIds={requestTiles}
            locale={locale}
            onToggle={(id) => setRequestTiles((prev) => toggleInList(prev, id))}
          />
        </div>

        <button
          type="button"
          className="hkt-btn hkt-btn-primary"
          disabled={!partnerUid}
          onClick={submit}
        >
          {hkText(locale, 'sendTrade')}
        </button>
      </div>
    </div>
  )
}

export { TradeModal }
