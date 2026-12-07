import type { Teammate } from '@/kernel/sdk.ts'
import { canonicalDmId } from '@/shared/helpers/index.ts'
import { CHAT_CONFIG } from './constants.ts'

type Recipient = { id: string; label: string; kind: 'chat' | 't3' | 'agent'; uid?: string }
const recipientsFor = (team: readonly Teammate[]): Recipient[] => [
  { id: 'general', label: 'general', kind: 'chat' },
  { id: 't3', label: 'T3', kind: 't3' },
  { id: 'agent', label: 'agent', kind: 'agent' },
  ...team
    .filter((member) => !member.isSelf)
    .map((member) => ({
      id: member.uid,
      label: member.displayName,
      kind: 'chat' as const,
      uid: member.uid,
    })),
]
const conversationFor = (recipient: Recipient, me: string): string | null =>
  recipient.kind !== 'chat'
    ? null
    : recipient.uid
      ? canonicalDmId(me, recipient.uid)
      : CHAT_CONFIG.generalId
const mentionQuery = (text: string): string | null => /(?:^|\s)@([^@\n]*)$/.exec(text)?.[1] ?? null
const removeMention = (text: string): string => text.replace(/(?:^|\s)@([^@\n]*)$/, '').trimEnd()

export { recipientsFor, conversationFor, mentionQuery, removeMention }
export type { Recipient }
