import clsx from 'clsx'
import { Hash } from 'lucide-react'
import { formatShortTime } from '@/shared/helpers/index.ts'
import { ChatAvatar } from './ChatAvatar.tsx'
import type { ConversationSummary } from './types.ts'

interface ConversationListProps {
  summaries: readonly ConversationSummary[]
  onSelect(conversationId: string): void
}

interface ConversationRowProps {
  summary: ConversationSummary
  onSelect(conversationId: string): void
}

const ConversationRow = ({ summary, onSelect }: ConversationRowProps) => {
  const { id, title, peer, preview, lastMessageAt, unread } = summary
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(id)}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-[#2b3154] focus-visible:bg-[#2b3154] focus-visible:outline-none"
      >
        {peer ? (
          <ChatAvatar name={peer.displayName} tint={peer.avatar.tint} online={peer.online} />
        ) : (
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3a4170] text-[#c9cdf5]">
            <Hash size={18} />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span
              className={clsx(
                'truncate text-sm',
                unread > 0 ? 'font-bold text-white' : 'font-medium text-[#e4e6f7]',
              )}
            >
              {title}
            </span>
            {lastMessageAt !== null && (
              <span className="shrink-0 text-[11px] text-[#8a90b8]">
                {formatShortTime(lastMessageAt)}
              </span>
            )}
          </span>
          <span className="flex items-center justify-between gap-2">
            <span
              className={clsx('truncate text-xs', unread > 0 ? 'text-[#d5d8f5]' : 'text-[#8a90b8]')}
            >
              {preview || (peer ? 'Start a conversation' : 'Say hello to the team')}
            </span>
            {unread > 0 && (
              <span className="min-w-5 shrink-0 rounded-full bg-[#ff5b6e] px-1.5 text-center text-[11px] leading-5 font-bold text-white">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

const ConversationList = ({ summaries, onSelect }: ConversationListProps) => (
  <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2">
    {summaries.map((summary) => (
      <ConversationRow key={summary.id} summary={summary} onSelect={onSelect} />
    ))}
  </ul>
)

export { ConversationList }
