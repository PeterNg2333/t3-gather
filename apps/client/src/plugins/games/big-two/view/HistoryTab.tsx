import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor } from './big-two-view.helper.ts'

const HistoryTab = ({ table }: { table: TableState }) => {
  const games = [...table.history].reverse()
  return (
    <div className="big-two-history" aria-label="History">
      <section className="big-two-panel">
        <h4>Game history</h4>
        {games.length === 0 ? (
          <p className="big-two-hint">No finished games yet.</p>
        ) : (
          <ol className="big-two-results" aria-label="Finished games">
            {games.map((game) => (
              <li key={`${game.no}:${game.endedAt}`}>
                <span>Game #{game.no}</span>
                <span>{game.summary}</span>
                <span className="big-two-hint">
                  Winner: {nameFor(table, game.winnerUid)} ·{' '}
                  {new Date(game.endedAt).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
      {table.log.length > 0 && (
        <section className="big-two-panel">
          <h4>Table log</h4>
          <ol className="big-two-log" aria-label="Table log">
            {table.log.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ol>
        </section>
      )}
    </div>
  )
}

export { HistoryTab }
