import type { FxKind, FxPreview, KernelEvents } from '@/shared/types.ts'
import { CHAT_CONFIG } from './constants.ts'

type FxCommandKind = 'ai' | 'skill'

interface FxCommand {
  kind: FxCommandKind
  prompt: string
}

type CommandParse =
  | { status: 'none' }
  | { status: 'empty'; kind: FxCommandKind }
  | { status: 'tooLong'; kind: FxCommandKind }
  | { status: 'ok'; command: FxCommand }

type FxStatus = KernelEvents['fx:command-status']

type FxRun = {
  id: string
  kind: FxKind
  phase: FxStatus['phase']
  message?: string
  preview?: FxPreview
  saveSlots?: readonly (string | null)[]
  startedAt: number
}

const COMMAND_PATTERN = /^\s*\/(ai|skill)(?:\s+([\s\S]*))?$/i

const COMMAND_HINTS: readonly { name: FxCommandKind; usage: string }[] = [
  { name: 'ai', usage: '/ai <describe an effect everyone in the lobby will see>' },
  { name: 'skill', usage: '/skill <describe a PvP skill for yourself>' },
]

const parseCommand = (text: string): CommandParse => {
  const match = COMMAND_PATTERN.exec(text)
  if (!match) return { status: 'none' }
  const kind = match[1]!.toLowerCase() as FxCommandKind
  const prompt = (match[2] ?? '').trim()
  if (!prompt) return { status: 'empty', kind }
  if (prompt.length > CHAT_CONFIG.commandPromptMax) return { status: 'tooLong', kind }
  return { status: 'ok', command: { kind, prompt } }
}

const commandHints = (text: string): readonly { name: FxCommandKind; usage: string }[] => {
  const match = /^\s*\/([a-z]*)$/i.exec(text)
  if (!match) return []
  const typed = match[1]!.toLowerCase()
  return COMMAND_HINTS.filter((hint) => hint.name.startsWith(typed))
}

const advanceRun = (
  run: FxRun,
  { phase, message, preview, saveSlots }: FxStatus,
  now: number,
): FxRun => ({
  id: run.id,
  kind: run.kind,
  startedAt: phase === 'generating' && run.phase === 'preview' ? now : run.startedAt,
  phase,
  ...(message ? { message } : {}),
  ...(preview ? { preview } : {}),
  ...(saveSlots ? { saveSlots } : {}),
})

export { advanceRun, commandHints, parseCommand }
export type { CommandParse, FxCommand, FxCommandKind, FxRun }
