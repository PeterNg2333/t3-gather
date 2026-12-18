import { useState } from 'react'
import {
  DEFAULT_OPTIONS,
  DEFAULT_POINT_VALUE,
  MAX_SEATS,
  MIN_SEATS,
} from '@/plugins/games/big-two/model/constants.ts'
import { isActive, seatedCount } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableSlot } from './big-two.hooks.ts'
import { buyInLabels, tableStateLabel, unclaimedFor } from './big-two-view.helper.ts'
import { OpenRoomForm } from './OpenRoomForm.tsx'
import { RulesTab } from './RulesTab.tsx'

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

const SlotRow = ({
  slot,
  uid,
  busy,
  onEnter,
  onStartOpen,
  onCollect,
}: {
  slot: TableSlot
  uid: string
  busy: boolean
  onEnter(): void
  onStartOpen(): void
  onCollect(): void
}) => {
  const { table } = slot
  if (slot.error) {
    return (
      <li className="big-two-slot">
        <span>{slot.id}</span>
        <span className="big-two-error">{slot.error}</span>
      </li>
    )
  }
  const mine = table?.seats.find((seat) => seat?.uid === uid)
  const amount = unclaimedFor(table, uid)
  const active = isActive(table)
  if (!active) {
    return (
      <li className="big-two-slot">
        <span className="big-two-slot-name">
          {table && tableStateLabel(table) === '已散枱' ? `${table.name}（已散枱）` : '空枱'}
        </span>
        <span className="big-two-hint">{tableStateLabel(table)}</span>
        <div className="big-two-row">
          {amount > 0 && (
            <button type="button" disabled={busy} onClick={onCollect}>
              收返 {amount} 金幣
            </button>
          )}
          <button type="button" disabled={busy} onClick={onStartOpen}>
            開枱
          </button>
        </div>
      </li>
    )
  }
  const count = seatedCount(table)
  const range = table ? buyInLabels(table) : null
  return (
    <li className="big-two-slot">
      <span className="big-two-slot-name">{table?.name}</span>
      <span>
        {table ? `每分 ${table.pointValue} 金幣` : ''}
        {range ? ` · 買入 ${range.min}–${range.max} 金幣` : ''}
      </span>
      <span>
        {count}/{MAX_SEATS} 人 · {tableStateLabel(table)}
      </span>
      <div className="big-two-row">
        {amount > 0 && (
          <button type="button" disabled={busy} onClick={onCollect}>
            收返 {amount} 金幣
          </button>
        )}
        <button type="button" onClick={onEnter}>
          {mine ? `返回牌枱（${mine.stack} 金幣）` : '睇枱或者坐低'}
        </button>
      </div>
    </li>
  )
}

const coinStatusLabel = (coins: number | null | undefined) => {
  if (coins === undefined) return '農場金幣：…'
  if (coins === null) return '未有農場'
  return `農場金幣：${coins} 🪙`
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
        {slots?.map((slot) => (
          <SlotRow
            key={slot.id}
            slot={slot}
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
        <div>
          <h3>鋤大Dee</h3>
          <p className="big-two-hint">
            用農場金幣嚟玩，每張枱 {MIN_SEATS} 至 {MAX_SEATS} 人。
          </p>
        </div>
        <p className="big-two-coins" role="status">
          {coinStatusLabel(coins)}
        </p>
      </header>
      <nav className="big-two-tabs" aria-label="大堂分頁">
        <button type="button" aria-pressed={tab === 'tables'} onClick={() => setTab('tables')}>
          牌枱
        </button>
        <button type="button" aria-pressed={tab === 'rules'} onClick={() => setTab('rules')}>
          規則
        </button>
      </nav>
      {coins === null && <p className="big-two-notice">請先開一次農場攞起始金幣，再返嚟。</p>}
      {error && (
        <p className="big-two-error" role="alert">
          {error}
        </p>
      )}
      {renderBody()}
      <p className="big-two-hint">
        坐低嗰陣，金幣會由農場轉去你嘅枱面錢。每家瀏覽器都會鎖牌同洗牌，每局完咗會核對每一手牌。
      </p>
    </div>
  )
}

export { Lobby }
