import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { SharedAgentService } from './shared-agent.service.ts'

const useSharedAgentPanel = (service: SharedAgentService) => {
  const state = useSyncExternalStore(service.subscribe, service.get)
  const [question, setQuestion] = useState('')
  const [copied, setCopied] = useState(false)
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

  const copyInvite = async () => {
    if (!state.inviteLink || typeof navigator === 'undefined' || !navigator.clipboard) return
    try {
      await navigator.clipboard.writeText(state.inviteLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return { state, question, setQuestion, copied, logRef, submit, copyInvite }
}

export { useSharedAgentPanel }
