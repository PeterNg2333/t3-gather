import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type RefObject,
} from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import { useComposerFx } from './composer-fx.hook.ts'
import type { ChatService } from './types.ts'
import {
  conversationFor,
  mentionQuery,
  recipientsFor,
  removeMention,
  type Recipient,
} from './recipient.helper.ts'

type Answer = { target: string; text: string } | null

interface SyncDeps {
  ctx: KernelContext
  chat: ChatService
  sidebar: string | null
  open: boolean
  expanded: boolean
  query: string | null
  recipientKind: Recipient['kind']
  conversationId: string | null
  pending: RefObject<string | null>
  input: RefObject<HTMLTextAreaElement | null>
  setBusy: (busy: boolean) => void
  setError: (error: string) => void
  setAnswer: (answer: Answer) => void
  setExpanded: (expanded: boolean) => void
  setOpen: (open: boolean) => void
  setTextState: (value: string) => void
  setRecipient: (recipient: Recipient) => void
}

const useComposerSync = (deps: SyncDeps) => {
  const { ctx, chat, sidebar, open, expanded, query, recipientKind, conversationId } = deps
  const { pending, input, setBusy, setError, setAnswer, setExpanded, setOpen } = deps
  const { setTextState, setRecipient } = deps
  useEffect(() => {
    chat.setVisible(
      sidebar === 'chat' || (open && expanded && query === null && recipientKind === 'chat'),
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
  }, [chat, sidebar, open, expanded, query, recipientKind, conversationId])
  useEffect(
    () =>
      ctx.events.on('assistant:result', (result) => {
        if (result.id !== pending.current) return
        pending.current = null
        setBusy(false)
        if (result.error) setError(result.error)
        else {
          setAnswer({ target: result.target === 't3' ? 'T3' : 'agent', text: result.text ?? '' })
          setExpanded(true)
          setTextState('')
        }
      }),
    [ctx, pending, setAnswer, setBusy, setError, setExpanded, setTextState],
  )
  useEffect(
    () => () => {
      if (pending.current) ctx.events.emit('assistant:cancel', { id: pending.current })
    },
    [ctx, pending],
  )
  useEffect(
    () =>
      ctx.events.on('chat:open-dm', ({ uid }) => {
        if (pending.current) return
        const person = ctx.team.get().find((member) => member.uid === uid)
        if (!person) return
        setRecipient({ id: uid, uid, kind: 'chat', label: person.displayName })
        setOpen(true)
        setExpanded(true)
        setAnswer(null)
        setError('')
        input.current?.focus()
      }),
    [ctx, input, pending, setAnswer, setError, setExpanded, setOpen, setRecipient],
  )
  useEffect(() => {
    let selected = chat.get().selectedId
    return chat.subscribe((next) => {
      if (pending.current || next.selectedId === selected || !next.selectedId || !next.me) return
      selected = next.selectedId
      const target = recipientsFor(ctx.team.get()).find(
        (item) => conversationFor(item, next.me!) === selected,
      )
      if (!target) return
      setRecipient(target)
      setAnswer(null)
      setError('')
    })
  }, [ctx, chat, pending, setAnswer, setError, setRecipient])
}

const filterChoices = (recipients: readonly Recipient[], query: string | null): Recipient[] =>
  query === null
    ? []
    : recipients.filter(
        (item) =>
          item.label.toLowerCase().includes(query.toLowerCase()) ||
          (item.id === 'general' && 'general'.includes(query.toLowerCase())),
      )

interface SendParams {
  ctx: KernelContext
  chat: ChatService
  text: string
  busy: boolean
  me: boolean
  query: string | null
  recipient: Recipient
  team: readonly { uid: string }[]
  conversationId: string | null
  pending: RefObject<string | null>
  input: RefObject<HTMLTextAreaElement | null>
  fxState: ReturnType<typeof useComposerFx>
  setError: (error: string) => void
  setAnswer: (answer: Answer) => void
  setBusy: (busy: boolean) => void
  setText: (value: string) => void
}

const dispatchComposerSend = async (params: SendParams) => {
  const { ctx, chat, text, busy, me, query, recipient, team, conversationId } = params
  const { pending, input, fxState, setError, setAnswer, setBusy, setText } = params
  if (!text.trim() || busy || fxState.fxActive || fxState.previewing || !me) return
  if (query !== null) return setError('Choose a recipient from the @ list first.')
  if (recipient.uid && !team.some((member) => member.uid === recipient.uid))
    return setError('This teammate is no longer available.')
  input.current?.focus()
  setError('')
  setAnswer(null)
  if (fxState.submitCommand(text)) return
  setBusy(true)
  if (recipient.kind !== 'chat') {
    const id = crypto.randomUUID()
    pending.current = id
    ctx.events.emit('assistant:request', { id, target: recipient.kind, text: text.trim() })
    return
  }
  try {
    await chat.send(conversationId!, text)
    setText('')
  } catch (caught) {
    setError(caught instanceof Error ? caught.message : String(caught))
  } finally {
    setBusy(false)
  }
}

const useComposerState = (initialRecipient: Recipient) => {
  const [recipient, setRecipient] = useState<Recipient>(initialRecipient)
  const [text, setTextState] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<Answer>(null)
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [open, setOpen] = useState(false)
  return {
    recipient,
    setRecipient,
    text,
    setTextState,
    busy,
    setBusy,
    error,
    setError,
    answer,
    setAnswer,
    index,
    setIndex,
    expanded,
    setExpanded,
    open,
    setOpen,
  }
}

const useComposer = (ctx: KernelContext, chat: ChatService) => {
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get)
  const state = useSyncExternalStore(chat.subscribe, chat.get)
  const sidebar = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().sidebar)
  const recipients = recipientsFor(team)
  const ui = useComposerState(recipients[0])
  const pending = useRef<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const fxState = useComposerFx(ctx, input, ui.setTextState)
  const setText = (value: string) => {
    fxState.setFx(null)
    if (!fxState.fxActive && !fxState.previewing) fxState.updateRun(null)
    ui.setTextState(value)
  }
  const query = ui.open ? mentionQuery(ui.text) : null
  const choices = filterChoices(recipients, query)
  const conversationId = state.me ? conversationFor(ui.recipient, state.me) : null
  const messages = conversationId ? (state.feeds[conversationId] ?? []) : []

  useComposerSync({
    ctx,
    chat,
    sidebar,
    open: ui.open,
    expanded: ui.expanded,
    query,
    recipientKind: ui.recipient.kind,
    conversationId,
    pending,
    input,
    setBusy: ui.setBusy,
    setError: ui.setError,
    setAnswer: ui.setAnswer,
    setExpanded: ui.setExpanded,
    setOpen: ui.setOpen,
    setTextState: ui.setTextState,
    setRecipient: ui.setRecipient,
  })
  const choose = (item: Recipient) => {
    ui.setRecipient(item)
    setText(removeMention(ui.text))
    ui.setError('')
    ui.setAnswer(null)
    ui.setIndex(0)
    ui.setExpanded(true)
    const id = state.me ? conversationFor(item, state.me) : null
    if (id) chat.select(id)
    input.current?.focus()
  }
  const send = (event: FormEvent) => {
    event.preventDefault()
    return dispatchComposerSend({
      ctx,
      chat,
      text: ui.text,
      busy: ui.busy,
      me: Boolean(state.me),
      query,
      recipient: ui.recipient,
      team,
      conversationId,
      pending,
      input,
      fxState,
      setError: ui.setError,
      setAnswer: ui.setAnswer,
      setBusy: ui.setBusy,
      setText,
    })
  }
  const cancel = () => {
    ctx.events.emit('assistant:cancel', { id: pending.current! })
    pending.current = null
    ui.setBusy(false)
    ui.setError('Request cancelled. A T3 turn already sent may continue in T3.')
  }
  return {
    ...fxState,
    ...ui,
    team,
    sidebar,
    busy: ui.busy || fxState.fxActive,
    pending,
    input,
    query,
    choices,
    messages,
    choose,
    send,
    cancel,
    setText,
  }
}

type ComposerModel = ReturnType<typeof useComposer>
export { useComposer }
export type { ComposerModel }
