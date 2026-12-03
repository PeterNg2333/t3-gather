import { hostname } from 'node:os'
import { get, ref } from 'firebase/database'
import { ask, share } from '../../web/src/firebase/mailbox.ts'
import { createConversations } from './conversations.mjs'

export async function shareFolderAgent(db, ownerUid, onError = console.error, conversationOptions = {}) {
  const conversations = createConversations(conversationOptions)
  let session
  session = await share(db, ownerUid, hostname(), async (text, requestId) => {
    const input = JSON.parse(text)
    const path = 'gatherInbox/' + ownerUid + '/' + session.invite.session + '/' + requestId
    const record = (await get(ref(db, path))).val()
    if (!record || typeof record.caller !== 'string') throw new Error('The authenticated request has expired.')
    const result = await conversations({
      callerUid: record.caller,
      conversationId: input.conversationId,
      requestId,
      question: input.question,
    })
    return JSON.stringify(result)
  }, onError)
  return session
}

export async function askFolderAgent(db, callerUid, invite, conversationId, question) {
  const reply = await ask(db, callerUid, invite, JSON.stringify({ conversationId, question }))
  return { ...reply, ...JSON.parse(reply.text) }
}
