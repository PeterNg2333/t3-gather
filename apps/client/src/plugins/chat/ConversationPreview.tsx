import { ChevronDown } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ComposerModel } from './composer.hook.ts'
import { MessageTime } from './MessageTime.tsx'

const ConversationContent = ({ composer }: { composer: ComposerModel }) => {
  const { recipient, team, messages, answer, sidebar, busy } = composer
  const showMessages = sidebar !== 'chat' && recipient.kind === 'chat'
  const showHint = recipient.kind !== 'chat' && !answer
  const history = useRef<HTMLDivElement>(null)
  useEffect(() => {
    history.current?.scrollTo({ top: history.current.scrollHeight })
  }, [messages])
  return (
    <>
      {showMessages && (
        <div ref={history} aria-label="Recent messages" className="gather-recent-messages">
          {messages.map((message) => (
            <p key={message.id} className="break-words">
              <MessageTime at={message.createdAt} className="gather-message-time" />
              <strong>
                {team.find((member) => member.uid === message.senderId)?.displayName ?? 'Teammate'}
                :{' '}
              </strong>
              {message.body}
            </p>
          ))}
          {messages.length === 0 && <p className="text-white/60">No messages yet.</p>}
        </div>
      )}
      {answer && (
        <div role="log" className="gather-assistant-answer">
          <p>{answer.text}</p>
        </div>
      )}
      {showHint && (
        <p className="gather-conversation-hint">
          {busy ? 'Waiting for a reply…' : `Ask @${recipient.label} a question here.`}
        </p>
      )}
    </>
  )
}

const ConversationPreview = ({ composer }: { composer: ComposerModel }) => {
  const { recipient, expanded, query, error, setExpanded } = composer
  const showHistory = expanded && query === null
  if (!showHistory && !error) return null
  return (
    <aside aria-label="Conversation preview" className="gather-conversation-preview">
      {showHistory && (
        <header className="gather-conversation-heading">
          <strong>@{recipient.label}</strong>
          <button
            type="button"
            aria-label="Collapse conversation"
            onClick={() => setExpanded(false)}
          >
            <ChevronDown size={20} aria-hidden />
          </button>
        </header>
      )}
      {showHistory && <ConversationContent composer={composer} />}
      {error && (
        <p role="alert" className="mb-3 text-base text-rose-300">
          {error}
        </p>
      )}
    </aside>
  )
}

export { ConversationPreview }
