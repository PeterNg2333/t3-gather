import { comboName } from '@/plugins/games/big-two/model/combo.helper.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor, secondsLeft } from './big-two-view.helper.ts'
import { PlayingCard } from './PlayingCard.tsx'

const turnStatus = (
  table: TableState,
  actorUid: string | null | undefined,
  seconds: number | null,
) => {
  const phase = table.game?.phase
  if (phase === 'play') {
    const suffix = seconds !== null ? ` · ${seconds}s` : ''
    return `${nameFor(table, actorUid)} to act${suffix}`
  }
  if (phase === 'scoring') return 'Checking cards…'
  return 'Dealing…'
}

const CenterPile = ({ table, clock }: { table: TableState; clock: number }) => {
  const game = table.game
  if (!game || game.phase === 'done') return null
  const top = game.topPlay
  const actorUid = game.toAct === null ? null : game.players[game.toAct]?.uid
  const seconds = game.phase === 'play' ? secondsLeft(game.deadline, clock) : null
  return (
    <section className="big-two-felt" aria-label="Center pile">
      <p className="big-two-turn" role="status">
        {turnStatus(table, actorUid, seconds)}
      </p>
      {game.firstPlay && game.mustIncludeDiamond3 && game.phase === 'play' && (
        <p className="big-two-hint">First play must include ♦3.</p>
      )}
      {top ? (
        <>
          <div className="big-two-board" aria-label="Top play">
            {top.cards.map((card) => (
              <PlayingCard key={card} card={card} />
            ))}
          </div>
          <p className="big-two-pot">
            {comboName(top.combo)} by {nameFor(table, top.uid)}
          </p>
        </>
      ) : (
        <p className="big-two-pot">
          {game.phase === 'play' && game.leader >= 0
            ? `${nameFor(table, game.players[game.leader]?.uid)} leads a new round`
            : 'No play yet'}
        </p>
      )}
      <p className="big-two-hint">
        Passes in a row: {game.passesInRow}/3
        {game.passedThisRound.length > 0
          ? ` · Passed: ${game.passedThisRound.map((uid) => nameFor(table, uid)).join(', ')}`
          : ''}
      </p>
    </section>
  )
}

export { CenterPile }
