import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor } from './big-two-view.helper.ts'

const Results = ({ table }: { table: TableState }) => {
  const game = table.game
  if (!game || game.phase !== 'done') return null
  if (game.results.length === 0) {
    return (
      <section className="big-two-panel" aria-label="Results">
        <h4>Game void</h4>
        <p>{game.summary}</p>
      </section>
    )
  }
  const ordered = [...game.results].sort((left, right) => right.coins - left.coins)
  return (
    <section className="big-two-panel" aria-label="Results">
      <h4>Results — {nameFor(table, game.winner)} wins</h4>
      <p className="big-two-hint">{game.summary}</p>
      <ol className="big-two-results">
        {ordered.map((result) => (
          <li key={result.uid}>
            <span>{nameFor(table, result.uid)}</span>
            <span>
              {result.cardsLeft} cards · ×{result.multiplier} · {result.points} pts
            </span>
            <strong className={result.coins > 0 ? 'big-two-win' : ''}>
              {result.coins > 0 ? '+' : ''}
              {result.coins} coins
            </strong>
          </li>
        ))}
      </ol>
    </section>
  )
}

export { Results }
