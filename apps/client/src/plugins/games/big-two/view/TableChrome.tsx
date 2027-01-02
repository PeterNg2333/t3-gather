import { useRef, useState } from 'react'
import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import type { Game, TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { statusLine } from './big-two-view.helper.ts'
import { useDialogFocus } from './big-two.hooks.ts'
import { HistoryTab } from './HistoryTab.tsx'
import { RulesTab } from './RulesTab.tsx'

type MenuTab = 'rules' | 'history'

const TableHeading = ({
  table,
  game,
  seatIndex,
  onBack,
  onMenu,
}: {
  table: TableState
  game: Game | null
  seatIndex: number
  onBack(): void
  onMenu(): void
}) => (
  <header className="big-two-heading">
    <div className="big-two-plate">
      {seatIndex < 0 && (
        <button
          type="button"
          className="big-two-pill big-two-pill-quiet big-two-pill-small"
          onClick={onBack}
        >
          ← 大堂
        </button>
      )}
      <h2 className="big-two-title">{table.name}</h2>
      <p className="big-two-hint">
        每分 {formatCoins(table.pointValue)} 金幣
        {game ? ` · 第 ${game.no} 局` : ''}
      </p>
    </div>
    <p className="big-two-status" aria-live="polite">
      {statusLine(table)}
    </p>
    <button
      type="button"
      className="big-two-gear"
      aria-haspopup="dialog"
      aria-label="牌枱選單"
      onClick={onMenu}
    >
      <span aria-hidden="true">⚙</span>
    </button>
  </header>
)

const TableMenu = ({ table, onClose }: { table: TableState; onClose(): void }) => {
  const [tab, setTab] = useState<MenuTab>('rules')
  const panel = useRef<HTMLDivElement>(null)
  useDialogFocus(panel)
  return (
    <div className="big-two-drawer-backdrop" onClick={onClose}>
      <div
        ref={panel}
        className="big-two-felt big-two-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="牌枱選單"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
        }}
      >
        <div className="big-two-drawer-head">
          <nav className="big-two-tabs" aria-label="選單分頁">
            <button
              type="button"
              className="big-two-pill big-two-pill-quiet big-two-pill-mid"
              aria-pressed={tab === 'rules'}
              onClick={() => setTab('rules')}
            >
              規則
            </button>
            <button
              type="button"
              className="big-two-pill big-two-pill-quiet big-two-pill-mid"
              aria-pressed={tab === 'history'}
              onClick={() => setTab('history')}
            >
              戰績
            </button>
          </nav>
          <button
            type="button"
            className="big-two-pill big-two-pill-quiet big-two-pill-mid"
            onClick={onClose}
          >
            關閉
          </button>
        </div>
        {tab === 'rules' && <RulesTab pointValue={table.pointValue} options={table.options} />}
        {tab === 'history' && <HistoryTab table={table} />}
      </div>
    </div>
  )
}

const EndedNotice = ({ onBack }: { onBack(): void }) => (
  <div className="big-two-felt big-two-notice">
    <p>呢張枱已經散咗，請返大堂收返啲錢。</p>
    <button type="button" className="big-two-pill" onClick={onBack}>
      返大堂
    </button>
  </div>
)

export { EndedNotice, TableHeading, TableMenu }
