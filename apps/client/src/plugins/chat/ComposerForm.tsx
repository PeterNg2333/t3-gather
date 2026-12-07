import { useId } from 'react'
import { SendHorizontal, X } from 'lucide-react'
import type { ComposerModel } from './composer.hook.ts'
import { ComposerInput } from './ComposerInput.tsx'
import { RecipientPicker } from './RecipientPicker.tsx'

const ComposerForm = ({ composer, formId }: { composer: ComposerModel; formId: string }) => {
  const { busy, recipient, text, query, send, cancel } = composer
  const listId = useId()
  return (
    <form id={formId} onSubmit={send} className="gather-composer-form">
      {recipient.id !== 'general' && (
        <span aria-label="Message recipient" className="gather-recipient-label">
          @{recipient.label}
        </span>
      )}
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
