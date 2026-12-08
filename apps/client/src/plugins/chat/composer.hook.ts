import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { FxKind, FxPreview, KernelEvents } from '@/shared/types.ts'
import { CHAT_CONFIG } from './constants.ts'
import { parseCommand, type FxCommandKind } from './command.helper.ts'
import type { ChatService } from './types.ts'
import {
  conversationFor,
  mentionQuery,
  recipientsFor,
  removeMention,
  type Recipient,
} from './recipient.helper.ts'

type FxRun = {
  id: string
  kind: FxKind
  phase: KernelEvents['fx:command-status']['phase']
  message?: string
  preview?: FxPreview
  startedAt: number
}

type FxNotice = {
  kind: FxCommandKind
  problem: 'empty' | 'too-long' | 'needs-link'
}

type FxCooldown = { reason: 'cooldown' | 'daily'; until: number }
type FxCooldowns = { effect: FxCooldown | null; skill: FxCooldown | null }

const useComposer = (ctx: KernelContext, chat: ChatService) => {
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get)
  const state = useSyncExternalStore(chat.subscribe, chat.get)
  const sidebar = useSyncExternalStore(ctx.host.subscribe, () => ctx.host.getState().sidebar)
  const recipients = recipientsFor(team)
  const [recipient, setRecipient] = useState<Recipient>(recipients[0])
  const [text, setTextState] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState<{ target: string; text: string } | null>(null)
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [open, setOpen] = useState(false)
  const [fx, setFx] = useState<FxNotice | null>(null)
  const [run, setRun] = useState<FxRun | null>(null)
  const runRef = useRef<FxRun | null>(null)
  const [cooldown, setCooldown] = useState<FxCooldowns>({ effect: null, skill: null })
  const fxActive =
    run?.phase === 'generating' || run?.phase === 'retrying' || run?.phase === 'saving'
  const previewing = run?.phase === 'preview'
  const updateRun = (next: FxRun | null) => {
    runRef.current = next
    setRun(next)
  }
  const setText = (value: string) => {
    setFx(null)
    if (!fxActive && !previewing) updateRun(null)
    setTextState(value)
  }
  const [link, setLink] = useState<KernelEvents['t3:link-status']>({ ready: false, reason: 'off' })
  const linkRef = useRef(link)
  const pending = useRef<string | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const query = open ? mentionQuery(text) : null
  const choices =
    query === null
      ? []
      : recipients.filter(
          (item) =>
            item.label.toLowerCase().includes(query.toLowerCase()) ||
            (item.id === 'general' && 'general'.includes(query.toLowerCase())),
        )
  const conversationId = state.me ? conversationFor(recipient, state.me) : null
  const messages = conversationId ? (state.feeds[conversationId] ?? []) : []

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
    [ctx],
  )
  useEffect(
    () =>
      ctx.events.on('fx:command-status', ({ id, phase, message, preview }) => {
        const current = runRef.current
        if (!current || current.id !== id) return
        updateRun({
          id: current.id,
          kind: current.kind,
          startedAt: current.startedAt,
          phase,
          ...(message ? { message } : {}),
          ...(preview ? { preview } : {}),
        })
        if (phase === 'done') setTextState('')
      }),
    [ctx],
  )
  useEffect(() => {
    const stop = ctx.events.on('fx:cooldowns', ({ effect, skill }) => {
      const now = Date.now()
      setCooldown({
        effect: effect ? { reason: effect.reason, until: now + effect.readyInMs } : null,
        skill: skill ? { reason: 'cooldown', until: now + skill.readyInMs } : null,
      })
    })
    ctx.events.emit('fx:cooldowns-request', {})
    return stop
  }, [ctx])
  useEffect(
    () => () => {
      if (runRef.current && ['generating', 'retrying', 'preview'].includes(runRef.current.phase))
        ctx.events.emit('fx:command-cancel', { id: runRef.current.id })
    },
    [ctx],
  )
  useEffect(() => {
    const stop = ctx.events.on('t3:link-status', (status) => {
      linkRef.current = status
      setLink(status)
    })
    ctx.events.emit('t3:link-status-request', {})
    return stop
  }, [ctx])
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
    if (!text.trim() || busy || fxActive || previewing || !state.me) return
    if (query !== null) {
      setError('Choose a recipient from the @ list first.')
      return
    }
    if (recipient.uid && !team.some((member) => member.uid === recipient.uid)) {
      setError('This teammate is no longer available.')
      return
    }
    const parsed = parseCommand(text)
    if (parsed.status !== 'none') {
      input.current?.focus()
      setError('')
      setAnswer(null)
      if (parsed.status === 'empty') return setFx({ kind: parsed.kind, problem: 'empty' })
      if (parsed.status === 'tooLong') return setFx({ kind: parsed.kind, problem: 'too-long' })
      ctx.events.emit('t3:link-status-request', {})
      if (!linkRef.current.ready) return setFx({ kind: parsed.command.kind, problem: 'needs-link' })
      const id = crypto.randomUUID()
      const kind = parsed.command.kind === 'skill' ? 'skill' : 'effect'
      updateRun({ id, kind, phase: 'generating', startedAt: Date.now() })
      ctx.events.emit('fx:command', { id, kind, prompt: parsed.command.prompt })
      return
    }
    input.current?.focus()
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
  const cancelFx = () => {
    const current = runRef.current
    if (!current) return
    ctx.events.emit('fx:command-cancel', { id: current.id })
    updateRun({
      ...current,
      phase: 'error',
      message: 'Cancelled. A T3 run that already started may finish in T3.',
    })
  }
  const decide = (decision: 'save' | 'reroll' | 'discard') => {
    const current = runRef.current
    if (!current || current.phase !== 'preview') return
    ctx.events.emit('fx:command-decision', { id: current.id, decision })
  }
  const dismissRun = () => {
    updateRun(null)
    input.current?.focus()
  }
  const openLinkPanel = () => {
    if (ctx.host.getState().sidebar !== CHAT_CONFIG.t3LinkSidebarId)
      ctx.host.toggleSidebar(CHAT_CONFIG.t3LinkSidebarId)
    ctx.events.emit('t3:link-status-request', {})
  }
  return {
    fx,
    run,
    cooldown,
    cancelFx,
    retryFx: () => input.current?.form?.requestSubmit(),
    dismissRun,
    decide,
    fxActive,
    previewing,
    link,
    setFx,
    openLinkPanel,
    team,
    sidebar,
    recipient,
    text,
    busy: busy || fxActive,
    error,
    answer,
    index,
    expanded,
    open,
    pending,
    input,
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
