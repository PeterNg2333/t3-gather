import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor } from './big-two-view.helper.ts'

const HistoryTab = ({ table }: { table: TableState }) => {
  const games = [...table.history].reverse()
  return (
    <div className="big-two-history" aria-label="戰績">
      <section className="big-two-panel">
        <h4>戰績</h4>
        {games.length === 0 ? (
          <p className="big-two-hint">未有打完嘅牌局。</p>
        ) : (
          <ol className="big-two-results" aria-label="打完嘅牌局">
            {games.map((game) => (
              <li key={`${game.no}:${game.endedAt}`}>
                <span>第 {game.no} 局</span>
                <span>{game.summary}</span>
                <span className="big-two-hint">
                  贏家：{nameFor(table, game.winnerUid)} ·{' '}
                  {new Date(game.endedAt).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
      {table.log.length > 0 && (
        <section className="big-two-panel">
          <h4>牌枱紀錄</h4>
          <ol className="big-two-log" aria-label="牌枱紀錄">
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
