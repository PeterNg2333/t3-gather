import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import {
  validateWorldCss,
  worldManifestSchema,
} from '@t3-gather/shared'
import type {
  AmmoType,
  Direction,
  LobbyEvent,
  LobbyPresence,
  PeerStatus,
  WorldFacility,
  WorldManifest,
} from '@t3-gather/shared'
import { STATUS_COLORS, STATUS_LABELS, subscribeImageLoad } from '@core/canvas-utils.ts'
import type { GatherEngine, WorldExtension } from '@core/engine.ts'
import {
  requestOsNotificationPermission,
  sendOsNotification,
  triggerShake,
} from '@core/feedback.ts'
import { openPopoutWindow } from '@core/host-bridge.ts'
import { MarkdownText } from '@core/markdown.tsx'
import { hdTownRenderer } from '@worlds/hd-town/renderer.ts'
import { seerRenderer } from '@worlds/seer-starship/renderer.ts'
import { WorldStage } from './WorldStage.tsx'
import type { PeerEntity, ShotBroadcastInput } from './WorldStage.tsx'

type ChatMessage = {
  id: string
  channel: string
  sender: string
  text: string
  broadcast: boolean
  isSelf: boolean
}

type ModalState =
  | null
  | { type: 'comms'; channel: string }
  | { type: 'games'; gameId: string }
  | { type: 'vault' }
  | { type: 'portal' }
  | { type: 'peer'; peer: PeerEntity }
  | { type: 'profile' }
  | { type: 'settings' }

const buildWorldCss = (manifest: WorldManifest): string => {
  const t = manifest.theme
  const safeCustom = validateWorldCss(manifest.css) ? manifest.css : ''
  return `
.gather-shell {
  --tg-bg: ${t.background};
  --tg-stage-bg: ${t.stageBg};
  --tg-surface: ${t.surface};
  --tg-surface-alt: ${t.surfaceAlt};
  --tg-fg: ${t.foreground};
  --tg-muted: ${t.muted};
  --tg-border: ${t.border};
  --tg-primary: ${t.primary};
  --tg-accent: ${t.accent};
  --tg-danger: ${t.danger};
  --tg-dock-bg: ${t.dockBg};
  --tg-dock-border: ${t.dockBorder};
  --tg-input-bg: ${t.inputBg};
  --tg-input-text: ${t.inputText};
  --tg-radius: ${t.radius};
  --tg-font: ${t.fontFamily};
}
${safeCustom}
`.trim()
}

const MiniAvatarPreview = ({
  world,
  avatarId,
  size = 36,
}: {
  world: WorldExtension
  avatarId: string
  size?: number
}) => {
  const ref = useRef<HTMLCanvasElement>(null)
  const [imgTick, setImgTick] = useState(0)

  useEffect(() => subscribeImageLoad(() => setImgTick((t) => t + 1)), [])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    c.width = size * dpr
    c.height = size * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size, size)

    const avatar = world.manifest.avatars.find((a) => a.id === avatarId) ?? world.manifest.avatars[0]
    ctx.save()
    const usesHdSprite = Boolean(avatar.spriteUrl) || world.manifest.renderMode === 'hd2d'
    const scale = usesHdSprite ? size / 84 : world.manifest.renderMode === 'pixel' ? size / 66 : size / 96
    ctx.translate(size / 2, size * (usesHdSprite ? 0.9 : 0.86))
    ctx.scale(scale, scale)
    world.renderer.drawActor(
      ctx,
      {
        id: 'preview',
        name: '',
        avatar,
        x: 0,
        y: 0,
        facing: 'down',
        walkPhase: 0,
        moving: false,
        status: 'online',
        isSelf: false,
        isHovered: false,
        charred: false,
        knockZ: 0,
        knockTilt: 0,
      },
      0,
    )
    ctx.restore()
  }, [world, avatarId, size, imgTick])

  return <canvas ref={ref} style={{ width: `${size}px`, height: `${size}px` }} />
}

