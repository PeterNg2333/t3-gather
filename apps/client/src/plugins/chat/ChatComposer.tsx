import { SendHorizontal } from 'lucide-react'
import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { CHAT_CONFIG } from './constants.ts'

interface ChatComposerProps {
  placeholder: string
  onSend(text: string): Promise<void>
  onError(message: string): void
}

const ChatComposer = ({ placeholder, onSend, onError }: ChatComposerProps) => {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const canSend = !sending && draft.trim().length > 0

  const submit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (!canSend) {
      return
    }
    setSending(true)
    try {
      await onSend(draft)
      setDraft('')
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Message could not be sent')
    } finally {
      setSending(false)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
  }

  return (
    <form onSubmit={submit} className="border-t border-[#2d3356] p-3">
      <div className="flex items-end gap-2 rounded-2xl bg-[#2a2f4f] px-3 py-2 focus-within:ring-2 focus-within:ring-[#6f73ff]">
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          maxLength={CHAT_CONFIG.messageMaxLength}
          disabled={sending}
          rows={1}
          aria-label="Message"
          className="field-sizing-content max-h-32 min-h-6 flex-1 resize-none bg-transparent text-sm text-[#eef0ff] placeholder:text-[#7d83ab] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#6f73ff] text-white transition hover:bg-[#8286ff] disabled:bg-[#3a3f63] disabled:text-[#7d83ab]"
        >
          <SendHorizontal size={16} />
        </button>
      </div>
    </form>
  )
}

export { ChatComposer }
