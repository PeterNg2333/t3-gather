import { useState } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import {
  DEFAULT_OPTIONS,
  DEFAULT_POINT_VALUE,
  MAX_SEATS,
  MIN_SEATS,
} from '@/plugins/games/big-two/model/constants.ts'
import type { TableSlot } from './big-two.hooks.ts'
import { OpenRoomForm } from './OpenRoomForm.tsx'
import { RulesTab } from './RulesTab.tsx'
import { TableTile } from './TableTile.tsx'

interface LobbyProps {
  uid: string
  defaultName: string
  slots: TableSlot[] | null
  coins: number | null | undefined
  busy: boolean
  error: string
  onOpen(tableId: string, options: { name: string; pointValue: number; buyIn: number }): void
  onEnter(tableId: string): void
  onCollect(tableId: string): void
}

const coinStatusLabel = (coins: number | null | undefined) => {
  if (coins === undefined) return '農場金幣：…'
  if (coins === null) return '未有農場'
  return `農場金幣：${formatCoins(coins)} 🪙`
}

const Lobby = ({
  uid,
  defaultName,
  slots,
  coins,
  busy,
  error,
  onOpen,
  onEnter,
  onCollect,
}: LobbyProps) => {
  const [opening, setOpening] = useState<string | null>(null)
  const [tab, setTab] = useState<'tables' | 'rules'>('tables')
  const renderBody = () => {
    if (tab === 'rules') {
      return <RulesTab pointValue={DEFAULT_POINT_VALUE} options={DEFAULT_OPTIONS} />
    }
    if (opening) {
      return (
        <OpenRoomForm
          defaultName={defaultName}
          coins={coins}
          busy={busy}
          onOpen={(options) => onOpen(opening, options)}
          onCancel={() => setOpening(null)}
        />
      )
    }
    return (
      <ul className="big-two-slots" aria-label="鋤大Dee 牌枱">
        {slots === null && <li className="big-two-slot">載入緊牌枱…</li>}
        {slots?.map((slot, index) => (
          <TableTile
            key={slot.id}
            slot={slot}
            number={index + 1}
            uid={uid}
            busy={busy}
            onEnter={() => onEnter(slot.id)}
            onStartOpen={() => setOpening(slot.id)}
            onCollect={() => onCollect(slot.id)}
          />
        ))}
      </ul>
    )
  }
  return (
    <div className="big-two-lobby">
      <header className="big-two-heading">
        <div className="big-two-plate">
          <h3 className="big-two-title">鋤大Dee</h3>
          <p className="big-two-hint">
            用農場金幣嚟玩，每張枱 {MIN_SEATS} 至 {MAX_SEATS} 人。
          </p>
        </div>
        <p className="big-two-coins" role="status">
          {coinStatusLabel(coins)}
        </p>
      </header>
      <div className="big-two-felt big-two-hall">
        <nav className="big-two-tabs" aria-label="大堂分頁">
          <button
            type="button"
            className="big-two-pill big-two-pill-quiet big-two-pill-mid"
            aria-pressed={tab === 'tables'}
            onClick={() => setTab('tables')}
          >
            牌枱
          </button>
          <button
            type="button"
            className="big-two-pill big-two-pill-quiet big-two-pill-mid"
            aria-pressed={tab === 'rules'}
            onClick={() => setTab('rules')}
          >
            規則
          </button>
        </nav>
        {coins === null && (
          <p className="big-two-panel big-two-callout">請先開一次農場攞起始金幣，再返嚟。</p>
        )}
        {error && (
          <p className="big-two-error" role="alert">
            {error}
          </p>
        )}
        <div className="big-two-hall-body">{renderBody()}</div>
        <p className="big-two-hint">
          坐低嗰陣，金幣會由農場轉去你嘅枱面錢。每家瀏覽器都會鎖牌同洗牌，每局完咗會核對每一手牌。
        </p>
      </div>
    </div>
  )
}

export { Lobby }
