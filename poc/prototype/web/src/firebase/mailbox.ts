import { get, onChildAdded, onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database'
import type { Database } from 'firebase/database'
import { channel, identity } from './crypto.ts'
import type { Envelope } from './crypto'

export type Invite = { owner: string; session: string; secret: string }
type Request = Envelope & { caller: string; pub: string; created: number; reply?: Envelope }
const paths = (i: Invite) => ({
  host: `gatherHosts/${i.owner}/${i.session}`, inbox: `gatherInbox/${i.owner}/${i.session}`,
})
const binding = (i: Invite, caller: string, id: string, hostKey: string, callerKey: string) =>
  ['gather-v1', i.owner, i.session, caller, id, hostKey, callerKey]

export function parseInvite(fragment: string): Invite {
  const fields = new URLSearchParams(fragment.replace(/^#/, ''))
  const values = ['owner', 'session', 'secret'].map(name => fields.get(name) ?? '')
  if (!values.every(value => /^[a-zA-Z0-9_-]{1,128}$/.test(value))) throw new Error('Open the full invite link from the agent PC.')
  return { owner: values[0], session: values[1], secret: values[2] }
}

export async function ask(db: Database, caller: string, invite: Invite, question: string) {
  if (!question.trim() || question.length > 2000) throw new Error('Enter up to 2,000 characters.')
  const path = paths(invite)
  const host = (await get(ref(db, path.host))).val()
  if (!host) throw new Error('Agent is offline. Ask for a new invite.')
  const pair = await identity()
  const id = crypto.randomUUID()
  const key = await channel(pair.privateKey, host.pub, invite.secret, binding(invite, caller, id, host.pub, pair.pub))
  const box = await key.seal(JSON.stringify({ id, question, ts: Date.now() }), 'request')
  const job = ref(db, path.inbox + '/' + id)
  await set(job, { ...box, caller, pub: pair.pub, created: serverTimestamp() })
  let unsubscribe = () => {}
  try {
    await onDisconnect(job).remove()
    const reply = await new Promise<Envelope>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for the agent PC.')), 120000)
      unsubscribe = onValue(job, snap => {
        if (snap.child('reply').exists()) { clearTimeout(timer); resolve(snap.child('reply').val()) }
        else if (!snap.exists()) { clearTimeout(timer); reject(new Error('The agent session ended.')) }
      }, error => { clearTimeout(timer); reject(error) })
    })
    const answer = JSON.parse(await key.open(reply, 'response'))
    if (answer.error) throw new Error(answer.error)
    if (typeof answer.text !== 'string') throw new Error('Invalid reply.')
    return { host: String(host.host), id, text: answer.text }
  } finally {
    unsubscribe()
    await remove(job)
    await onDisconnect(job).cancel()
  }
}

export async function share(db: Database, owner: string, host: string,
  answer: (question: string, id: string) => Promise<string>, onError: (message: string) => void) {
  const invite = { owner, session: crypto.randomUUID(), secret: crypto.randomUUID() }
  const path = paths(invite)
  const presence = ref(db, path.host)
  const inbox = ref(db, path.inbox)
  const pair = await identity()
  await onDisconnect(presence).remove()
  await onDisconnect(inbox).remove()
  let stopped = false
  let busy = false
  const seen = new Map<string, number>()
  const failures = new Map<string, { count: number; until: number }>()
  const sweep = setInterval(async () => {
    const cutoff = Date.now() - 180000
    for (const [id, created] of seen) {
      if (created >= cutoff) continue
      try { await remove(ref(db, path.inbox + '/' + id)); seen.delete(id) } catch { /* Retry on the next sweep. */ }
    }
    for (const [uid, entry] of failures) if (entry.until < Date.now()) failures.delete(uid)
  }, 60000)
  const unsubscribe = onChildAdded(inbox, snap => {
    const id = snap.key!
    const job: Request = snap.val()
    if (stopped || seen.has(id)) return
    seen.set(id, job.created)
    const previous = failures.get(job.caller)
    if (job.reply || Date.now() - job.created > 120000 || (previous && previous.count >= 5 && previous.until > Date.now())) return
    void (async () => {
      const key = await channel(pair.privateKey, job.pub, invite.secret, binding(invite, job.caller, id, pair.pub, job.pub))
      let input
      try { input = JSON.parse(await key.open(job, 'request')) } catch {
        const count = failures.get(job.caller)
        failures.set(job.caller, { count: (count && count.until > Date.now() ? count.count : 0) + 1, until: Date.now() + 60000 })
        return
      }
      if (input.id !== id || !Number.isFinite(input.ts) || Math.abs(Date.now() - input.ts) > 120000 ||
          typeof input.question !== 'string' || !input.question.trim() || input.question.length > 2000 || stopped) return
      let result
      if (busy) result = { error: 'The agent PC is busy.' }
      else {
        busy = true
        try { result = { text: await answer(input.question, id) } }
        catch (error) { result = { error: error instanceof Error ? error.message : 'Agent failed.' } }
        finally { busy = false }
      }
      if (!stopped) await set(ref(db, path.inbox + '/' + id + '/reply'), await key.seal(JSON.stringify(result), 'response'))
    })().catch(() => onError('Could not verify the request or return its reply.'))
  }, error => onError(error.message))
  try { await set(presence, { host, pub: pair.pub }) } catch (error) { clearInterval(sweep); unsubscribe(); throw error }
  return { invite, async stop() {
    stopped = true
    clearInterval(sweep)
    unsubscribe()
    await Promise.all([remove(presence), remove(inbox)])
  } }
}
