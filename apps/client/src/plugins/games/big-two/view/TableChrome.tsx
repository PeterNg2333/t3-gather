import type { Game, TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { statusLine } from './big-two-view.helper.ts'

const TableHeading = ({
  table,
  game,
  seatIndex,
  onBack,
}: {
  table: TableState
  game: Game | null
  seatIndex: number
  onBack(): void
}) => (
  <header className="big-two-heading">
    <div>
      {seatIndex < 0 && (
        <button type="button" className="big-two-quiet" onClick={onBack}>
          ← Lobby
        </button>
      )}
      <h2 className="big-two-title">{table.name}</h2>
      <p className="big-two-hint">
        Point value {table.pointValue} coins
        {game ? ` · Game #${game.no}` : ''}
      </p>
    </div>
    <p className="big-two-status" aria-live="polite">
      {statusLine(table)}
    </p>
  </header>
)

const TableTabs = ({
  tab,
  onTab,
}: {
  tab: 'game' | 'rules' | 'history'
  onTab(next: 'game' | 'rules' | 'history'): void
}) => (
  <nav className="big-two-tabs" aria-label="Table tabs">
    <button type="button" aria-pressed={tab === 'game'} onClick={() => onTab('game')}>
      Game
    </button>
    <button type="button" aria-pressed={tab === 'rules'} onClick={() => onTab('rules')}>
      Rules
    </button>
    <button type="button" aria-pressed={tab === 'history'} onClick={() => onTab('history')}>
      History
    </button>
  </nav>
)

const EndedNotice = ({ onBack }: { onBack(): void }) => (
  <div className="big-two-notice">
    <p>This room has ended. Collect your coins in the lobby.</p>
    <button type="button" onClick={onBack}>
      Back to lobby
    </button>
  </div>
)

export { EndedNotice, TableHeading, TableTabs }
