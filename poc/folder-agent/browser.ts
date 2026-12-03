import type { User } from 'firebase/auth'
import type { Database } from 'firebase/database'
import { ask, share } from '../../web/src/firebase/mailbox'
import type { Invite } from '../../web/src/firebase/mailbox'

export type FolderReply = { text: string; threadId: string; providerId: string; scopeEnforcement: string; link?: string }
export async function shareBrowserFolderAgent(db: Database, user: User, onError: (message: string) => void,
  onAnswer: (message: string) => void) {
  const response = await fetch('/api/folder-agent/status', { cache: 'no-store' })
  const status = await response.json()
  if (!response.ok) throw new Error(status.error ?? 'The local agent is unavailable.')
  let session: Awaited<ReturnType<typeof share>>
  session = await share(db, user.uid, status.host, async (text, requestId) => {
    const input = JSON.parse(text)
    if (typeof input.conversationId !== 'string' || typeof input.question !== 'string') throw new Error('Invalid conversation request.')
    const result = await fetch('/api/folder-agent/answer', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() },
      body: JSON.stringify({ ownerUid: user.uid, sessionId: session.invite.session, requestId,
        conversationId: input.conversationId, question: input.question }),
    })
    const reply = await result.json()
    if (!result.ok) throw new Error(reply.error ?? 'The local agent could not answer.')
    onAnswer('Answered on ' + status.host + '.')
    return JSON.stringify(reply)
  }, onError)
  return session
}

export async function askBrowserFolderAgent(db: Database, callerUid: string, invite: Invite, conversationId: string, question: string) {
  const reply = await ask(db, callerUid, invite, JSON.stringify({ conversationId, question }))
  const data: FolderReply = JSON.parse(reply.text)
  if (typeof data.text !== 'string' || !data.text.trim() || typeof data.threadId !== 'string' ||
      data.providerId !== 'gather-codex-isolated' || data.scopeEnforcement !== 'os-read-only') throw new Error('The reply did not come from the configured isolated agent.')
  return { ...reply, ...data }
}
