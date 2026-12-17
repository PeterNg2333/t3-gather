import { useState } from 'react'
import { cardName } from '@/plugins/games/big-two/model/cards.catalog.ts'
import type { BigTwoOptions, Game } from '@/plugins/games/big-two/model/table.dto.ts'
import { NO_CARDS, handView, hintFor, toggleCard } from './hand.helper.ts'
import { PlayingCard } from './PlayingCard.tsx'

interface HandProps {
  cards: number[]
  game: Game
  options: BigTwoOptions
  uid: string
  busy: boolean
  locked: boolean
  onPlay(cards: number[]): void
  onPass(): void
}

interface Draft {
  key: string
  selected: ReadonlySet<number>
  note: string
}

const HandToolbar = ({
  highFirst,
  disabled,
  turn,
  chosen,
  onToggleSort,
  onHint,
}: {
  highFirst: boolean
  disabled: boolean
  turn: boolean
  chosen: number[]
  onToggleSort(): void
  onHint(): void
}) => (
  <div className="big-two-row">
    <button type="button" className="big-two-quiet" onClick={onToggleSort}>
      Sort {highFirst ? 'low to high' : 'high to low'}
    </button>
    <button type="button" className="big-two-quiet" disabled={disabled} onClick={onHint}>
      Hint
    </button>
    <span className="big-two-hint">
      {turn ? 'Your turn. Select cards to play.' : 'Waiting for your turn.'}
      {chosen.length > 0 && ` Selected: ${chosen.map(cardName).join(', ')}.`}
    </span>
  </div>
)

const HandCards = ({
  sorted,
  selected,
  disabled,
  onToggle,
}: {
  sorted: number[]
  selected: ReadonlySet<number>
  disabled: boolean
  onToggle(card: number): void
}) => (
  <div className="big-two-hand-cards" role="group" aria-label="Cards in your hand">
    {sorted.map((card) => (
      <button
        key={card}
        type="button"
        className="big-two-card-button"
        aria-label={cardName(card)}
        aria-pressed={selected.has(card)}
        disabled={disabled}
        onClick={() => onToggle(card)}
      >
        <PlayingCard card={card} selected={selected.has(card)} />
      </button>
    ))}
  </div>
)

const HandFeedback = ({ message }: { message: string }) =>
  message ? (
    <p className="big-two-error" role="alert">
      {message}
    </p>
  ) : null

const HandActions = ({
  playable,
  error,
  canPassNow,
  busy,
  onPlay,
  onPass,
}: {
  playable: boolean
  error: Error | null
  canPassNow: boolean
  busy: boolean
  onPlay(): void
  onPass(): void
}) => (
  <div className="big-two-row">
    <button type="button" disabled={!playable || Boolean(error) || busy} onClick={onPlay}>
      Play
    </button>
    <button type="button" disabled={!canPassNow || busy} onClick={onPass}>
      Pass
    </button>
  </div>
)

const Hand = ({ cards, game, options, uid, busy, locked, onPlay, onPass }: HandProps) => {
  const cardsKey = `${game.no}:${[...cards].sort((a, b) => a - b).join(',')}`
  const [draft, setDraft] = useState<Draft>(() => ({
    key: cardsKey,
    selected: new Set<number>(),
    note: '',
  }))
  const [highFirst, setHighFirst] = useState(true)
  const fresh = draft.key === cardsKey
  const selected = fresh ? draft.selected : NO_CARDS
  const note = fresh ? draft.note : ''
  const view = handView({ cards, game, options, uid, selected, locked, highFirst })

  const toggle = (card: number) => {
    if (!view.editable) return
    setDraft({ key: cardsKey, selected: toggleCard(selected, card), note: '' })
  }
  const hint = () => {
    if (!view.editable || busy) return
    const result = hintFor(game, options, uid, cards)
    setDraft({ key: cardsKey, selected: result.selected, note: result.note })
  }
  const submit = () => {
    if (!view.playable || view.error || busy) return
    onPlay(view.chosen)
    setDraft({ key: cardsKey, selected: new Set<number>(), note: '' })
  }
  const message = note || (view.playable && view.error ? view.error.message : '')

  return (
    <section className="big-two-hand" aria-label="Your hand">
      <HandToolbar
        highFirst={highFirst}
        disabled={busy || locked || !view.turn}
        turn={view.turn}
        chosen={view.chosen}
        onToggleSort={() => setHighFirst((value) => !value)}
        onHint={hint}
      />
      <HandCards
        sorted={view.sorted}
        selected={selected}
        disabled={locked || busy || !view.turn}
        onToggle={toggle}
      />
      <HandFeedback message={message} />
      <HandActions
        playable={view.playable}
        error={view.error}
        canPassNow={view.canPassNow}
        busy={busy}
        onPlay={submit}
        onPass={onPass}
      />
    </section>
  )
}

export { Hand }
