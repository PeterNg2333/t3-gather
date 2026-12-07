import { useId } from 'react'
import { MessageCircle } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { ChatService } from './types.ts'
import { useComposer } from './composer.hook.ts'
import { mentionQuery } from './recipient.helper.ts'
import { ConversationPreview } from './ConversationPreview.tsx'
import { ComposerForm } from './ComposerForm.tsx'
import './composer.css'

const UnifiedComposer = ({ ctx, chat }: { ctx: KernelContext; chat: ChatService }) => {
  const composer = useComposer(ctx, chat)
  const { open, toggle, unread, pending, setText, setIndex, setOpen } = composer
  const formId = useId()
  return (
    <section aria-label="Unified input" className="gather-composer" data-open={open}>
      <button
        ref={toggle}
        type="button"
        title="Chat"
        aria-expanded={open}
        aria-controls={formId}
        className="gather-chat-toggle"
        onClick={() => {
          if (!open && !pending.current) {
            setText((current) =>
              mentionQuery(current) === null ? `${current} @`.trimStart() : current,
            )
            setIndex(0)
          }
          setOpen(!open)
        }}
      >
        <MessageCircle size={24} aria-hidden />
        <span className="sr-only">Chat</span>
        {unread > 0 && (
          <>
            <span aria-hidden className="gather-chat-badge">
              {unread > 99 ? '99+' : unread}
            </span>
            <span className="sr-only">, {unread} new</span>
          </>
        )}
      </button>
      {open && (
        <>
          <ConversationPreview composer={composer} />
          <ComposerForm composer={composer} formId={formId} />
        </>
      )}
    </section>
  )
}

export { UnifiedComposer }
