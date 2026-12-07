import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { ChatService } from './types.ts'
import './composer.css'
import {
  conversationFor,
  mentionQuery,
  recipientsFor,
  removeMention,
  type Recipient,
} from './recipient.helper.ts'

const UnifiedComposer = ({ ctx, chat }: { ctx: KernelContext; chat: ChatService }) => {
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get)
  const state = useSyncExternalStore(chat.subscribe, chat.get)
  const sidebar = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().sidebar)
  const activeGame = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().activeGame)
  const recipients = recipientsFor(team)
  const [recipient, setRecipient] = useState<Recipient>(recipients[0])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<{ target: string; text: string } | null>(null)
  const [index, setIndex] = useState(0)
  const pending = useRef<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const listId = useId()
  const query = mentionQuery(text)
  const choices =
    query === null
      ? []
      : recipients.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
  const conversationId = state.me ? conversationFor(recipient, state.me) : null
  const messages = conversationId ? (state.feeds[conversationId]?.slice(-3) ?? []) : []

  useEffect(
    () =>
      ctx.events.on('assistant:result', (result) => {
        if (result.id !== pending.current) return
        pending.current = null
        setBusy(false)
        if (result.error) setError(result.error)
        else {
          setAnswer({ target: result.target === 't3' ? 'T3' : 'agent', text: result.text ?? '' })
          setText('')
        }
      }),
    [ctx],
  )
  useEffect(
    () => () => {
      if (pending.current) ctx.events.emit('assistant:cancel', { id: pending.current })
    },
    [ctx],
  )
  useEffect(
    () =>
      ctx.events.on('chat:open-dm', ({ uid }) => {
        if (pending.current) return
        const person = ctx.team.get().find((member) => member.uid === uid)
        if (person) {
          setRecipient({ id: uid, uid, kind: 'chat', label: person.displayName })
          input.current?.focus()
        }
      }),
    [ctx],
  )
  useEffect(() => {
    let selected = chat.get().selectedId
    return chat.subscribe((next) => {
      if (pending.current) return
      if (next.selectedId === selected || !next.selectedId || !next.me) return
      selected = next.selectedId
      const target = recipientsFor(ctx.team.get()).find(
        (item) => conversationFor(item, next.me!) === selected,
      )
      if (target) {
        setRecipient(target)
        setAnswer(null)
        setError('')
      }
    })
  }, [ctx, chat])

  const choose = (item: Recipient) => {
    setRecipient(item)
    setText(removeMention(text))
    setError('')
    setAnswer(null)
    setIndex(0)
    const id = state.me ? conversationFor(item, state.me) : null
    if (id) chat.select(id)
    input.current?.focus()
  }
  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (!text.trim() || busy || !state.me) return
    if (query !== null) {
      setError('Choose a recipient from the @ list first.')
      return
    }
    if (recipient.uid && !team.some((member) => member.uid === recipient.uid)) {
      setError('This teammate is no longer available.')
      return
    }
    setError('')
    setBusy(true)
    setAnswer(null)
    if (recipient.kind !== 'chat') {
      const id = crypto.randomUUID()
      pending.current = id
      ctx.events.emit('assistant:request', { id, target: recipient.kind, text: text.trim() })
      return
    }
    try {
      await chat.send(conversationId!, text)
      setText('')
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section
      aria-label="Unified input"
      className="rounded-2xl border border-white/15 bg-(--surface)/95 p-3 text-(--text) shadow-xl backdrop-blur"
    >
      {!activeGame && sidebar !== 'chat' && messages.length > 0 && (
        <div
          aria-label="Recent messages"
          className="gather-recent-messages mb-2 max-h-24 overflow-y-auto text-xs"
        >
          {messages.map((message) => (
            <p key={message.id} className="break-words">
              <strong>
                {team.find((member) => member.uid === message.senderId)?.displayName ?? 'Teammate'}
                :{' '}
              </strong>
              {message.body}
            </p>
          ))}
        </div>
      )}
      {answer && (
        <div
          role="log"
          className="mb-2 max-h-52 overflow-y-auto text-sm whitespace-pre-wrap break-words"
        >
          <strong>{answer.target}</strong>
          <p>{answer.text}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="mb-2 text-xs text-rose-300">
          {error}
        </p>
      )}
      <form onSubmit={send} className="relative flex items-end gap-2">
        <button
          type="button"
          aria-label="Choose recipient"
          disabled={busy}
          className="rounded-lg bg-white/10 px-2 py-2 text-xs"
          onClick={() => {
            setText(text ? `${text} @` : '@')
            setIndex(0)
            input.current?.focus()
          }}
        >
          @{recipient.label}
        </button>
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
          className="max-h-28 min-h-9 min-w-0 flex-1 resize-none rounded-lg bg-black/20 px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-sky-400"
          onChange={(event) => {
            setText(event.target.value)
            setIndex(0)
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (query !== null) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setIndex(
                  (index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) %
                    Math.max(1, choices.length),
                )
              }
              if (event.key === 'Enter' && choices[index]) {
                event.preventDefault()
                choose(choices[index])
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                setText(removeMention(text))
              }
            } else if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={busy || !text.trim() || query !== null}
          className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-40"
        >
          {busy ? 'Sending…' : 'Send'}
        </button>
        {busy && recipient.kind !== 'chat' && (
          <button
            type="button"
            onClick={() => {
              ctx.events.emit('assistant:cancel', { id: pending.current! })
              pending.current = null
              setBusy(false)
              setError('Request cancelled. A T3 turn already sent may continue in T3.')
            }}
          >
            Cancel
          </button>
        )}
        {query !== null && (
          <div
            id={listId}
            role="listbox"
            aria-label="Recipients"
            className="absolute inset-x-0 bottom-full mb-3 max-h-52 overflow-auto rounded-xl border border-white/20 bg-(--surface) p-1 shadow-xl"
          >
            {choices.map((item, i) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={index === i}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${index === i ? 'bg-sky-400/20' : ''}`}
                onClick={() => choose(item)}
              >
                @{item.label}
                <span className="ml-2 opacity-50">
                  {item.kind === 'chat'
                    ? item.uid
                      ? 'Direct message'
                      : 'Team chat'
                    : 'Ask a question'}
                </span>
              </button>
            ))}
            {!choices.length && <p className="p-2 text-sm opacity-60">No matching recipient</p>}
          </div>
        )}
      </form>
    </section>
  )
}

export { UnifiedComposer }
