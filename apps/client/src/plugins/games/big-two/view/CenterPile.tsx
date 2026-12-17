import { comboName } from '@/plugins/games/big-two/model/combo.helper.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor, secondsLeft, statusLine } from './big-two-view.helper.ts'
import { ComboBanner } from './ComboBanner.tsx'
import { PlayingCard } from './PlayingCard.tsx'

const turnStatus = (
  table: TableState,
  actorUid: string | null | undefined,
  seconds: number | null,
) => {
  const phase = table.game?.phase
  if (phase === 'play') {
    const suffix = seconds !== null ? ` · ${seconds}s` : ''
    return `輪到 ${nameFor(table, actorUid)}${suffix}`
  }
  return statusLine(table)
}

const leadText = (table: TableState) => {
  const game = table.game
  if (game?.phase !== 'play') return null
  if (game.leader < 0) return '未有人出牌'
  return `新一輪由 ${nameFor(table, game.players[game.leader]?.uid)} 話事`
}

const CenterPile = ({ table, clock }: { table: TableState; clock: number }) => {
  const game = table.game
  if (!game || game.phase === 'done') return null
  const top = game.topPlay
  const actorUid = game.toAct === null ? null : game.players[game.toAct]?.uid
  const seconds = game.phase === 'play' ? secondsLeft(game.deadline, clock) : null
  return (
    <section className="big-two-pile" aria-label="枱面">
      <p className="big-two-turn" role="status">
        {turnStatus(table, actorUid, seconds)}
      </p>
      {game.firstPlay && game.mustIncludeDiamond3 && game.phase === 'play' && (
        <p className="big-two-hint">行頭要出階磚3（♦3）。</p>
      )}
      {top ? (
        <>
          <div className="big-two-board" aria-label="枱面最大嘅牌">
            {top.cards.map((card) => (
              <PlayingCard key={card} card={card} size="md" />
            ))}
          </div>
          <p className="big-two-combo-label">
            {comboName(top.combo)} · {nameFor(table, top.uid)}
          </p>
          <ComboBanner key={`${top.uid}:${top.cards.join(',')}`} combo={top.combo} />
        </>
      ) : (
        leadText(table) && <p className="big-two-combo-label">{leadText(table)}</p>
      )}
      <p className="big-two-sr">
        連續 Pass：{game.passesInRow}/3
        {game.passedThisRound.length > 0
          ? ` · Pass 咗：${game.passedThisRound.map((uid) => nameFor(table, uid)).join('、')}`
          : ''}
      </p>
    </section>
  )
}

export { CenterPile }