const GatherShell = ({ engine }: { engine: GatherEngine }) => {
  const registeredWorlds = engine.worlds.list()
  const [customWorlds, setCustomWorlds] = useState<Record<string, WorldManifest>>({})
  const [activeWorldId, setActiveWorldId] = useState(registeredWorlds[0]?.id ?? 'seer-starship')

  const activeWorld = useMemo<WorldExtension>(() => {
    const customManifest = customWorlds[activeWorldId]
    if (customManifest) {
      const baseWorld = engine.worlds.get(customManifest.id)
      const renderer = baseWorld?.renderer ?? (customManifest.renderMode === 'hd2d' ? hdTownRenderer : seerRenderer)
      return { id: customManifest.id, manifest: customManifest, renderer }
    }
    const found = engine.worlds.get(activeWorldId) ?? registeredWorlds[0]
    if (found) return found
    throw new Error('No world extensions registered.')
  }, [activeWorldId, customWorlds, engine.worlds, registeredWorlds])

  const allWorlds = useMemo<WorldExtension[]>(() => {
    const list: WorldExtension[] = registeredWorlds.map((w) =>
      customWorlds[w.id]
        ? { id: w.id, manifest: customWorlds[w.id], renderer: w.renderer }
        : w,
    )
    for (const [id, manifest] of Object.entries(customWorlds)) {
      if (!engine.worlds.get(id)) {
        list.push({
          id,
          manifest,
          renderer: manifest.renderMode === 'hd2d' ? hdTownRenderer : seerRenderer,
        })
      }
    }
    return list
  }, [registeredWorlds, customWorlds, engine.worlds])

  const [roomId, setRoomId] = useState(activeWorld.manifest.rooms[0].id)
  const activeRoom = useMemo(
    () => activeWorld.manifest.rooms.find((r) => r.id === roomId) ?? activeWorld.manifest.rooms[0],
    [activeWorld.manifest.rooms, roomId],
  )

  const [selfName, setSelfName] = useState('Alex')
  const [selfStatus, setSelfStatus] = useState<PeerStatus>('coding')
  const [selfNote, setSelfNote] = useState('Building worlds')
  const [selfAvatarByWorld, setSelfAvatarByWorld] = useState<Record<string, string>>({})
  const selfAvatarId = selfAvatarByWorld[activeWorld.id] ?? activeWorld.manifest.avatars[0].id
  const selfPosRef = useRef<{ x: number; y: number; facing: Direction }>({
    x: activeRoom.spawn.x,
    y: activeRoom.spawn.y,
    facing: 'down',
  })

  const [shootMode, setShootMode] = useState(false)
  const [ammoByWorld, setAmmoByWorld] = useState<Record<string, string>>({})
  const activeAmmoId = ammoByWorld[activeWorld.id] ?? activeWorld.manifest.ammoTypes[0].id
  const activeAmmo = useMemo<AmmoType>(
    () => activeWorld.manifest.ammoTypes.find((a) => a.id === activeAmmoId) ?? activeWorld.manifest.ammoTypes[0],
    [activeWorld.manifest.ammoTypes, activeAmmoId],
  )

  const [broadcastAll, setBroadcastAll] = useState(false)
  const [dockInput, setDockInput] = useState('')
  const [modalInput, setModalInput] = useState('')
  const [agentInput, setAgentInput] = useState('')
  const [modal, setModal] = useState<ModalState>(null)
  const [gameRoomId, setGameRoomId] = useState('lobby')
  const [gameRoomDraft, setGameRoomDraft] = useState('lobby')

  const [isNarrow, setIsNarrow] = useState(false)
  const [narrowOverview, setNarrowOverview] = useState(false)
  const [shakeEnabled, setShakeEnabled] = useState(true)
  const [notifyEnabled, setNotifyEnabled] = useState(true)
  const [killSwitch, setKillSwitch] = useState(false)

  const [toast, setToast] = useState('')
  const [broadcastBanner, setBroadcastBanner] = useState('')
  const [hudNotice, setHudNotice] = useState<{ title: string; body: string } | null>(null)
  const [stageTrigger, setStageTrigger] = useState<
    | null
    | { seq: number; kind: 'shoot-peer'; peerId: string }
    | { seq: number; kind: 'broadcast'; senderName: string; text: string }
  >(null)
  const seqRef = useRef(1)

  const [livePeers, setLivePeers] = useState<LobbyPresence[]>([])
  const [remoteEvent, setRemoteEvent] = useState<LobbyEvent | null>(null)
  const seenRemoteIds = useRef(new Set<string>())

  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'm1', channel: 'room', sender: 'Mia', text: 'Welcome! Try switching worlds or shooting `Fire` / `Water`.', broadcast: false, isSelf: false },
    { id: 'm2', channel: 'room', sender: 'Sora', text: 'Click the **Arcade** building for `Gomoku` & `Lunch Spinner`!', broadcast: false, isSelf: false },
  ])
  const [agentMessages, setAgentMessages] = useState<{ id: string; sender: string; text: string; isSelf: boolean }[]>([
    { id: 'a1', sender: 't3-share', text: 'Connected via E2EE `readonly-search` gateway. Ask about the codebase or files.', isSelf: false },
  ])

  const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(activeWorld.manifest, null, 2))
  const [jsonError, setJsonError] = useState('')

  const shellRef = useRef<HTMLDivElement>(null)
  const dockInputRef = useRef<HTMLInputElement>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    window.clearTimeout((showToast as unknown as { t?: number }).t)
    ;(showToast as unknown as { t?: number }).t = window.setTimeout(() => setToast(''), 2200)
  }

  const pushNotice = (title: string, body: string) => {
    if (!notifyEnabled) return
    setHudNotice({ title, body })
    window.clearTimeout((pushNotice as unknown as { t?: number }).t)
    ;(pushNotice as unknown as { t?: number }).t = window.setTimeout(() => setHudNotice(null), 3200)
    sendOsNotification(title, body, notifyEnabled)
  }

  const showBanner = (sender: string, text: string) => {
    setBroadcastBanner(`📢 ${sender} → ALL: ${text}`)
    window.clearTimeout((showBanner as unknown as { t?: number }).t)
    ;(showBanner as unknown as { t?: number }).t = window.setTimeout(() => setBroadcastBanner(''), 4200)
  }

  // Sync JSON editor draft whenever active world changes
  useEffect(() => {
    setJsonDraft(JSON.stringify(activeWorld.manifest, null, 2))
    setJsonError('')
  }, [activeWorld.id, activeWorld.manifest])

  // Watch live HTTP lobby & publish self heartbeat
  useEffect(() => {
    const unwatch = engine.lobby.watch(
      'main',
      (snapshot) => {
        setLivePeers(snapshot.peers.filter((p) => p.id !== engine.player))
        for (const ev of snapshot.events) {
          if (seenRemoteIds.current.has(ev.id)) continue
          seenRemoteIds.current.add(ev.id)
          if (ev.player === engine.player) continue

          if (ev.type === 'chat') {
            const channel = ev.toPeerId ? ev.player : 'room'
            setMessages((prev) => [
              ...prev.slice(-49),
              { id: ev.id, channel, sender: ev.senderName, text: ev.text, broadcast: ev.broadcast, isSelf: false },
            ])
            if (ev.broadcast) {
              showBanner(ev.senderName, ev.text)
              triggerShake(shellRef.current, shakeEnabled, 4, 220)
              pushNotice(`📢 To All · ${ev.senderName}`, ev.text)
            }
          }
          setRemoteEvent(ev)
        }
      },
      () => {
        // Offline / static preview mode: continue seamlessly with local NPCs
      },
    )

    const sendHeartbeat = () => {
      void engine.lobby
        .send('main', {
          type: 'presence',
          name: selfName,
          worldId: activeWorld.id,
          roomId: activeRoom.id,
          avatarId: selfAvatarId,
          status: selfStatus,
          note: selfNote,
          x: selfPosRef.current.x,
          y: selfPosRef.current.y,
          facing: selfPosRef.current.facing,
        })
        .catch(() => {})
    }

    sendHeartbeat()
    const timer = setInterval(sendHeartbeat, 6000)
    return () => {
      unwatch()
      clearInterval(timer)
    }
  }, [engine.lobby, engine.player, activeWorld.id, activeRoom.id, selfName, selfAvatarId, selfStatus, selfNote, shakeEnabled, notifyEnabled])

  const switchWorld = (nextId: string) => {
    const next = allWorlds.find((w) => w.id === nextId)
    if (!next) return
    setActiveWorldId(next.id)
    setRoomId(next.manifest.rooms[0].id)
    setShootMode(false)
    setModal(null)
    showToast(`World: ${next.manifest.name}`)
  }

  const sendChat = (rawText: string, broadcast = false, channel = 'room') => {
    const text = rawText.trim()
    if (!text) return
    const id = `local-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`
    setMessages((prev) => [
      ...prev.slice(-49),
      { id, channel, sender: selfName, text, broadcast, isSelf: true },
    ])

    if (broadcast) {
      showBanner(selfName, text)
      triggerShake(shellRef.current, shakeEnabled, 4, 220)
      pushNotice(`📢 To All · ${selfName}`, text)
      setStageTrigger({ seq: ++seqRef.current, kind: 'broadcast', senderName: selfName, text })
    }

    void engine.lobby
      .send('main', {
        type: 'chat',
        senderName: selfName,
        worldId: activeWorld.id,
        roomId: activeRoom.id,
        text,
        broadcast,
        toPeerId: channel === 'room' ? undefined : channel,
      })
      .catch(() => {})
  }

  const handleDockSubmit = (e: Event) => {
    e.preventDefault()
    if (!dockInput.trim()) return
    sendChat(dockInput, broadcastAll, 'room')
    setDockInput('')
    if (broadcastAll) setBroadcastAll(false)
  }

  const handleShotFired = (shot: ShotBroadcastInput) => {
    setShootMode(false)
    void engine.lobby
      .send('main', {
        type: 'shoot',
        senderName: selfName,
        worldId: activeWorld.id,
        roomId: activeRoom.id,
        ammoId: shot.ammo.id,
        effect: shot.ammo.effect,
        startX: shot.startX,
        startY: shot.startY,
        tx: shot.tx,
        ty: shot.ty,
        targetId: shot.targetPeer?.id,
      })
      .catch(() => {})
  }

  const handleShotImpact = ({
    ammo,
    targetPeer,
    targetFac,
    deflected,
    extinguished,
  }: {
    ammo: AmmoType
    targetPeer: PeerEntity | null
    targetFac: WorldFacility | null
    deflected: boolean
    extinguished: boolean
  }) => {
    if (deflected) {
      showToast('DND Shield 🛡️')
      return
    }
    if (ammo.shakeIntensity > 0) {
      triggerShake(shellRef.current, shakeEnabled, targetPeer ? ammo.shakeIntensity : 4, 260)
    }
    if (targetPeer) {
      if (ammo.effect === 'char') {
        pushNotice(`🔥 Scorched · ${targetPeer.name}`, `${selfName} used ${ammo.label}`)
        showToast(`Scorched ${targetPeer.name} 🔥`)
      } else if (ammo.effect === 'knockback') {
        pushNotice(
          extinguished ? `💨 Steamed · ${targetPeer.name}` : `💧 Splashed · ${targetPeer.name}`,
          `${selfName} used ${ammo.label}`,
        )
        showToast(extinguished ? `Extinguished ${targetPeer.name} 💨` : `Knocked ${targetPeer.name} 💧`)
      } else {
        showToast(`${ammo.icon} ${targetPeer.name}`)
      }
    } else if (targetFac) {
      showToast(`${ammo.icon} ${targetFac.tooltip.split(' · ')[0]}`)
    }
  }

  const handleClickFacility = (fac: WorldFacility) => {
    setShootMode(false)
    if (fac.kind === 'comms') setModal({ type: 'comms', channel: 'room' })
    else if (fac.kind === 'games') setModal({ type: 'games', gameId: fac.gameId ?? engine.games.list()[0]?.id ?? 'gomoku' })
    else if (fac.kind === 'vault') setModal({ type: 'vault' })
    else if (fac.kind === 'portal') setModal({ type: 'portal' })
  }

  const handleApplyJson = () => {
    try {
      const parsedJson = JSON.parse(jsonDraft) as unknown
      const validated = worldManifestSchema.safeParse(parsedJson)
      if (!validated.success) {
        const issue = validated.error.issues[0]
        setJsonError(`${issue.path.join('.') || 'manifest'}: ${issue.message}`)
        return
      }
      const nextManifest = validated.data
      setCustomWorlds((prev) => ({ ...prev, [nextManifest.id]: nextManifest }))
      setActiveWorldId(nextManifest.id)
      if (!nextManifest.rooms.some((r) => r.id === roomId)) {
        setRoomId(nextManifest.rooms[0].id)
      }
      setJsonError('')
      showToast(`Applied ${nextManifest.name} JSON`)
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON')
    }
  }

  const handleResetJson = () => {
    setCustomWorlds((prev) => {
      const copy = { ...prev }
      delete copy[activeWorld.id]
      return copy
    })
    const base = engine.worlds.get(activeWorld.id) ?? registeredWorlds[0]
    if (base) setActiveWorldId(base.id)
    setJsonError('')
    showToast('Reset world JSON')
  }

  const worldCssText = useMemo(() => buildWorldCss(activeWorld.manifest), [activeWorld.manifest])
  const npcList = activeWorld.manifest.npcs.filter((n) => n.roomId === activeRoom.id)
  const dmChannels = [
    ...npcList.map((n) => ({ id: n.id, label: n.name })),
    ...livePeers.map((p) => ({ id: p.id, label: p.name })),
  ]

  const activeGames = engine.games.list()

  return (
    <div
      ref={shellRef}
      class="gather-shell"
      data-world={activeWorld.id}
      data-appearance={activeWorld.manifest.appearance}
      data-dock-style={activeWorld.manifest.hud.dockStyle}
      data-dock-pos={activeWorld.manifest.hud.dockPosition}
      data-ammo-pos={activeWorld.manifest.hud.ammoBarPosition}
      data-badge-style={activeWorld.manifest.hud.badgeStyle}
      data-viewport={isNarrow ? 'narrow' : 'wide'}
      data-shoot={String(shootMode)}
    >
      <style>{worldCssText}</style>

      <div class="stage-container">
        <WorldStage
          world={activeWorld}
          room={activeRoom}
          selfInfo={{
            name: selfName,
            avatarId: selfAvatarId,
            status: selfStatus,
            note: selfNote,
            x: selfPosRef.current.x,
            y: selfPosRef.current.y,
            facing: selfPosRef.current.facing,
          }}
          livePeers={livePeers}
          shootMode={shootMode}
          activeAmmo={activeAmmo}
          narrowOverview={narrowOverview}
          triggerAction={stageTrigger}
          remoteEvent={remoteEvent}
          onViewportWidthChange={setIsNarrow}
          onMoveSelf={(pos) => {
            selfPosRef.current = pos
          }}
          onClickPeer={(peer) => {
            setShootMode(false)
            setModal({ type: 'peer', peer })
          }}
          onClickFacility={handleClickFacility}
          onShotImpact={handleShotImpact}
          onShotFired={handleShotFired}
          onSplashPond={(fac) => showToast(`Splash at ${fac.tooltip.split(' · ')[0]} 💧`)}
        />

        {/* Top-left compact World Switcher */}
        <div class="world-switcher" aria-label="Worlds">
          {allWorlds.map((w) => (
            <button
              key={w.id}
              type="button"
              class={`world-chip ${w.id === activeWorld.id ? 'active' : ''}`}
              onClick={() => switchWorld(w.id)}
              title={w.manifest.subtitle || w.manifest.name}
            >
              <span>{w.manifest.renderMode === 'hd2d' ? '🏡' : '🚀'}</span>
              <span class="world-chip-name">{w.manifest.name}</span>
            </button>
          ))}
          {isNarrow && (
            <button
              type="button"
              class="world-chip cam-chip"
              onClick={() => setNarrowOverview((v) => !v)}
              title="Toggle Camera"
            >
              {narrowOverview ? '🗺️' : '🎯'}
            </button>
          )}
        </div>

        {/* Top-center To-All Broadcast Banner */}
        {broadcastBanner && <div class="broadcast-banner">{broadcastBanner}</div>}

        {/* Top-right HUD Notice */}
        {hudNotice && (
          <div class="hud-notify">
            <div class="hud-notify-title">{hudNotice.title}</div>
            <div class="hud-notify-body">{hudNotice.body}</div>
          </div>
        )}

        {/* Toast Pill */}
        {toast && <div class="toast-pill">{toast}</div>}

        {/* Declarative Elemental Ammo Selector (positioned via data-ammo-pos) */}
        {shootMode && (
          <div class="ammo-bar" role="group" aria-label="Ammo">
            {activeWorld.manifest.ammoTypes.map((ammo) => (
              <button
                key={ammo.id}
                type="button"
                class={`ammo-pill ${ammo.id === activeAmmo.id ? 'active' : ''}`}
                style={{ '--ammo-color': ammo.color } as Record<string, string>}
                onClick={(e) => {
                  e.stopPropagation()
                  setAmmoByWorld((prev) => ({ ...prev, [activeWorld.id]: ammo.id }))
                }}
              >
                {ammo.icon} {ammo.label}
              </button>
            ))}
          </div>
        )}

        {/* Facility & Profile Modals */}
        {modal && (
          <div
            class="modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModal(null)
            }}
          >
            <div class="modal-card" role="dialog" aria-modal="true">
              <div class="modal-head">
                <div class="modal-title">
                  {modal.type === 'comms' && 'Comms'}
                  {modal.type === 'games' && 'Arcade · Multiplayer'}
                  {modal.type === 'vault' && 'Vault & Policy'}
                  {modal.type === 'portal' && 'Portal & Rooms'}
                  {modal.type === 'peer' && modal.peer.name}
                  {modal.type === 'profile' && 'Profile'}
                  {modal.type === 'settings' && 'Settings & World JSON'}
                </div>
                <button type="button" class="modal-close" onClick={() => setModal(null)} aria-label="Close">
                  ✕
                </button>
              </div>

              <div class="modal-body">
                {modal.type === 'comms' && (
                  <>
                    <div class="tab-row">
                      <button
                        type="button"
                        class={`tab-btn ${modal.channel === 'room' ? 'active' : ''}`}
                        onClick={() => setModal({ type: 'comms', channel: 'room' })}
                      >
                        Room Chat
                      </button>
                      {dmChannels.slice(0, 4).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          class={`tab-btn ${modal.channel === c.id ? 'active' : ''}`}
                          onClick={() => setModal({ type: 'comms', channel: c.id })}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <div class="chat-feed">
                      {messages
                        .filter((m) => (modal.channel === 'room' ? m.channel === 'room' : m.channel === modal.channel))
                        .map((m) => (
                          <div key={m.id} class={`chat-row ${m.isSelf ? 'self' : ''} ${m.broadcast ? 'broadcast' : ''}`}>
                            <div class="chat-meta">
                              {m.sender}
                              {m.broadcast ? ' · 📢 ALL' : ''}
                            </div>
                            <div class="chat-bubble">
                              <MarkdownText text={m.text} />
                            </div>
                          </div>
                        ))}
                    </div>
                    <form
                      class="inline-form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!modalInput.trim()) return
                        sendChat(modalInput, modal.channel === 'room' && broadcastAll, modal.channel)
                        setModalInput('')
                      }}
                    >
                      <input
                        value={modalInput}
                        onInput={(e) => setModalInput(e.currentTarget.value)}
                        placeholder={modal.channel === 'room' ? 'Text / **markdown**…' : 'Direct text message…'}
                      />
                      <button type="submit" class="btn-primary">
                        Send
                      </button>
                    </form>
                  </>
                )}

                {modal.type === 'games' && (
                  <>
                    <div class="tab-row">
                      {activeGames.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          class={`tab-btn ${modal.gameId === g.id ? 'active' : ''}`}
                          onClick={() => setModal({ type: 'games', gameId: g.id })}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                    <form
                      class="inline-form room-form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        const clean = gameRoomDraft.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'lobby'
                        setGameRoomId(clean)
                        setGameRoomDraft(clean)
                      }}
                    >
                      <input
                        value={gameRoomDraft}
                        maxLength={48}
                        onInput={(e) => setGameRoomDraft(e.currentTarget.value.toLowerCase())}
                        placeholder="Room ID"
                      />
                      <button type="submit" class="btn-secondary">
                        Join Room
                      </button>
                    </form>
                    <div class="game-mount">
                      {(() => {
                        const game = engine.games.get(modal.gameId) ?? activeGames[0]
                        const View = game?.View
                        return View ? <View key={`${game.id}/${gameRoomId}`} roomId={gameRoomId} rooms={engine.rooms} /> : null
                      })()}
                    </div>
                  </>
                )}

                {modal.type === 'vault' && (
                  <div class="stack">
                    <div class="info-card">
                      <strong>Shared SKILL.md Deck</strong>
                      <div class="muted-line">`readonly-search` · `theme-json` · `e2ee-share`</div>
                    </div>
                    <div class="info-card">
                      <strong>share-policy.json Guardrails</strong>
                      <div class="muted-line">Mode: Read-Only · Shell: Disabled · Secret Deny: Enforced</div>
                    </div>
                    <div class="row-between info-card">
                      <div>
                        <strong>Host Kill Switch</strong>
                        <div class="muted-line">{killSwitch ? 'Paused all incoming agent queries' : 'Sharing active'}</div>
                      </div>
                      <button
                        type="button"
                        class={killSwitch ? 'btn-danger' : 'btn-secondary'}
                        onClick={() => setKillSwitch((k) => !k)}
                      >
                        {killSwitch ? 'Resume' : 'Pause'}
                      </button>
                    </div>
                  </div>
                )}

                {modal.type === 'portal' && (
                  <div class="stack">
                    <div class="tab-row">
                      {activeWorld.manifest.rooms.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          class={`tab-btn ${r.id === activeRoom.id ? 'active' : ''}`}
                          onClick={() => {
                            setRoomId(r.id)
                            setModal(null)
                            showToast(`Entered ${r.name}`)
                          }}
                        >
                          {r.name}
                        </button>
                      ))}
                    </div>
                    <div class="chat-feed compact">
                      {agentMessages.map((m) => (
                        <div key={m.id} class={`chat-row ${m.isSelf ? 'self' : ''}`}>
                          <div class="chat-meta">{m.sender}</div>
                          <div class="chat-bubble">
                            <MarkdownText text={m.text} />
                          </div>
                        </div>
                      ))}
                    </div>
                    <form
                      class="inline-form"
                      onSubmit={(e) => {
                        e.preventDefault()
                        const q = agentInput.trim()
                        if (!q) return
                        setAgentInput('')
                        const reply = killSwitch
                          ? 'Kill Switch is active — resume in Vault to query local files.'
                          : `Checked \`packages/shared/worlds.ts\` & \`${activeWorld.id}\`: schema is valid (**0** write access).`
                        setAgentMessages((prev) => [
                          ...prev,
                          { id: `u-${Date.now()}`, sender: selfName, text: q, isSelf: true },
                          { id: `a-${Date.now() + 1}`, sender: 't3-share', text: reply, isSelf: false },
                        ])
                      }}
                    >
                      <input
                        value={agentInput}
                        onInput={(e) => setAgentInput(e.currentTarget.value)}
                        placeholder="Ask local `t3-share` agent…"
                      />
                      <button type="submit" class="btn-primary">
                        Ask
                      </button>
                    </form>
                  </div>
                )}

                {modal.type === 'peer' && (
                  <div class="stack">
                    <div class="peer-header">
                      <MiniAvatarPreview world={activeWorld} avatarId={modal.peer.avatarId} size={52} />
                      <div>
                        <div class="peer-name">{modal.peer.name}</div>
                        <div class="muted-line">
                          <span class="dot-inline" style={{ background: STATUS_COLORS[modal.peer.status] }} />
                          {STATUS_LABELS[modal.peer.status]}
                        </div>
                        {modal.peer.note && <div class="peer-note"><MarkdownText text={modal.peer.note} /></div>}
                      </div>
                    </div>
                    <div class="action-row">
                      <button
                        type="button"
                        class="btn-primary"
                        onClick={() => {
                          const targetId = modal.peer.id
                          setModal(null)
                          setStageTrigger({ seq: ++seqRef.current, kind: 'shoot-peer', peerId: targetId })
                        }}
                      >
                        {activeAmmo.icon} {activeAmmo.label}
                      </button>
                      <button
                        type="button"
                        class="btn-secondary"
                        onClick={() => setModal({ type: 'comms', channel: modal.peer.id })}
                      >
                        💬 Chat
                      </button>
                      <button
                        type="button"
                        class="btn-secondary"
                        onClick={() => setModal({ type: 'games', gameId: activeGames[0]?.id ?? 'gomoku' })}
                      >
                        🎮 Play
                      </button>
                    </div>
                  </div>
                )}

                {modal.type === 'profile' && (
                  <div class="stack">
                    <label class="field">
                      <span>Name</span>
                      <input value={selfName} maxLength={24} onInput={(e) => setSelfName(e.currentTarget.value || 'Alex')} />
                    </label>
                    <label class="field">
                      <span>Status Note</span>
                      <input value={selfNote} maxLength={80} onInput={(e) => setSelfNote(e.currentTarget.value)} />
                    </label>
                    <div class="tab-row">
                      {(Object.keys(STATUS_LABELS) as PeerStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          class={`tab-btn ${selfStatus === st ? 'active' : ''}`}
                          onClick={() => setSelfStatus(st)}
                        >
                          {STATUS_LABELS[st]}
                        </button>
                      ))}
                    </div>
                    <div class="avatar-grid">
                      {activeWorld.manifest.avatars.map((av) => (
                        <button
                          key={av.id}
                          type="button"
                          class={`avatar-choice ${selfAvatarId === av.id ? 'active' : ''}`}
                          onClick={() => setSelfAvatarByWorld((prev) => ({ ...prev, [activeWorld.id]: av.id }))}
                        >
                          <MiniAvatarPreview world={activeWorld} avatarId={av.id} size={40} />
                          <span>{av.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {modal.type === 'settings' && (
                  <div class="stack">
                    <div class="world-cards">
                      {allWorlds.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          class={`world-card ${w.id === activeWorld.id ? 'active' : ''}`}
                          onClick={() => switchWorld(w.id)}
                        >
                          <strong>{w.manifest.renderMode === 'hd2d' ? '🏡' : '🚀'} {w.manifest.name}</strong>
                          <span class="muted-line">{w.manifest.renderMode.toUpperCase()} · {w.manifest.hud.dockStyle}</span>
                        </button>
                      ))}
                    </div>

                    <div class="row-between info-card">
                      <span>Screen Shake & Vibrate</span>
                      <button type="button" class="btn-secondary" onClick={() => setShakeEnabled((s) => !s)}>
                        {shakeEnabled ? '📳 ON' : 'OFF'}
                      </button>
                    </div>

                    <div class="row-between info-card">
                      <span>HUD & OS Notifications</span>
                      <button
                        type="button"
                        class="btn-secondary"
                        onClick={async () => {
                          const next = !notifyEnabled
                          setNotifyEnabled(next)
                          if (next) await requestOsNotificationPermission()
                        }}
                      >
                        {notifyEnabled ? '🔔 ON' : 'OFF'}
                      </button>
                    </div>

                    <div class="row-between info-card">
                      <span>Floating Pop-Out Window</span>
                      <button
                        type="button"
                        class="btn-secondary"
                        onClick={async () => {
                          const res = await openPopoutWindow()
                          showToast(res === 'blocked' ? 'Popup blocked by browser' : `Pop-out opened (${res})`)
                        }}
                      >
                        🪟 Pop Out
                      </button>
                    </div>

                    <details class="json-drawer">
                      <summary>Declarative World JSON (Zero-JS · Zod)</summary>
                      <textarea
                        rows={7}
                        value={jsonDraft}
                        onInput={(e) => setJsonDraft(e.currentTarget.value)}
                        spellcheck={false}
                      />
                      {jsonError && <div class="error-text">{jsonError}</div>}
                      <div class="action-row">
                        <button type="button" class="btn-primary" onClick={handleApplyJson}>
                          Apply JSON
                        </button>
                        <button type="button" class="btn-secondary" onClick={handleResetJson}>
                          Reset
                        </button>
                      </div>
                    </details>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Single-Row 4-Control Bottom/Top Dock */}
      <footer class="dock-bar">
        <button
          type="button"
          class="dock-orb"
          onClick={() => {
            setShootMode(false)
            setModal({ type: 'profile' })
          }}
          title={`${selfName} · Profile`}
          aria-label="Profile"
        >
          <MiniAvatarPreview world={activeWorld} avatarId={selfAvatarId} size={34} />
          <span class="orb-status-dot" style={{ background: STATUS_COLORS[selfStatus] }} />
        </button>

        <button
          type="button"
          class={`dock-btn ${shootMode ? 'armed' : ''}`}
          onClick={() => {
            setModal(null)
            setShootMode((s) => !s)
          }}
          title="Shoot"
        >
          <span>{shootMode ? activeAmmo.icon : '🎯'}</span>
          <span class="dock-btn-label">{shootMode ? activeAmmo.label : 'Shoot'}</span>
        </button>

        <form class="dock-chat-form" onSubmit={handleDockSubmit}>
          <button
            type="button"
            class={`dock-target-btn ${broadcastAll ? 'all' : ''}`}
            onClick={() => {
              setBroadcastAll((v) => !v)
              dockInputRef.current?.focus()
            }}
            title={broadcastAll ? 'Broadcasting To All' : 'Room Chat'}
          >
            <span>{broadcastAll ? '📢' : '💬'}</span>
            <span class="dock-target-text">{broadcastAll ? ' All' : ' Room'}</span>
          </button>
          <input
            ref={dockInputRef}
            class="dock-input"
            value={dockInput}
            onInput={(e) => setDockInput(e.currentTarget.value)}
            placeholder={broadcastAll ? 'Broadcast to all…' : 'Say hi…'}
          />
          <button type="submit" class="dock-send-btn" aria-label="Send">
            ▶
          </button>
        </form>

        <button
          type="button"
          class="dock-btn"
          onClick={() => {
            setShootMode(false)
            setModal({ type: 'settings' })
          }}
          title="Settings"
        >
          <span>⚙️</span>
          <span class="dock-btn-label">Settings</span>
          {killSwitch && <span class="badge-dot killed" />}
        </button>
      </footer>
    </div>
  )
}

export { GatherShell }
