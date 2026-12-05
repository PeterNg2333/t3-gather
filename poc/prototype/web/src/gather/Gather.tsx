import { Component, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { onValue, ref } from 'firebase/database'
import { games } from '../core/games'
import type { GameLocation, GamePlugin, Player, Teammate } from '../core/games'
import { createGameServices } from '../firebase/game-store'
import type { GatherClient } from '../firebase/client'
import { AgentPanel } from '../firebase/AgentPanel'
import type { AgentPanelHandle } from '../firebase/AgentPanel'
import { answerInvite, inviteToGame, trackPresence, watchInvites, watchTeam } from '../firebase/team'
import type { TeamInvite } from '../firebase/team'
import { Chat } from './Chat'

type View = { type: 'team' | 'agent' } | { type: 'chat'; peerId: string } | ({ type: 'game' } & GameLocation)

function initialView(): View {
  const params = new URLSearchParams(window.location.search)
  const page = params.get('view')
  if (page === 'team' || page === 'agent') return { type: page }
  if (page === 'chat' && params.get('peer')) return { type: 'chat', peerId: params.get('peer')! }
  const game = games.find(item => item.id === params.get('game'))
  const roomId = params.get('room') ?? game?.defaultRoomId
  if (game && roomId && /^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    return { type: 'game', gameId: game.id, roomId, playerId: params.get('player') ?? undefined }
  }
  return { type: window.location.hash.includes('owner=') ? 'agent' : 'team' }
}

class GameBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <p role="alert">This game could not open. Return to the team and try again.</p> : this.props.children
  }
}

function GameView({ client, player, plugin, location, team, now, navigate, invite }: {
  client: GatherClient; player: Player; plugin: GamePlugin; location: GameLocation; team: Teammate[]
  now(): number; navigate(view: View): void; invite(uid: string, location: GameLocation): Promise<void>
}) {
  const services = useMemo(() => createGameServices(client.db, player, plugin.id, now), [client, player, plugin.id, now])
  return <GameBoundary key={plugin.id + '/' + location.roomId}><Suspense fallback={<p role="status">Opening {plugin.name}…</p>}>
    <plugin.View services={services} location={location} teammates={team}
      visit={playerId => navigate({ type: 'game', ...location, playerId })}
      chat={peerId => navigate({ type: 'chat', peerId })}
      invite={uid => invite(uid, { gameId: location.gameId, roomId: location.roomId, playerId: location.playerId ?? player.uid })} />
  </Suspense></GameBoundary>
}

