import { useEffect, useRef, useState, type RefObject } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { KernelEvents } from '@/shared/types.ts'
import { CHAT_CONFIG } from './constants.ts'
import { advanceRun, parseCommand, type FxCommandKind, type FxRun } from './command.helper.ts'

type FxNotice = { kind: FxCommandKind; problem: 'empty' | 'too-long' | 'needs-link' }
type FxCooldown = { reason: 'cooldown' | 'daily'; until: number }
type FxCooldowns = { effect: FxCooldown | null; skill: FxCooldown | null }

const useFxSubscriptions = (
  ctx: KernelContext,
  runRef: RefObject<FxRun | null>,
  linkRef: RefObject<KernelEvents['t3:link-status']>,
  updateRun: (next: FxRun | null) => void,
  setTextState: (value: string) => void,
  setCooldown: (next: FxCooldowns) => void,
  setLink: (next: KernelEvents['t3:link-status']) => void,
) => {
  useEffect(
    () =>
      ctx.events.on('fx:command-status', (status) => {
        const current = runRef.current
        if (!current || current.id !== status.id) return
        updateRun(advanceRun(current, status, Date.now()))
        if (status.phase === 'done') setTextState('')
      }),
    [ctx, runRef, setTextState, updateRun],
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
  }, [ctx, setCooldown])
  useEffect(
    () => () => {
      if (runRef.current && ['generating', 'retrying', 'preview'].includes(runRef.current.phase))
        ctx.events.emit('fx:command-cancel', { id: runRef.current.id })
    },
    [ctx, runRef],
  )
  useEffect(() => {
    const stop = ctx.events.on('t3:link-status', (status) => {
      linkRef.current = status
      setLink(status)
    })
    ctx.events.emit('t3:link-status-request', {})
    return stop
  }, [ctx, linkRef, setLink])
}

const useComposerFx = (
  ctx: KernelContext,
  input: RefObject<HTMLTextAreaElement | null>,
  setTextState: (value: string) => void,
) => {
  const [fx, setFx] = useState<FxNotice | null>(null)
  const [run, setRun] = useState<FxRun | null>(null)
  const runRef = useRef<FxRun | null>(null)
  const [cooldown, setCooldown] = useState<FxCooldowns>({ effect: null, skill: null })
  const [link, setLink] = useState<KernelEvents['t3:link-status']>({ ready: false, reason: 'off' })
  const linkRef = useRef(link)
  const fxActive =
    run?.phase === 'generating' || run?.phase === 'retrying' || run?.phase === 'saving'
  const previewing = run?.phase === 'preview'
  const updateRun = (next: FxRun | null) => {
    runRef.current = next
    setRun(next)
  }
  useFxSubscriptions(ctx, runRef, linkRef, updateRun, setTextState, setCooldown, setLink)

  const submitCommand = (text: string): boolean => {
    const parsed = parseCommand(text)
    if (parsed.status === 'none') return false
    if (parsed.status === 'empty') setFx({ kind: parsed.kind, problem: 'empty' })
    else if (parsed.status === 'tooLong') setFx({ kind: parsed.kind, problem: 'too-long' })
    else {
      ctx.events.emit('t3:link-status-request', {})
      if (!linkRef.current.ready) {
        setFx({ kind: parsed.command.kind, problem: 'needs-link' })
        return true
      }
      const id = crypto.randomUUID()
      const kind = parsed.command.kind === 'skill' ? 'skill' : 'effect'
      updateRun({ id, kind, phase: 'generating', startedAt: Date.now() })
      ctx.events.emit('fx:command', { id, kind, prompt: parsed.command.prompt })
    }
    return true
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
  const saveEffect = (slot: number) => {
    const current = runRef.current
    if (current?.phase === 'done' && current.saveSlots)
      ctx.events.emit('fx:effect-save', { id: current.id, slot })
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
    link,
    fxActive,
    previewing,
    setFx,
    updateRun,
    submitCommand,
    cancelFx,
    retryFx: () => input.current?.form?.requestSubmit(),
    decide,
    saveEffect,
    dismissRun,
    openLinkPanel,
  }
}

export { useComposerFx }
export type { FxCooldown, FxCooldowns, FxNotice }
