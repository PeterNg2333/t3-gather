import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Readable, Teammate } from '@/kernel/sdk.ts'
import { parseHostPairingCode } from './agent-card.helper.ts'
import type { AgentDirectoryService } from './agent-directory.service.ts'
import { AGENT_DIRECTORY_CONFIG } from './constants.ts'
import type { ParsedHostPairingCode } from './types.ts'

const copyText = async (value: string): Promise<boolean> => {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    return false
  }
}

const usePairingCodePreview = (rawInput: string) => {
  const [state, setState] = useState<{
    raw: string
    parsed: ParsedHostPairingCode | null
    error: string | null
  } | null>(null)
  const trimmed = rawInput.trim()

  useEffect(() => {
    if (!trimmed) return
    let active = true
    void parseHostPairingCode(trimmed).then(
      (parsed) => {
        if (active) setState({ raw: trimmed, parsed, error: null })
      },
      (error: unknown) => {
        if (active) {
          setState({
            raw: trimmed,
            parsed: null,
            error: error instanceof Error ? error.message : 'Invalid pairing code.',
          })
        }
      },
    )
    return () => {
      active = false
    }
  }, [trimmed])

  return {
    preview: trimmed && state?.raw === trimmed ? state.parsed : null,
    previewError: trimmed && state?.raw === trimmed ? state.error : null,
  }
}

const useAgentDirectoryPanel = (
  service: AgentDirectoryService,
  team?: Readable<readonly Teammate[]>,
) => {
  const state = useSyncExternalStore(service.subscribe, service.get)
  const teammates = useSyncExternalStore(
    team ? team.subscribe : () => () => {},
    team ? team.get : () => [] as readonly Teammate[],
  )
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  useEffect(() => service.acquire(), [service])

  useEffect(() => {
    if (!copiedKey) return
    const timer = setTimeout(() => setCopiedKey(null), AGENT_DIRECTORY_CONFIG.copiedResetMs)
    return () => clearTimeout(timer)
  }, [copiedKey])

  const ownerNames = new Map(teammates.map((member) => [member.uid, member.displayName]))

  const handleCopy = (key: string, text: string) => {
    void copyText(text).then((ok) => {
      if (ok) setCopiedKey(key)
    })
  }

  return { state, ownerNames, copiedKey, handleCopy }
}

export { useAgentDirectoryPanel, usePairingCodePreview }
