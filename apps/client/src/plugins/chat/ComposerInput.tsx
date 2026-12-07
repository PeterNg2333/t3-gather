import type { KeyboardEvent } from 'react'
import type { ComposerModel } from './composer.hook.ts'
import { mentionQuery, removeMention } from './recipient.helper.ts'

const ComposerInput = ({ composer, listId }: { composer: ComposerModel; listId: string }) => {
  const {
    input,
    text,
    busy,
    query,
    choices,
    index,
    choose,
    setText,
    setIndex,
    setExpanded,
    setOpen,
    toggle,
  } = composer
  const moveChoice = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.preventDefault()
    setIndex(
      (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % Math.max(1, choices.length),
    )
  }
  const mentionKeys: Record<string, (event: KeyboardEvent<HTMLTextAreaElement>) => void> = {
    ArrowDown: moveChoice,
    ArrowUp: moveChoice,
    Enter: (event) => {
      if (!choices[index]) return
      event.preventDefault()
      choose(choices[index])
    },
    Escape: (event) => {
      event.preventDefault()
      setText(removeMention(text))
    },
  }
  return (
    <textarea
      ref={input}
      aria-label="Message"
      aria-controls={query !== null ? listId : undefined}
      aria-expanded={query !== null}
      placeholder="Message… use @ to choose"
      rows={1}
      maxLength={2000}
      value={text}
      disabled={busy}
      className="gather-message-input"
      onChange={(event) => {
        setText(event.target.value)
        setIndex(0)
        if (mentionQuery(event.target.value) !== null) setExpanded(true)
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return
        if (query !== null) return mentionKeys[event.key]?.(event)
        if (event.key === 'Escape') {
          event.preventDefault()
          setOpen(false)
          toggle.current?.focus()
        } else if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }
      }}
    />
  )
}
export { ComposerInput }
