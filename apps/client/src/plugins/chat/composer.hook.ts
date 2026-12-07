import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { ChatService } from './types.ts'
import { totalUnread } from './chat.helper.ts'
import {
  conversationFor,
  mentionQuery,
  recipientsFor,
  removeMention,
  type Recipient,
} from './recipient.helper.ts'

const useComposer = (ctx: KernelContext, chat: ChatService) => {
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

  const cancel = () => {
    ctx.events.emit('assistant:cancel', { id: pending.current! })
    pending.current = null
    setBusy(false)
    setError('Request cancelled. A T3 turn already sent may continue in T3.')
  }
  return {
    team,
    sidebar,
    recipient,
    text,
    busy,
    error,
    answer,
    index,
    expanded,
    open,
    pending,
    input,
    toggle,
    unread,
    query,
    choices,
    messages,
    choose,
    send,
    cancel,
    setText,
    setIndex,
    setExpanded,
    setOpen,
  }
}

type ComposerModel = ReturnType<typeof useComposer>
export { useComposer }
export type { ComposerModel }