export function Gather({ client, user }: { client: GatherClient; user: User }) {
  const player = useMemo<Player>(() => ({ uid: user.uid, name: (user.displayName || user.email?.split('@')[0] || 'Teammate').slice(0, 80) }), [user])
  const [view, setView] = useState<View>(initialView)
  const [team, setTeam] = useState<Teammate[]>([])
  const [invites, setInvites] = useState<TeamInvite[]>([])
  const [inviteGame, setInviteGame] = useState(games[0]?.id ?? '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [connected, setConnected] = useState(false)
  const [teamOpen, setTeamOpen] = useState(false)
  const presence = useRef<ReturnType<typeof trackPresence> | null>(null)
  const agent = useRef<AgentPanelHandle>(null)
  const offset = useRef(0)
  const now = useMemo(() => () => Date.now() + offset.current, [])
  const plugin = view.type === 'game' ? games.find(game => game.id === view.gameId) : undefined
  const sceneLayout = plugin?.layout === 'scene'
  const peer = view.type === 'chat' ? team.find(person => person.uid === view.peerId) : undefined
  const others = team.filter(person => person.uid !== player.uid)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    const fail = (failure: Error) => setError(failure.message)
    const teamOff = watchTeam(client.db, setTeam, fail)
    const invitesOff = watchInvites(client.db, player.uid, setInvites, fail)
    const clockOff = onValue(ref(client.db, '.info/serverTimeOffset'), snapshot => { offset.current = snapshot.val() ?? 0 })
    const connectionOff = onValue(ref(client.db, '.info/connected'), snapshot => setConnected(snapshot.val() === true))
    const session = trackPresence(client.db, player, fail)
    presence.current = session
    return () => {
      teamOff(); invitesOff(); clockOff(); connectionOff()
      presence.current = null
      void session.stop().catch(() => {})
    }
  }, [client, player])
  useEffect(() => {
    presence.current?.activity(plugin ? 'Playing ' + plugin.name : view.type === 'chat' ? 'Chatting' : view.type === 'agent' ? 'Using a shared agent' : 'In Gather')
  }, [view.type, plugin])
  useEffect(() => {
    const pop = () => setView(initialView())
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])

  function navigate(next: View) {
    setView(next); setNotice(''); setError(''); setTeamOpen(false)
    const url = new URL(window.location.href)
    url.searchParams.delete('game'); url.searchParams.delete('room'); url.searchParams.delete('player')
    url.searchParams.delete('view'); url.searchParams.delete('peer')
    if (next.type === 'game') {
      url.searchParams.set('game', next.gameId); url.searchParams.set('room', next.roomId)
      if (next.playerId) url.searchParams.set('player', next.playerId)
    } else {
      url.searchParams.set('view', next.type)
      if (next.type === 'chat') url.searchParams.set('peer', next.peerId)
    }
    window.history.pushState(null, '', url)
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('')
    try { await action() } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not complete the action.') }
    finally { setBusy(false) }
  }
  async function invite(uid: string, target: GameLocation) {
    await inviteToGame(client.db, player.uid, uid, target)
    setNotice('Invitation sent to ' + (team.find(person => person.uid === uid)?.name ?? 'your teammate') + '.')
  }
  function openGame(game: GamePlugin, playerId?: string) {
    navigate({ type: 'game', gameId: game.id, roomId: game.defaultRoomId, ...(playerId && { playerId }) })
  }
  const title = plugin?.name ?? (view.type === 'agent' ? 'Shared agent' : view.type === 'chat' ? 'Messages' : 'The common room')

  return <div className={'gather-shell' + (sceneLayout ? ' gather-shell--scene' : '')}>
    <aside className="gather-sidebar"><div className="gather-wordmark"><span>g</span> t3 gather</div>
      <nav aria-label="Gather navigation"><button aria-label="Team" aria-current={view.type === 'team' ? 'page' : undefined} onClick={() => navigate({ type: 'team' })}>⌂ <span>Team</span></button>
        <button aria-label="Shared agent" aria-current={view.type === 'agent' ? 'page' : undefined} onClick={() => navigate({ type: 'agent' })}>↗ <span>Shared agent</span></button>
        <p>GAMES</p>{games.map(game => <button key={game.id} aria-label={game.name} aria-current={plugin?.id === game.id ? 'page' : undefined} onClick={() => openGame(game)}>
          <span aria-hidden="true">{game.icon}</span><span>{game.name}</span></button>)}
      </nav><div className="gather-self"><span className="gather-avatar">{player.name[0]}</span><div><strong>{player.name}</strong><small>{connected ? 'Connected' : 'Reconnecting…'}</small></div>
        <button className="gather-signout" aria-label="Sign out" onClick={() => void run(async () => {
          await agent.current?.stop()
          await presence.current?.stop()
          await signOut(client.auth)
        })}>↪</button></div>
    </aside>
    <div className="gather-body"><header className="gather-topbar">{sceneLayout && <button className="gather-back" onClick={() => navigate({ type: 'team' })}>← Gather</button>}<span>{title}</span><button className="gather-team-toggle" aria-label="Show team"
      onClick={() => sceneLayout ? setTeamOpen(!teamOpen) : document.getElementById('gather-team')?.scrollIntoView({ behavior: 'smooth' })}><i className={connected ? 'online-dot' : 'offline-dot'} />{team.filter(person => person.online).length} online{invites.length > 0 && ` · ${invites.length} invite${invites.length > 1 ? 's' : ''}`}</button></header>
      <div className="gather-columns"><main className="gather-content">
        {view.type === 'team' && <>
          <div className="gather-welcome"><h1>Games</h1><span>Open a game or invite a teammate to join.</span></div>
          <section className="gather-game-cards" aria-label="Games">{games.map(game => <button key={game.id} aria-label={'Open ' + game.name} className={'gather-game-card game-card-' + game.id} onClick={() => openGame(game)}>
            <span className="game-card-icon" aria-hidden="true">{game.icon}</span><div><h2>{game.name}</h2><p>{game.description}</p><span>Open game ↗</span></div></button>)}</section>
        </>}
        <div hidden={view.type !== 'agent'}><AgentPanel ref={agent} client={client} user={user} /></div>
        {view.type === 'chat' && (peer ? <Chat key={peer.uid} client={client} player={player} peer={peer} /> : <p role="status">Finding your teammate…</p>)}
        {plugin && view.type === 'game' && <GameView client={client} player={player} plugin={plugin} location={view} team={team} now={now} navigate={navigate} invite={invite} />}
        {notice && <p className="gather-notice" role="status">{notice}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </main>
      <aside className={'gather-team' + (teamOpen ? ' is-open' : '')} id="gather-team" aria-label="Team">
        {sceneLayout && <button className="secondary gather-close-team" onClick={() => setTeamOpen(false)}>Close team</button>}
        {invites.length > 0 && <section className="gather-invites"><h2>Invitations <small>{invites.length}</small></h2>{invites.map(item => {
          const game = games.find(entry => entry.id === item.gameId)
          return <article key={item.id}><p><strong>{team.find(person => person.uid === item.from)?.name ?? 'A teammate'}</strong> invited you to {game?.name ?? 'a game'}.</p>
            <div><button disabled={busy || !game} onClick={() => void run(async () => {
              await answerInvite(client.db, player.uid, item.id, 'accepted')
              navigate({ type: 'game', gameId: item.gameId, roomId: item.roomId, ...(item.playerId && { playerId: item.playerId }) })
            })}>Join</button><button className="secondary" disabled={busy} onClick={() => void run(() => answerInvite(client.db, player.uid, item.id, 'dismissed'))}>Dismiss</button></div>
          </article>
        })}</section>}
        <h2>The team <small>{others.filter(person => person.online).length} around</small></h2>
        <label className="gather-invite-choice">Invite to <select value={inviteGame} onChange={event => setInviteGame(event.target.value)}>{games.map(game => <option key={game.id} value={game.id}>{game.name}</option>)}</select></label>
        {!others.length && <p className="gather-empty">Your teammates will appear here after they sign in.</p>}
        <div className="gather-roster">{others.map(person => <article key={person.uid}>
          <div className="gather-person"><span className="gather-avatar">{person.name[0]}</span><div><strong>{person.name}</strong><small><i className={person.online ? 'online-dot' : 'offline-dot'} />{person.activity}</small></div></div>
          <div className="gather-person-actions"><button className="secondary" onClick={() => navigate({ type: 'chat', peerId: person.uid })}>Chat</button>
            {games.filter(game => game.visitLabel).map(game => <button className="secondary" key={game.id} onClick={() => openGame(game, person.uid)}>{game.visitLabel}</button>)}
            <button className="secondary" disabled={busy} onClick={() => void run(async () => {
              const game = games.find(entry => entry.id === inviteGame)
              if (game) await invite(person.uid, { gameId: game.id, roomId: game.defaultRoomId, ...(game.visitLabel && { playerId: player.uid }) })
            })}>Invite</button></div>
        </article>)}</div>
      </aside></div>
    </div>
  </div>
}
