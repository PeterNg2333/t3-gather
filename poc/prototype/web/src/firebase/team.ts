import { get, limitToLast, onDisconnect, onValue, orderByKey, push, query, ref, runTransaction, serverTimestamp, set, update } from 'firebase/database'
import type { Database } from 'firebase/database'
import type { GameLocation, Player, Teammate } from '../core/games'

export type TeamInvite = GameLocation & { id: string; from: string; created: number; status: 'pending' | 'accepted' | 'dismissed' }
export type ChatMessage = { id: string; from: string; text: string; created: number }

export function watchTeam(db: Database, receive: (players: Teammate[]) => void, fail: (error: Error) => void) {
  let profiles: Record<string, { name: string }> = {}
  let presence: Record<string, Record<string, { activity: string }>> = {}
  const publish = () => receive(Object.entries(profiles).map(([uid, profile]) => {
    const sessions = Object.values(presence[uid] ?? {})
    return { uid, name: profile.name, online: sessions.length > 0, activity: sessions.at(-1)?.activity ?? 'Offline' }
  }).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name)))
  const profilesOff = onValue(ref(db, 'gatherProfiles'), snapshot => { profiles = snapshot.val() ?? {}; publish() }, fail)
  const presenceOff = onValue(ref(db, 'gatherPresence'), snapshot => { presence = snapshot.val() ?? {}; publish() }, fail)
  return () => { profilesOff(); presenceOff() }
}

export function trackPresence(db: Database, player: Player, fail: (error: Error) => void) {
  const connection = push(ref(db, 'gatherPresence/' + player.uid))
  let activity = 'In Gather'
  let stopped = false
  let connected = false
  let pending = Promise.resolve()
  const publish = () => {
    pending = pending.then(async () => {
      if (stopped || !connected) return
      await onDisconnect(connection).remove()
      if (stopped || !connected) return
      await set(connection, { activity, since: serverTimestamp() })
      await set(ref(db, 'gatherProfiles/' + player.uid), { name: player.name })
    }).catch(fail)
  }
  const off = onValue(ref(db, '.info/connected'), snapshot => {
    connected = snapshot.val() === true
    if (connected) publish()
  }, fail)
  return {
    activity(value: string) { activity = value; publish() },
    async stop() {
      stopped = true; off()
      await pending
      if (!connected) return
      await set(connection, null)
      await onDisconnect(connection).cancel()
    },
  }
}

export async function openChat(db: Database, self: string, peer: string) {
  if (self === peer) throw new Error('Choose a teammate to chat with.')
  const id = [self, peer].sort().join('~')
  const chat = ref(db, 'gatherChats/' + id)
  await get(chat)
  await runTransaction(chat, current => current ? undefined : { members: { [self]: true, [peer]: true } })
  return id
}

export function watchChat(db: Database, id: string, receive: (messages: ChatMessage[]) => void, fail: (error: Error) => void) {
  return onValue(query(ref(db, 'gatherChats/' + id + '/messages'), orderByKey(), limitToLast(60)), snapshot => {
    const messages: ChatMessage[] = []
    snapshot.forEach(child => { messages.push({ ...child.val(), id: child.key! }) })
    receive(messages)
  }, fail)
}

export async function sendChat(db: Database, id: string, from: string, text: string) {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 1200) throw new Error('Enter a message up to 1,200 characters.')
  await push(ref(db, 'gatherChats/' + id + '/messages'), { from, text: trimmed, created: serverTimestamp() })
}

export async function inviteToGame(db: Database, from: string, recipient: string, location: GameLocation) {
  await push(ref(db, 'gatherInvites/' + recipient), { ...location, from, created: serverTimestamp(), status: 'pending' })
}

export function watchInvites(db: Database, uid: string, receive: (invites: TeamInvite[]) => void, fail: (error: Error) => void) {
  return onValue(query(ref(db, 'gatherInvites/' + uid), orderByKey(), limitToLast(30)), snapshot => {
    const invites: TeamInvite[] = []
    snapshot.forEach(child => { if (child.val().status === 'pending') invites.push({ ...child.val(), id: child.key! }) })
    receive(invites.reverse())
  }, fail)
}

export async function answerInvite(db: Database, uid: string, id: string, status: 'accepted' | 'dismissed') {
  await update(ref(db, 'gatherInvites/' + uid + '/' + id), { status })
}
