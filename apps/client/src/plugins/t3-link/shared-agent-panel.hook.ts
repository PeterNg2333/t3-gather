import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { Readable, Teammate } from '@/kernel/sdk.ts'
import type { SharedAgentService } from './shared-agent.service.ts'

const EMPTY_TEAM: readonly Teammate[] = []
const EMPTY_READABLE: Readable<readonly Teammate[]> = {
  get: () => EMPTY_TEAM,
  subscribe: () => () => undefined,
}

const useSharedAgentPanel = (
  service: SharedAgentService,
  team: Readable<readonly Teammate[]> = EMPTY_READABLE,
) => {
  const state = useSyncExternalStore(service.subscribe, service.get)
  const teammates = useSyncExternalStore(team.subscribe, team.get)
  const [question, setQuestion] = useState('')
  const [copied, setCopied] = useState(false)
  const [copiedUid, setCopiedUid] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void service.refreshHelper()
  }, [service])

  useEffect(() => {
    const node = logRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [state.conversation?.messages.length, state.busy])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!question.trim() || state.busy) return
    const next = question
    setQuestion('')
    void service.ask(next)
  }

  const copyText = async (text: string, setFlag: (value: boolean) => void) => {
    if (!text || typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(text)
      setFlag(true)
      setTimeout(() => setFlag(false), 1800)
    } catch {
      setFlag(false)
    }
  }

  const copyInvite = () => copyText(state.inviteLink, setCopied)
  const copyMyUid = () => copyText(state.myUid ?? '', setCopiedUid)

  return {
    state,
    teammates,
    question,
    setQuestion,
    copied,
    copiedUid,
    logRef,
    submit,
    copyInvite,
    copyMyUid,
  }
}

export { useSharedAgentPanel }
