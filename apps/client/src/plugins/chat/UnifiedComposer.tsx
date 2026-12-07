import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { ChevronDown, ChevronUp, MessageCircle, SendHorizontal, X } from 'lucide-react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { ChatService } from './types.ts'
import { totalUnread } from './chat.helper.ts'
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
  const recipients = recipientsFor(team)
  const [recipient, setRecipient] = useState<Recipient>(recipients[0])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<{ target: string; text: string } | null>(null)
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [open, setOpen] = useState(false)
  const pending = useRef<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const formId = useId()
  const listId = useId()
  const unread = totalUnread(state)
  const query = mentionQuery(text)
  const choices =
    query === null
      ? []
      : recipients.filter((item) => item.label.toLowerCase().includes(query.toLowerCase()))
  const conversationId = state.me ? conversationFor(recipient, state.me) : null
  const messages = conversationId ? (state.feeds[conversationId]?.slice(-3) ?? []) : []

  useEffect(() => {
    chat.setVisible(
      sidebar === 'chat' || (open && expanded && query === null && recipient.kind === 'chat'),
    )
    if (
      open &&
      expanded &&
      query === null &&
      conversationId &&
      chat.get().selectedId !== conversationId
    )
      chat.select(conversationId)
    return () => chat.setVisible(false)
  }, [chat, sidebar, open, expanded, query, recipient.kind, conversationId])

  useEffect(() => {
    if (open) input.current?.focus()
  }, [open])

  useEffect(
    () =>
      ctx.events.on('assistant:result', (result) => {
        if (result.id !== pending.current) return
        pending.current = null
        setBusy(false)
        setOpen(true)
        if (result.error) setError(result.error)
        else {
          setAnswer({ target: result.target === 't3' ? 'T3' : 'agent', text: result.text ?? '' })
          setExpanded(true)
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
          setOpen(true)
          setExpanded(true)
          setAnswer(null)
          setError('')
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
        setOpen(true)
        setExpanded(true)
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
    setExpanded(true)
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
          {((expanded && query === null) || error) && (
            <aside aria-label="Conversation preview" className="gather-conversation-preview">
              {expanded && query === null && (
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
              {expanded && query === null && sidebar !== 'chat' && recipient.kind === 'chat' && (
                <div aria-label="Recent messages" className="gather-recent-messages">
                  {messages.map((message) => (
                    <p key={message.id} className="break-words">
                      <strong>
                        {team.find((member) => member.uid === message.senderId)?.displayName ??
                          'Teammate'}
                        :{' '}
                      </strong>
                      {message.body}
                    </p>
                  ))}
                  {messages.length === 0 && <p className="text-white/60">No messages yet.</p>}
                </div>
              )}
              {expanded && query === null && answer && (
                <div role="log" className="gather-assistant-answer">
                  <p>{answer.text}</p>
                </div>
              )}
              {expanded && query === null && recipient.kind !== 'chat' && !answer && (
                <p className="gather-conversation-hint">
                  {busy ? 'Waiting for a reply…' : `Ask @${recipient.label} a question here.`}
                </p>
              )}
              {error && (
                <p role="alert" className="mb-3 text-base text-rose-300">
                  {error}
                </p>
              )}
            </aside>
          )}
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
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setOpen(false)
                  toggle.current?.focus()
                } else if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  event.currentTarget.form?.requestSubmit()
                }
              }}
            />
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
              <button
                type="button"
                aria-label="Cancel request"
                title="Cancel request"
                onClick={() => {
                  ctx.events.emit('assistant:cancel', { id: pending.current! })
                  pending.current = null
                  setBusy(false)
                  setError('Request cancelled. A T3 turn already sent may continue in T3.')
                }}
              >
                <X size={22} aria-hidden />
              </button>
            )}
            {query !== null && (
              <div
                id={listId}
                role="listbox"
                aria-label="Recipients"
                className="gather-recipient-list gather-conversation-preview"
              >
                {choices.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={index === i}
                    className={`rounded-xl px-3 py-3 text-left text-base ${index === i ? 'bg-sky-400/20' : 'hover:bg-white/10'}`}
                    onClick={() => choose(item)}
                  >
                    @{item.label}
                    <span className="mt-0.5 block text-sm text-white/60">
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
        </>
      )}
    </section>
  )
}

export { UnifiedComposer }
