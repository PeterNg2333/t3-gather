import type { CSSProperties } from 'react'
import { cardName } from '@/plugins/games/big-two/model/cards.catalog.ts'
import { POPUP_MS } from '@/plugins/games/big-two/model/constants.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { isFace } from '@/plugins/games/big-two/model/weak-hand.reducer.ts'
import { nameFor } from './big-two-view.helper.ts'
import { useTimedFlag } from './big-two.hooks.ts'
import { PlayingCard } from './PlayingCard.tsx'
import { faceText, shownWeakHand } from './weak-hand.helper.ts'

const WeakHandBurst = ({ name, cards }: { name: string; cards: readonly number[] }) => {
  const visible = useTimedFlag(true, POPUP_MS.redeal)
  if (!visible) return null
  return (
    <div className="big-two-redeal">
      <span className="big-two-redeal-rays" aria-hidden="true" />
      <div className="big-two-redeal-fan" aria-hidden="true">
        {cards.map((card, index) => (
          <span
            key={card}
            className="big-two-redeal-card"
            data-face={isFace(card)}
            style={{ '--b2-i': index, '--b2-mid': index - (cards.length - 1) / 2 } as CSSProperties}
          >
            <PlayingCard card={card} size="md" decorative />
          </span>
        ))}
      </div>
      <strong className="big-two-redeal-title">
        <span>雙公</span>
        <span>無煙</span>
        <span>Dee</span>
      </strong>
      <span className="big-two-redeal-note">
        {name} {faceText(cards)}，冇煙冇Dee · 重新派牌！
      </span>
      <span className="big-two-sr">攤牌：{cards.map(cardName).join('、')}</span>
    </div>
  )
}

const WeakHandPop = ({ table, uid }: { table: TableState; uid: string }) => {
  const shown = shownWeakHand(table.game)
  return (
    <div className="big-two-redeal-layer" role="status">
      {shown && (
        <WeakHandBurst
          key={table.game?.no}
          name={shown.uid === uid ? '你' : nameFor(table, shown.uid)}
          cards={shown.cards}
        />
      )}
    </div>
  )
}

export { WeakHandPop }
