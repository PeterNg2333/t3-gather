import { useState, type CSSProperties } from 'react'
import { cardName } from '@/plugins/games/big-two/model/cards.catalog.ts'
import type { BigTwoOptions, Game } from '@/plugins/games/big-two/model/table.dto.ts'
import { comboPreview, type ComboPreview } from './combo-preview.helper.ts'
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
  hints: number
}

const ActionBar = ({
  canPassNow,
  canClear,
  canHint,
  canPlay,
  onPass,
  onClear,
  onHint,
  onPlay,
}: {
  canPassNow: boolean
  canClear: boolean
  canHint: boolean
  canPlay: boolean
  onPass(): void
  onClear(): void
  onHint(): void
  onPlay(): void
}) => (
  <div className="big-two-actionbar">
    <button type="button" className="big-two-pill" disabled={!canPassNow} onClick={onPass}>
      Pass
    </button>
    <button
      type="button"
      className="big-two-pill big-two-pill-clear"
      disabled={!canClear}
      onClick={onClear}
    >
      重選
    </button>
    <button type="button" className="big-two-pill" disabled={!canHint} onClick={onHint}>
      提示
    </button>
    <button
      type="button"
      className="big-two-pill big-two-pill-play"
      disabled={!canPlay}
      onClick={onPlay}
    >
      出牌
    </button>
  </div>
)

const HandFan = ({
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
  <div
    className="big-two-fan"
    role="group"
    aria-label="手牌"
    style={{ '--b2-count': sorted.length } as CSSProperties}
  >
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
        <PlayingCard card={card} size="lg" selected={selected.has(card)} />
      </button>
    ))}
  </div>
)

const ComboBadge = ({ preview }: { preview: ComboPreview | null }) => (
  <p className="big-two-combo-badge" data-tone={preview?.tone ?? 'none'} aria-live="polite">
    {preview ? preview.label : '揀牌'}
  </p>
)

const HandFooter = ({
  highFirst,
  turn,
  chosen,
  preview,
  onToggleSort,
}: {
  highFirst: boolean
  turn: boolean
  chosen: number[]
  preview: ComboPreview | null
  onToggleSort(): void
}) => (
  <div className="big-two-hand-foot">
    <button type="button" className="big-two-pill big-two-pill-small" onClick={onToggleSort}>
      {highFirst ? '由細到大排' : '由大到細排'}
    </button>
    <ComboBadge preview={preview} />
    <span className="big-two-hint big-two-hand-status">
      {turn ? '輪到你，揀牌出啦。' : '等緊輪到你。'}
      <span className="big-two-sr">
        {chosen.length > 0 && ` 揀咗：${chosen.map(cardName).join('、')}。`}
      </span>
    </span>
  </div>
)

const emptyDraft = (key: string): Draft => ({
  key,
  selected: new Set<number>(),
  note: '',
  hints: 0,
})

const Hand = ({ cards, game, options, uid, busy, locked, onPlay, onPass }: HandProps) => {
  const cardsKey = `${game.no}:${[...cards].sort((a, b) => a - b).join(',')}`
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(cardsKey))
  const [highFirst, setHighFirst] = useState(true)
  const current = draft.key === cardsKey ? draft : emptyDraft(cardsKey)
  const selected = current.selected.size > 0 ? current.selected : NO_CARDS
  const view = handView({ cards, game, options, uid, selected, locked, highFirst })
  const preview = comboPreview({ chosen: view.chosen, options, turn: view.turn, error: view.error })

  const toggle = (card: number) => {
    if (locked || busy) return
    setDraft({ ...current, selected: toggleCard(selected, card), note: '' })
  }
  const clear = () => setDraft({ ...current, selected: new Set<number>(), note: '' })
  const hint = () => {
    if (!view.editable || busy) return
    const result = hintFor(game, options, uid, cards, current.hints)
    setDraft({ ...current, selected: result.selected, note: result.note, hints: current.hints + 1 })
  }
  const submit = () => {
    if (!view.playable || view.error || busy) return
    onPlay(view.chosen)
    setDraft(emptyDraft(cardsKey))
  }
  const message = current.note || (view.playable && view.error ? view.error.message : '')

  return (
    <section className="big-two-hand" aria-label="你手上嘅牌" data-turn={view.turn}>
      <ActionBar
        canPassNow={view.canPassNow && !busy}
        canClear={view.chosen.length > 0 && !busy}
        canHint={view.editable && !busy}
        canPlay={view.playable && !view.error && !busy}
        onPass={onPass}
        onClear={clear}
        onHint={hint}
        onPlay={submit}
      />
      {message && (
        <p className="big-two-error" role="alert">
          {message}
        </p>
      )}
      <HandFan
        sorted={view.sorted}
        selected={selected}
        disabled={locked || busy}
        onToggle={toggle}
      />
      <HandFooter
        highFirst={highFirst}
        turn={view.turn}
        chosen={view.chosen}
        preview={preview}
        onToggleSort={() => setHighFirst((value) => !value)}
      />
    </section>
  )
}

export { Hand }
