import { formatCoins } from '@/plugins/games/big-two/model/coins.helper.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor } from './big-two-view.helper.ts'

const Results = ({ table }: { table: TableState }) => {
  const game = table.game
  if (!game || game.phase !== 'done') return null
  if (game.results.length === 0) {
    return (
      <section className="big-two-panel" aria-label="結算">
        <h4>呢局作廢</h4>
        <p>{game.summary}</p>
      </section>
    )
  }
  const ordered = [...game.results].sort((left, right) => right.coins - left.coins)
  return (
    <section className="big-two-panel" aria-label="結算">
      <h4>結算 — {nameFor(table, game.winner)} 贏</h4>
      <p className="big-two-hint">{game.summary}</p>
      <ol className="big-two-results">
        {ordered.map((result) => (
          <li key={result.uid}>
            <span>{nameFor(table, result.uid)}</span>
            <span>
              剩 {result.cardsLeft} 張 · ×{result.multiplier} · {result.points} 分
            </span>
            <strong className={result.coins > 0 ? 'big-two-win' : ''}>
              {result.coins > 0 ? '+' : ''}
              {formatCoins(result.coins)} 金幣
            </strong>
          </li>
        ))}
      </ol>
    </section>
  )
}

export { Results }
