import type { PastHand } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import type { MyCards } from '@/plugins/games/texas-holdem/session/card-memo.helper.ts'
import { ActionLines } from './ActionLines.tsx'
import { actionColumns } from './action-lines.helper.ts'
import { PlayingCard } from './PlayingCard.tsx'

interface HandHistoryProps {
  history: readonly PastHand[]
  myHistory: MyCards
  uid: string
}

const CardPair = ({ cards }: { cards: readonly number[] | null }) =>
  cards ? (
    <span className="holdem-pair">
      {cards.map((card, index) => (
        <PlayingCard key={index} card={card} small />
      ))}
    </span>
  ) : (
    <span className="holdem-hint">—</span>
  )

const winnersOf = (record: PastHand) => {
  const winners = record.players.filter((player) => player.won > 0)
  return winners.length > 0 ? winners.map((player) => player.name).join(', ') : 'Cancelled'
}

const HistoryRow = ({ record, mine }: { record: PastHand; mine: number[] | null }) => {
  const names = new Map(record.players.map((player) => [player.uid, player.name]))
  const columns = actionColumns(
    record.actions,
    (uid) => names.get(uid) ?? 'Player',
    record.board.length,
  )
  return (
    <li className="holdem-past">
      <details>
        <summary className="holdem-past-row">
          <span className="holdem-past-no">#{record.no}</span>
          <CardPair cards={mine} />
          <span className="holdem-past-winner">{winnersOf(record)}</span>
          <span className="holdem-past-pot">{record.pot}</span>
        </summary>
        <div className="holdem-past-body">
          <p className="holdem-past-summary">{record.summary}</p>
          <div className="holdem-row" aria-label={`Hand ${record.no} board`}>
            <CardPair cards={record.board.length > 0 ? record.board : null} />
          </div>
          <ul className="holdem-past-players">
            {record.players.map((player) => (
              <li key={player.uid}>
                <span className="holdem-act-name">{player.name}</span>
                <CardPair cards={player.hole} />
                <span className={player.won > 0 ? 'holdem-win' : 'holdem-hint'}>
                  {player.won > 0 ? `+${player.won} · ` : ''}
                  {player.label}
                </span>
              </li>
            ))}
          </ul>
          <ActionLines label={`Hand ${record.no} action lines`} columns={columns} />
        </div>
      </details>
    </li>
  )
}

const HandHistory = ({ history, myHistory, uid }: HandHistoryProps) => (
  <section className="holdem-history" aria-labelledby="holdem-history-title">
    <h4 id="holdem-history-title">Hand history</h4>
    {history.length === 0 ? (
      <p className="holdem-hint">No hands yet. History clears when the table closes.</p>
    ) : (
      <>
        <p className="holdem-past-row holdem-past-head" aria-hidden="true">
          <span>Hand</span>
          <span>My cards</span>
          <span>Winner</span>
          <span>Pot</span>
        </p>
        <ol className="holdem-history-list" aria-label="Hand history">
          {[...history].reverse().map((record) => {
            const me = record.players.find((player) => player.uid === uid)
            const mine = me ? (me.hole ?? myHistory[record.no] ?? null) : null
            return <HistoryRow key={record.no} record={record} mine={mine} />
          })}
        </ol>
      </>
    )}
  </section>
)

export { HandHistory }
