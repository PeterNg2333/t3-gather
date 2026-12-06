import clsx from 'clsx'
import { ArrowLeft, Hash } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Teammate, Uid } from '@/kernel/sdk.ts'
import { formatShortTime } from '@/shared/helpers/index.ts'
import { ChatAvatar } from './ChatAvatar.tsx'
import { ChatComposer } from './ChatComposer.tsx'
import type { ChatMessage, ConversationSummary } from './types.ts'

interface ChatThreadProps {
  me: Uid
  summary: ConversationSummary
  messages: readonly ChatMessage[] | undefined
  team: readonly Teammate[]
  onBack(): void
  onSend(text: string): Promise<void>
  onError(message: string): void
}

interface MessageProps {
  message: ChatMessage
  first: boolean
}

interface TeammateMessageProps extends MessageProps {
  sender: Teammate | undefined
}

interface ThreadHeaderProps {
  summary: ConversationSummary
  onBack(): void
}

const BUBBLE_CLASS = 'max-w-[78%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap'

const MessageTime = ({ at }: { at: number }) => (
  <time dateTime={new Date(at).toISOString()} className="px-1 text-[11px] text-[#8a90b8]">
    {formatShortTime(at)}
  </time>
)

const OwnMessage = ({ message, first }: MessageProps) => (
  <li className={clsx('flex flex-col items-end', first && 'mt-3')}>
    {first && <MessageTime at={message.createdAt} />}
    <p className={clsx(BUBBLE_CLASS, 'rounded-tr-md bg-[#6f73ff] text-white')}>{message.body}</p>
  </li>
)

const TeammateMessage = ({ message, sender, first }: TeammateMessageProps) => {
  const name = sender?.displayName ?? 'Former teammate'
  return (
    <li className={clsx('flex gap-2', first && 'mt-3')}>
      <span className="w-7 shrink-0">
        {first && <ChatAvatar name={name} tint={sender?.avatar.tint} size="sm" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start">
        {first && (
          <span className="flex items-baseline">
            <span className="px-1 text-[11px] font-semibold text-[#d5d8f5]">{name}</span>
            <MessageTime at={message.createdAt} />
          </span>
        )}
        <p className={clsx(BUBBLE_CLASS, 'rounded-tl-md bg-[#2a2f4f] text-[#eef0ff]')}>
          {message.body}
        </p>
      </div>
    </li>
  )
}

const ThreadHeader = ({ summary, onBack }: ThreadHeaderProps) => {
  const peer = summary.peer
  return (
    <header className="flex items-center gap-2 border-b border-[#2d3356] px-3 py-2.5">
      <button
        type="button"
        onClick={onBack}
        aria-label="Back to conversations"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#c9cdf5] hover:bg-[#2b3154]"
      >
        <ArrowLeft size={18} />
      </button>
      {peer ? (
        <ChatAvatar
          name={peer.displayName}
          tint={peer.avatar.tint}
          online={peer.online}
          size="sm"
        />
      ) : (
        <Hash size={18} className="text-[#c9cdf5]" />
      )}
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold text-white">{summary.title}</h3>
        <p className="text-[11px] text-[#8a90b8]">
          {peer ? (peer.online ? 'Online' : 'Offline') : 'Everyone in the office'}
        </p>
      </div>
    </header>
  )
}

const ChatThread = ({ me, summary, messages, team, onBack, onSend, onError }: ChatThreadProps) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const peer = summary.peer

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages, summary.id])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ThreadHeader summary={summary} onBack={onBack} />
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {messages === undefined && (
          <p className="py-6 text-center text-xs text-[#8a90b8]">Loading…</p>
        )}
        {messages?.length === 0 && (
          <p className="py-6 text-center text-xs text-[#8a90b8]">
            {peer ? `This is the start of your chat with ${peer.displayName}.` : 'No messages yet.'}
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {messages?.map((message, index) => {
            const first = messages[index - 1]?.senderId !== message.senderId
            return message.senderId === me ? (
              <OwnMessage key={message.id} message={message} first={first} />
            ) : (
              <TeammateMessage
                key={message.id}
                message={message}
                first={first}
                sender={team.find((mate) => mate.uid === message.senderId)}
              />
            )
          })}
        </ul>
      </div>
      <ChatComposer
        placeholder={peer ? `Message ${peer.displayName}` : `Message #${summary.title}`}
        onSend={onSend}
        onError={onError}
      />
    </div>
  )
}

export { ChatThread }
