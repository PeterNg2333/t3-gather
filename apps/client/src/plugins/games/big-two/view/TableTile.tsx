import type { ReactNode } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import { MAX_SEATS } from '@/plugins/games/big-two/model/constants.ts'
import { isActive, seatedCount } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import type { TableSlot } from './big-two.hooks.ts'
import { buyInLabels, initialOf, tableStateLabel, unclaimedFor } from './big-two-view.helper.ts'

interface TableTileProps {
  slot: TableSlot
  number: number
  uid: string
  busy: boolean
  onEnter(): void
  onStartOpen(): void
  onCollect(): void
}

const Tile = ({
  name,
  open,
  details,
  children,
}: {
  name: string
  open: boolean
  details: ReactNode
  children?: ReactNode
}) => (
  <li className="big-two-slot" data-open={open}>
    <span
      className={open ? 'big-two-avatar' : 'big-two-avatar big-two-avatar-empty'}
      aria-hidden="true"
    >
      {open ? initialOf(name) : '+'}
    </span>
    <div className="big-two-slot-info">
      <span className="big-two-slot-name">{name}</span>
      {details}
    </div>
    {children && <div className="big-two-row">{children}</div>}
  </li>
)

const OpenTableDetails = ({ table }: { table: TableState }) => {
  const range = buyInLabels(table)
  return (
    <>
      <span className="big-two-slot-stake">
        每分 {formatCoins(table.pointValue)} 金幣 · 買入 {formatCoins(range.min)}–
        {formatCoins(range.max)} 金幣
      </span>
      <span className="big-two-hint">
        {seatedCount(table)}/{MAX_SEATS} 人 · {tableStateLabel(table)}
      </span>
    </>
  )
}

const TableTile = ({
  slot,
  number,
  uid,
  busy,
  onEnter,
  onStartOpen,
  onCollect,
}: TableTileProps) => {
  const { table, error } = slot
  const emptyName = `${number} 號枱`
  if (error) {
    return (
      <Tile
        name={emptyName}
        open={false}
        details={<span className="big-two-error">{error}</span>}
      />
    )
  }
  const amount = unclaimedFor(table, uid)
  const collect = amount > 0 && (
    <button
      type="button"
      className="big-two-pill big-two-pill-play big-two-pill-mid"
      disabled={busy}
      onClick={onCollect}
    >
      收返 {formatCoins(amount)} 金幣
    </button>
  )
  if (!table || !isActive(table)) {
    const state = tableStateLabel(table)
    return (
      <Tile
        name={table && state === '已散枱' ? table.name : emptyName}
        open={false}
        details={<span className="big-two-hint">{state}</span>}
      >
        {collect}
        <button
          type="button"
          className="big-two-pill big-two-pill-mid"
          disabled={busy}
          onClick={onStartOpen}
        >
          開枱
        </button>
      </Tile>
    )
  }
  const mine = table.seats.find((seat) => seat?.uid === uid)
  return (
    <Tile name={table.name} open details={<OpenTableDetails table={table} />}>
      {collect}
      <button type="button" className="big-two-pill big-two-pill-mid" onClick={onEnter}>
        {mine ? `返回牌枱（${formatCoins(mine.stack)} 金幣）` : '睇枱或者坐低'}
      </button>
    </Tile>
  )
}

export { TableTile }
