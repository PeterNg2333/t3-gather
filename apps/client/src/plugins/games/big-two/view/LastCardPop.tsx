import { POPUP_MS } from '@/plugins/games/big-two/model/constants.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { nameFor } from './big-two-view.helper.ts'
import { useTimedFlag } from './big-two.hooks.ts'
import { lastCardCall } from './last-card.helper.ts'
import { PlayingCard } from './PlayingCard.tsx'

const LastCardBurst = ({ name }: { name: string }) => {
  const visible = useTimedFlag(true, POPUP_MS.lastCard)
  if (!visible) return null
  return (
    <div className="big-two-last-card">
      <span className="big-two-last-card-rays" aria-hidden="true" />
      <span className="big-two-last-card-name">{name}</span>
      <span className="big-two-last-card-flip">
        <PlayingCard card={null} size="lg" decorative />
      </span>
      <strong className="big-two-last-card-text">Last Card!</strong>
    </div>
  )
}

const DelayedBurst = ({ name, afterBanner }: { name: string; afterBanner: boolean }) => {
  const waiting = useTimedFlag(afterBanner, POPUP_MS.combo)
  return waiting ? null : <LastCardBurst name={name} />
}

const LastCardPop = ({ table, uid }: { table: TableState; uid: string }) => {
  const call = lastCardCall(table.game)
  return (
    <div className="big-two-last-card-layer" role="status">
      {call && (
        <DelayedBurst
          key={call.key}
          name={call.uid === uid ? '你' : nameFor(table, call.uid)}
          afterBanner={call.afterBanner}
        />
      )}
    </div>
  )
}

export { LastCardPop }
