import { useMemo, useSyncExternalStore } from 'react'
import type { Readable, Teammate } from '@/kernel/sdk.ts'
import { summarizeConversations } from './chat.helper.ts'
import { ChatThread } from './ChatThread.tsx'
import { ConversationList } from './ConversationList.tsx'
import type { ChatService } from './types.ts'

interface ChatPanelProps {
  chat: ChatService
  team: Readable<readonly Teammate[]>
  onError(message: string): void
}

const useReadable = <TValue,>(readable: Readable<TValue>): TValue =>
  useSyncExternalStore(readable.subscribe, readable.get)

const ChatPanel = ({ chat, team, onError }: ChatPanelProps) => {
  const state = useReadable(chat)
  const teammates = useReadable(team)
  const summaries = useMemo(() => summarizeConversations(state, teammates), [state, teammates])
  const selected = summaries.find((summary) => summary.id === state.selectedId)

  if (state.me === null) {
    return (
      <p className="flex flex-1 items-center justify-center p-6 text-center text-sm text-[#8a90b8]">
        Sign in to chat with your teammates.
      </p>
    )
  }

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#1c2038] text-[#eef0ff]">
      {selected ? (
        <ChatThread
          me={state.me}
          summary={selected}
          messages={state.feeds[selected.id]}
          team={teammates}
          onBack={() => chat.select(null)}
          onSend={(text) => chat.send(selected.id, text)}
          onError={onError}
        />
      ) : (
        <>
          <h2 className="px-4 pt-4 pb-1 text-xs font-semibold tracking-wider text-[#8a90b8] uppercase">
            Chat
          </h2>
          <ConversationList summaries={summaries} onSelect={chat.select} />
        </>
      )}
    </section>
  )
}

export { ChatPanel }
