import { useId } from 'react'
import { ChevronUp, SendHorizontal, X } from 'lucide-react'
import type { ComposerModel } from './composer.hook.ts'
import { ComposerInput } from './ComposerInput.tsx'
import { RecipientPicker } from './RecipientPicker.tsx'

const ComposerForm = ({ composer, formId }: { composer: ComposerModel; formId: string }) => {
  const { busy, recipient, text, query, input, send, cancel, setText, setIndex, setExpanded } =
    composer
  const listId = useId()
  return (
    <form id={formId} onSubmit={send} className="gather-composer-form">
      <button
        type="button"
        aria-label="Choose recipient"
        disabled={busy}
        className="gather-recipient-button"
        onClick={() => {
          setText(text ? `${text} @` : '@')
          setIndex(0)
          setExpanded(true)
          input.current?.focus()
        }}
      >
        <span className="truncate">@{recipient.label}</span>
        <ChevronUp size={18} aria-hidden className="shrink-0" />
      </button>
      <ComposerInput composer={composer} listId={listId} />
      {!(busy && recipient.kind !== 'chat') && (
        <button
          type="submit"
          aria-label="Send message"
          title="Send message"
          disabled={busy || !text.trim() || query !== null}
          className="gather-send-button"
        >
          <SendHorizontal size={18} aria-hidden className="gather-send-icon" />
          <span>{busy ? 'Sending…' : 'Send'}</span>
        </button>
      )}
      {busy && recipient.kind !== 'chat' && (
        <button type="button" aria-label="Cancel request" title="Cancel request" onClick={cancel}>
          <X size={22} aria-hidden />
        </button>
      )}
      {query !== null && <RecipientPicker composer={composer} listId={listId} />}
    </form>
  )
}
export { ComposerForm }
