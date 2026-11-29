import { useEffect, useRef } from 'preact/hooks'
import type {
  AmmoType,
  AvatarPreset,
  Direction,
  LobbyEvent,
  LobbyPresence,
  PeerStatus,
  Rect,
  WorldFacility,
  WorldRoom,
} from '@t3-gather/shared'
import { STATUS_LABELS } from '@core/canvas-utils.ts'
import type { WorldExtension } from '@core/engine.ts'

type PeerEntity = {
  id: string
  name: string
  avatarId: string
  status: PeerStatus
  note: string
  isNpc: boolean
  idleLines: string[]
  x: number
  y: number
  homeX: number
  homeY: number
  facing: Direction
  walkPhase: number
  charredUntil: number
  bubble?: { text: string; expiresAt: number }
  knock?: {
    startX: number
    startY: number
    tx: number
    ty: number
    progress: number
    duration: number
    spinDir: number
  } | null
  returnAt: number
}

type SelfState = {
  name: string
  avatarId: string
  status: PeerStatus
  note: string
  x: number
  y: number
  facing: Direction
}

type ShotBroadcastInput = {
  ammo: AmmoType
  startX: number
  startY: number
  tx: number
  ty: number
  targetPeer: PeerEntity | null
  targetFac: WorldFacility | null
}

type WorldStageProps = {
  world: WorldExtension
  room: WorldRoom
  selfInfo: SelfState
  livePeers: readonly LobbyPresence[]
  shootMode: boolean
  activeAmmo: AmmoType
  narrowOverview: boolean
  triggerAction?: { seq: number; kind: 'shoot-peer'; peerId: string } | { seq: number; kind: 'broadcast'; senderName: string; text: string } | null
  remoteEvent?: LobbyEvent | null
  onViewportWidthChange: (narrow: boolean) => void
  onMoveSelf: (pos: { x: number; y: number; facing: Direction }) => void
  onClickPeer: (peer: PeerEntity) => void
  onClickFacility: (facility: WorldFacility) => void
  onShotImpact: (info: {
    ammo: AmmoType
    targetPeer: PeerEntity | null
    targetFac: WorldFacility | null
    deflected: boolean
    extinguished: boolean
  }) => void
  onShotFired: (shot: ShotBroadcastInput) => void
  onSplashPond: (facility: WorldFacility) => void
}

type Beam = {
  x: number
  y: number
  startX: number
  startY: number
  tx: number
  ty: number
  progress: number
  ammo: AmmoType
  targetId: string | null
  facId: string | null
  emitLobby: boolean
}

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  gravity: number
  life: number
  maxLife: number
  size: number
  color: string
}

const clampToWalkable = (x: number, y: number, room: WorldRoom): { x: number; y: number } => ({
  x: Math.max(room.walkable.minX, Math.min(room.walkable.maxX, x)),
  y: Math.max(room.walkable.minY, Math.min(room.walkable.maxY, y)),
})

const pushOutsideRect = (x: number, y: number, rect: Rect): { x: number; y: number } | null => {
  const padX = 14
  const padY = 10
  const left = rect.x - padX
  const right = rect.x + rect.w + padX
  const top = rect.y - padY
  const bottom = rect.y + rect.h + padY
  if (x <= left || x >= right || y <= top || y >= bottom) return null

  const dLeft = x - left
  const dRight = right - x
  const dTop = y - top
  const dBottom = bottom - y
  const minD = Math.min(dLeft, dRight, dTop, dBottom)

  if (minD === dTop) return { x, y: top }
  if (minD === dBottom) return { x, y: bottom }
  if (minD === dLeft) return { x: left, y }
  return { x: right, y }
}

const resolvePointOutsideObstacles = (rawX: number, rawY: number, room: WorldRoom): { x: number; y: number } => {
  let pt = clampToWalkable(rawX, rawY, room)
  for (let pass = 0; pass < 2; pass++) {
    for (const rect of room.obstacles) {
      const pushed = pushOutsideRect(pt.x, pt.y, rect)
      if (pushed) pt = clampToWalkable(pushed.x, pushed.y, room)
    }
  }
  return pt
}

const hitsAnyObstacle = (x: number, y: number, room: WorldRoom): boolean => {
  const padX = 14
  const padY = 10
  for (const r of room.obstacles) {
    if (x > r.x - padX && x < r.x + r.w + padX && y > r.y - padY && y < r.y + r.h + padY) {
      return true
    }
  }
  return false
}

const resolveAvatar = (avatars: readonly AvatarPreset[], id: string): AvatarPreset =>
  avatars.find((a) => a.id === id) ?? avatars[0]

const computeFacing = (dx: number, dy: number, fallback: Direction): Direction => {
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return fallback
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'down' : 'up'
}

const WorldStage = ({
  world,
  room,
  selfInfo,
  livePeers,
  shootMode,
  activeAmmo,
  narrowOverview,
  triggerAction,
  remoteEvent,
  onViewportWidthChange,
  onMoveSelf,
  onClickPeer,
  onClickFacility,
  onShotImpact,
  onShotFired,
  onSplashPond,
}: WorldStageProps) => {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)

  const propsRef = useRef({
    world,
    room,
    selfInfo,
    livePeers,
    shootMode,
    activeAmmo,
    narrowOverview,
    onViewportWidthChange,
    onMoveSelf,
    onClickPeer,
    onClickFacility,
    onShotImpact,
    onShotFired,
    onSplashPond,
  })
  propsRef.current = {
    world,
    room,
    selfInfo,
    livePeers,
    shootMode,
    activeAmmo,
    narrowOverview,
    onViewportWidthChange,
    onMoveSelf,
    onClickPeer,
    onClickFacility,
    onShotImpact,
    onShotFired,
    onSplashPond,
  }

  const simRef = useRef({
    worldRoomKey: `${world.id}:${room.id}`,
    selfX: selfInfo.x,
    selfY: selfInfo.y,
    targetX: selfInfo.x,
    targetY: selfInfo.y,
    facing: selfInfo.facing,
    walkPhase: 0,
    charredUntil: 0,
    selfBubble: undefined as { text: string; expiresAt: number } | undefined,
    peers: new Map<string, PeerEntity>(),
    beams: [] as Beam[],
    particles: [] as Particle[],
    sparks: [] as { x: number; y: number; t: number; color: string }[],
    shields: [] as { x: number; y: number; t: number }[],
    walkRipple: null as { x: number; y: number; t: number } | null,
    mouseWorld: null as { x: number; y: number } | null,
    hoverTarget: null as { kind: 'facility' | 'peer'; id: string; label: string; sx: number; sy: number } | null,
    keysDown: new Set<string>(),
    camera: { x: 0, y: 0, scale: 1 },
    lastSentMoveAt: 0,
    lastSeqHandled: 0,
    lastRemoteEventId: '',
  })

  // Reset player position when switching world or room
  useEffect(() => {
    const key = `${world.id}:${room.id}`
    const sim = simRef.current
    if (sim.worldRoomKey !== key) {
      sim.worldRoomKey = key
      const start = resolvePointOutsideObstacles(room.spawn.x, room.spawn.y, room)
      sim.selfX = start.x
      sim.selfY = start.y
      sim.targetX = start.x
      sim.targetY = start.y
      sim.facing = 'down'
      sim.beams = []
      sim.particles = []
      sim.sparks = []
      sim.shields = []
      sim.walkRipple = null
      sim.hoverTarget = null
      sim.peers.clear()
      onMoveSelf({ x: start.x, y: start.y, facing: 'down' })
    }
  }, [world.id, room.id, room.spawn.x, room.spawn.y])

  // Merge NPCs + live HTTP lobby peers without overwriting active knock/charred states
  useEffect(() => {
    const sim = simRef.current
    const keepIds = new Set<string>()

    for (const npc of world.manifest.npcs) {
      if (npc.roomId !== room.id) continue
      keepIds.add(npc.id)
      const prev = sim.peers.get(npc.id)
      if (!prev) {
        sim.peers.set(npc.id, {
          id: npc.id,
          name: npc.name,
          avatarId: npc.avatarId,
          status: npc.status,
          note: npc.note,
          isNpc: true,
          idleLines: npc.idleLines,
          x: npc.x,
          y: npc.y,
          homeX: npc.x,
          homeY: npc.y,
          facing: 'down',
          walkPhase: 0,
          charredUntil: 0,
          returnAt: 0,
        })
      }
    }

    for (const lp of livePeers) {
      if (lp.worldId !== world.id || lp.roomId !== room.id) continue
      keepIds.add(lp.id)
      const prev = sim.peers.get(lp.id)
      if (!prev) {
        sim.peers.set(lp.id, {
          id: lp.id,
          name: lp.name,
          avatarId: lp.avatarId,
          status: lp.status,
          note: lp.note,
          isNpc: false,
          idleLines: [],
          x: lp.x,
          y: lp.y,
          homeX: lp.x,
          homeY: lp.y,
          facing: lp.facing,
          walkPhase: 0,
          charredUntil: lp.charredUntil,
          returnAt: 0,
        })
      } else {
        prev.name = lp.name
        prev.avatarId = lp.avatarId
        prev.status = lp.status
        prev.note = lp.note
        prev.homeX = lp.x
        prev.homeY = lp.y
        if (!prev.knock) {
          prev.x = lp.x
          prev.y = lp.y
          prev.facing = lp.facing
        }
        if (lp.charredUntil > prev.charredUntil) {
          prev.charredUntil = lp.charredUntil
        }
      }
    }

    for (const existingId of Array.from(sim.peers.keys())) {
      if (!keepIds.has(existingId)) sim.peers.delete(existingId)
    }
  }, [world.id, world.manifest.npcs, room.id, livePeers])

  // Handle explicit UI trigger actions (shoot peer from modal or To-All broadcast reactions)
  useEffect(() => {
    if (!triggerAction || triggerAction.seq === simRef.current.lastSeqHandled) return
    simRef.current.lastSeqHandled = triggerAction.seq
    const sim = simRef.current
    const now = performance.now()

    if (triggerAction.kind === 'shoot-peer') {
      const target = sim.peers.get(triggerAction.peerId) ?? null
      if (!target) return
      const startX = sim.selfX
      const startY = sim.selfY - 56
      sim.facing = computeFacing(target.x - startX, target.y - 34 - startY, sim.facing)
      sim.beams.push({
        x: startX,
        y: startY,
        startX,
        startY,
        tx: target.x,
        ty: target.y - 34,
        progress: 0,
        ammo: activeAmmo,
        targetId: target.id,
        facId: null,
        emitLobby: true,
      })
      onShotFired({
        ammo: activeAmmo,
        startX,
        startY,
        tx: target.x,
        ty: target.y - 34,
        targetPeer: target,
        targetFac: null,
      })
    } else if (triggerAction.kind === 'broadcast') {
      sim.selfBubble = { text: `📢 ${triggerAction.text.slice(0, 22)}`, expiresAt: now + 3800 }
      const chatty = Array.from(sim.peers.values()).filter((p) => p.status !== 'dnd')
      chatty.slice(0, 3).forEach((peer, index) => {
        setTimeout(() => {
          const lines = ['Copy that! 📢', 'Heard loud & clear!', 'Nice broadcast! ✨']
          peer.bubble = {
            text: lines[(index + Math.floor(Math.random() * lines.length)) % lines.length],
            expiresAt: performance.now() + 3600,
          }
        }, 280 + index * 240)
      })
    }
  }, [triggerAction, activeAmmo])

  // Handle incoming remote lobby shoot / chat events
  useEffect(() => {
    if (!remoteEvent || remoteEvent.id === simRef.current.lastRemoteEventId) return
    simRef.current.lastRemoteEventId = remoteEvent.id
    const sim = simRef.current
    const now = performance.now()

    if (remoteEvent.type === 'chat' && remoteEvent.worldId === world.id && remoteEvent.roomId === room.id) {
      const peer = sim.peers.get(remoteEvent.player)
      if (peer) {
        peer.bubble = { text: remoteEvent.text.slice(0, 28), expiresAt: now + 3800 }
      }
    } else if (remoteEvent.type === 'shoot' && remoteEvent.worldId === world.id && remoteEvent.roomId === room.id) {
      const ammo = world.manifest.ammoTypes.find((a) => a.id === remoteEvent.ammoId) ?? activeAmmo
      sim.beams.push({
        x: remoteEvent.startX,
        y: remoteEvent.startY,
        startX: remoteEvent.startX,
        startY: remoteEvent.startY,
        tx: remoteEvent.tx,
        ty: remoteEvent.ty,
        progress: 0,
        ammo,
        targetId: remoteEvent.targetId ?? null,
        facId: null,
        emitLobby: false,
      })
    }
  }, [remoteEvent, world.id, room.id, activeAmmo])

  // Main canvas loop + ResizeObserver + pointer/keyboard bindings
  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? wrap.clientWidth
      propsRef.current.onViewportWidthChange(w > 0 && w <= 520)
    })
    ro.observe(wrap)

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      const cam = simRef.current.camera
      return {
        x: (clientX - rect.left) / cam.scale + cam.x,
        y: (clientY - rect.top) / cam.scale + cam.y,
      }
    }

    const worldToStagePixels = (wx: number, wy: number) => {
      const cam = simRef.current.camera
      return { x: (wx - cam.x) * cam.scale, y: (wy - cam.y) * cam.scale }
    }

    const hitTest = (wx: number, wy: number): { kind: 'peer'; peer: PeerEntity } | { kind: 'facility'; fac: WorldFacility } | null => {
      const sorted = Array.from(simRef.current.peers.values()).sort((a, b) => b.y - a.y)
      for (const peer of sorted) {
        if (Math.abs(wx - peer.x) <= 26 && wy >= peer.y - 72 && wy <= peer.y + 14) {
          return { kind: 'peer', peer }
        }
      }
      for (const fac of propsRef.current.room.facilities) {
        if (wx >= fac.x && wx <= fac.x + fac.w && wy >= fac.y && wy <= fac.y + fac.h) {
          return { kind: 'facility', fac }
        }
      }
      return null
    }

    const handleMouseMove = (e: MouseEvent) => {
      const pt = screenToWorld(e.clientX, e.clientY)
      const sim = simRef.current
      sim.mouseWorld = pt
      const hit = hitTest(pt.x, pt.y)

      if (hit?.kind === 'facility') {
        const sp = worldToStagePixels(hit.fac.x + hit.fac.w / 2, hit.fac.y - 6)
        sim.hoverTarget = { kind: 'facility', id: hit.fac.id, label: hit.fac.tooltip, sx: sp.x, sy: sp.y }
      } else if (hit?.kind === 'peer') {
        const sp = worldToStagePixels(hit.peer.x, hit.peer.y - 80)
        sim.hoverTarget = {
          kind: 'peer',
          id: hit.peer.id,
          label: `${hit.peer.name} · ${STATUS_LABELS[hit.peer.status]}`,
          sx: sp.x,
          sy: sp.y,
        }
      } else {
        sim.hoverTarget = null
      }

      const tt = tooltipRef.current
      if (tt) {
        if (sim.hoverTarget) {
          const sw = wrap.clientWidth
          tt.textContent = sim.hoverTarget.label
          tt.style.left = `${Math.max(58, Math.min(sw - 58, sim.hoverTarget.sx))}px`
          tt.style.top = `${Math.max(24, sim.hoverTarget.sy)}px`
          tt.classList.add('show')
        } else {
          tt.classList.remove('show')
        }
      }
      canvas.style.cursor = propsRef.current.shootMode ? 'crosshair' : hit ? 'pointer' : 'default'
    }

    const handleMouseLeave = () => {
      simRef.current.hoverTarget = null
      simRef.current.mouseWorld = null
      tooltipRef.current?.classList.remove('show')
    }

    const handleClick = (e: MouseEvent) => {
      const pt = screenToWorld(e.clientX, e.clientY)
      const hit = hitTest(pt.x, pt.y)
      const sim = simRef.current
      const { shootMode: armed, activeAmmo: ammo, room: curRoom } = propsRef.current

      if (armed) {
        const startX = sim.selfX
        const startY = sim.selfY - 56
        const targetPeer = hit?.kind === 'peer' ? hit.peer : null
        const targetFac = hit?.kind === 'facility' ? hit.fac : null
        const tx = targetPeer ? targetPeer.x : targetFac ? targetFac.x + targetFac.w / 2 : pt.x
        const ty = targetPeer ? targetPeer.y - 34 : targetFac ? targetFac.y + targetFac.h / 2 : pt.y

        sim.facing = computeFacing(tx - startX, ty - startY, sim.facing)
        sim.beams.push({
          x: startX,
          y: startY,
          startX,
          startY,
          tx,
          ty,
          progress: 0,
          ammo,
          targetId: targetPeer?.id ?? null,
          facId: targetFac?.id ?? null,
          emitLobby: true,
        })
        propsRef.current.onShotFired({ ammo, startX, startY, tx, ty, targetPeer, targetFac })
        return
      }

      if (hit?.kind === 'peer') {
        propsRef.current.onClickPeer(hit.peer)
        return
      }

      if (hit?.kind === 'facility') {
        if (hit.fac.kind === 'pond') {
          const cx = hit.fac.x + hit.fac.w / 2
          const cy = hit.fac.y + hit.fac.h / 2
          for (let k = 0; k < 14; k++) {
            const ang = (Math.PI * 2 * k) / 14
            const spd = 35 + Math.random() * 65
            sim.particles.push({
              x: cx,
              y: cy,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd * 0.6 - 28,
              gravity: 190,
              life: 0,
              maxLife: 0.55,
              size: 4,
              color: k % 2 === 0 ? '#38bdf8' : '#e0f2fe',
            })
          }
          sim.selfBubble = { text: '💧 Nice splash!', expiresAt: performance.now() + 2600 }
          propsRef.current.onSplashPond(hit.fac)
          return
        }
        propsRef.current.onClickFacility(hit.fac)
        return
      }

      const dest = resolvePointOutsideObstacles(pt.x, pt.y, curRoom)
      sim.targetX = dest.x
      sim.targetY = dest.y
      sim.facing = computeFacing(dest.x - sim.selfX, dest.y - sim.selfY, sim.facing)
      sim.walkRipple = { x: dest.x, y: dest.y, t: performance.now() }
      propsRef.current.onMoveSelf({ x: dest.x, y: dest.y, facing: sim.facing })
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const k = e.key.toLowerCase()
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        simRef.current.keysDown.add(k)
        if (k.startsWith('arrow')) e.preventDefault()
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      simRef.current.keysDown.delete(e.key.toLowerCase())
    }

    canvas.addEventListener('mousemove', handleMouseMove)
    canvas.addEventListener('mouseleave', handleMouseLeave)
    canvas.addEventListener('click', handleClick)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    let rafId = 0
    let lastTs = performance.now()
    let lastAmbient = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000)
      lastTs = now
      const timeSec = now / 1000
      const sim = simRef.current
      const { world: curWorld, room: curRoom, selfInfo: sInfo, narrowOverview: overview, shootMode: armed, activeAmmo: ammo } = propsRef.current

      // 1. Self Movement (keyboard slides cleanly against obstacles, or click-to-walk)
      let vx = 0
      let vy = 0
      if (sim.keysDown.has('a') || sim.keysDown.has('arrowleft')) vx -= 1
      if (sim.keysDown.has('d') || sim.keysDown.has('arrowright')) vx += 1
      if (sim.keysDown.has('w') || sim.keysDown.has('arrowup')) vy -= 1
      if (sim.keysDown.has('s') || sim.keysDown.has('arrowdown')) vy += 1

      let selfMoving = false
      if (vx !== 0 || vy !== 0) {
        const len = Math.hypot(vx, vy)
        const stepX = (vx / len) * 230 * dt
        const stepY = (vy / len) * 230 * dt
        sim.facing = computeFacing(vx, vy, sim.facing)
        const candX = clampToWalkable(sim.selfX + stepX, sim.selfY, curRoom)
        if (!hitsAnyObstacle(candX.x, candX.y, curRoom)) sim.selfX = candX.x
        const candY = clampToWalkable(sim.selfX, sim.selfY + stepY, curRoom)
        if (!hitsAnyObstacle(candY.x, candY.y, curRoom)) sim.selfY = candY.y
        sim.targetX = sim.selfX
        sim.targetY = sim.selfY
        sim.walkPhase += dt * 7.5
        selfMoving = true
        if (now - sim.lastSentMoveAt > 350) {
          sim.lastSentMoveAt = now
          propsRef.current.onMoveSelf({ x: sim.selfX, y: sim.selfY, facing: sim.facing })
        }
      } else {
        const dx = sim.targetX - sim.selfX
        const dy = sim.targetY - sim.selfY
        const dist = Math.hypot(dx, dy)
        if (dist > 2.5) {
          const step = Math.min(dist, 240 * dt)
          const nx = sim.selfX + (dx / dist) * step
          const ny = sim.selfY + (dy / dist) * step
          if (!hitsAnyObstacle(nx, ny, curRoom)) {
            sim.selfX = nx
            sim.selfY = ny
            sim.facing = computeFacing(dx, dy, sim.facing)
            sim.walkPhase += dt * 7.5
            selfMoving = true
          } else {
            sim.targetX = sim.selfX
            sim.targetY = sim.selfY
          }
        } else {
          sim.selfX = sim.targetX
          sim.selfY = sim.targetY
        }
      }

      // 2. Peer knockback physics + return walk + charred smoke
      for (const peer of sim.peers.values()) {
        if (peer.knock) {
          peer.knock.progress += dt / peer.knock.duration
          if (peer.knock.progress >= 1) {
            peer.x = peer.knock.tx
            peer.y = peer.knock.ty
            peer.knock = null
            for (let k = 0; k < 8; k++) {
              const ang = (Math.PI * 2 * k) / 8 + Math.random() * 0.4
              const spd = 35 + Math.random() * 45
              sim.particles.push({
                x: peer.x,
                y: peer.y - 12,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd * 0.5 - 24,
                gravity: 160,
                life: 0,
                maxLife: 0.42,
                size: 3.5,
                color: k % 2 === 0 ? '#7dd3fc' : '#e0f2fe',
              })
            }
          } else {
            const ease = 1 - Math.pow(1 - peer.knock.progress, 2)
            peer.x = peer.knock.startX + (peer.knock.tx - peer.knock.startX) * ease
            peer.y = peer.knock.startY + (peer.knock.ty - peer.knock.startY) * ease
            if (Math.random() < dt * 26) {
              sim.particles.push({
                x: peer.x + (Math.random() - 0.5) * 16,
                y: peer.y - 24 - Math.sin(peer.knock.progress * Math.PI) * 44,
                vx: (Math.random() - 0.5) * 28,
                vy: 12 + Math.random() * 24,
                gravity: 140,
                life: 0,
                maxLife: 0.35,
                size: 3,
                color: '#38bdf8',
              })
            }
          }
        } else if (peer.returnAt && now >= peer.returnAt) {
          const dx = peer.homeX - peer.x
          const dy = peer.homeY - peer.y
          const dist = Math.hypot(dx, dy)
          if (dist > 2.5) {
            const step = Math.min(dist, 130 * dt)
            peer.x += (dx / dist) * step
            peer.y += (dy / dist) * step
            peer.facing = computeFacing(dx, dy, peer.facing)
            peer.walkPhase += dt * 6.5
          } else {
            peer.x = peer.homeX
            peer.y = peer.homeY
            peer.facing = 'down'
            peer.returnAt = 0
          }
        }

        if (peer.charredUntil > now && Math.random() < dt * 9) {
          sim.particles.push({
            x: peer.x + (Math.random() - 0.5) * 20,
            y: peer.y - 64,
            vx: (Math.random() - 0.5) * 16,
            vy: -24 - Math.random() * 18,
            gravity: 0,
            life: 0,
            maxLife: 0.85,
            size: 4 + Math.random() * 4,
            color: Math.random() < 0.5 ? 'rgba(148, 163, 184, 0.72)' : 'rgba(71, 85, 105, 0.65)',
          })
        }
      }

      // 3. Elemental projectiles
      for (let i = sim.beams.length - 1; i >= 0; i--) {
        const b = sim.beams[i]
        b.progress += dt * (b.ammo.beamStyle === 'water' ? 3.8 : 4.2)
        b.x = b.startX + (b.tx - b.startX) * Math.min(1, b.progress)
        b.y = b.startY + (b.ty - b.startY) * Math.min(1, b.progress)

        if (b.ammo.beamStyle === 'fire' && Math.random() < dt * 45) {
          sim.particles.push({
            x: b.x + (Math.random() - 0.5) * 10,
            y: b.y + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 34,
            vy: -18 - Math.random() * 34,
            gravity: -12,
            life: 0,
            maxLife: 0.42,
            size: 3 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#fb923c' : '#fde047',
          })
        } else if (b.ammo.beamStyle === 'water' && Math.random() < dt * 50) {
          sim.particles.push({
            x: b.x + (Math.random() - 0.5) * 12,
            y: b.y + (Math.random() - 0.5) * 12,
            vx: (Math.random() - 0.5) * 40,
            vy: (Math.random() - 0.5) * 40 - 10,
            gravity: 160,
            life: 0,
            maxLife: 0.4,
            size: 2.5 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#38bdf8' : '#e0f2fe',
          })
        }

        if (b.progress >= 1) {
          sim.beams.splice(i, 1)
          const targetPeer = b.targetId ? sim.peers.get(b.targetId) ?? null : null
          const targetFac = b.facId ? curRoom.facilities.find((f) => f.id === b.facId) ?? null : null

          if (targetPeer && targetPeer.status === 'dnd') {
            sim.shields.push({ x: targetPeer.x, y: targetPeer.y - 34, t: now })
            targetPeer.bubble = { text: 'DND Shield 🛡️', expiresAt: now + 3200 }
            if (b.emitLobby) {
              propsRef.current.onShotImpact({ ammo: b.ammo, targetPeer, targetFac: null, deflected: true, extinguished: false })
            }
          } else if (b.ammo.effect === 'char') {
            for (let k = 0; k < 14; k++) {
              const ang = (Math.PI * 2 * k) / 14 + Math.random() * 0.3
              const spd = 40 + Math.random() * 65
              sim.particles.push({
                x: b.tx,
                y: b.ty,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 20,
                gravity: -18,
                life: 0,
                maxLife: 0.55,
                size: 4 + Math.random() * 4,
                color: k % 3 === 0 ? '#fde047' : k % 3 === 1 ? '#fb923c' : '#ef4444',
              })
            }
            if (targetPeer) {
              targetPeer.charredUntil = now + 4800
              targetPeer.bubble = { text: b.ammo.hitBubble, expiresAt: now + 3800 }
            }
            if (b.emitLobby) {
              propsRef.current.onShotImpact({ ammo: b.ammo, targetPeer, targetFac, deflected: false, extinguished: false })
            }
          } else if (b.ammo.effect === 'knockback') {
            for (let k = 0; k < 16; k++) {
              const ang = (Math.PI * 2 * k) / 16 + Math.random() * 0.35
              const spd = 45 + Math.random() * 80
              sim.particles.push({
                x: b.tx,
                y: b.ty,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd - 36,
                gravity: 210,
                life: 0,
                maxLife: 0.52,
                size: 3 + Math.random() * 3.5,
                color: k % 2 === 0 ? '#38bdf8' : '#e0f2fe',
              })
            }
            let wasCharred = false
            if (targetPeer) {
              wasCharred = targetPeer.charredUntil > now
              if (wasCharred) {
                targetPeer.charredUntil = 0
                for (let s = 0; s < 10; s++) {
                  sim.particles.push({
                    x: targetPeer.x + (Math.random() - 0.5) * 24,
                    y: targetPeer.y - 40,
                    vx: (Math.random() - 0.5) * 38,
                    vy: -35 - Math.random() * 35,
                    gravity: -10,
                    life: 0,
                    maxLife: 0.72,
                    size: 5 + Math.random() * 4,
                    color: 'rgba(248, 250, 252, 0.85)',
                  })
                }
                targetPeer.bubble = { text: b.ammo.extinguishBubble ?? '💨 Steamed clean!', expiresAt: now + 3800 }
              } else {
                targetPeer.bubble = { text: b.ammo.hitBubble, expiresAt: now + 3800 }
              }
              const kdx = targetPeer.x - b.startX
              const kdy = targetPeer.y - 34 - b.startY
              const klen = Math.hypot(kdx, kdy) || 1
              const dest = resolvePointOutsideObstacles(
                targetPeer.x + (kdx / klen) * 125,
                targetPeer.y + (kdy / klen) * 85,
                curRoom,
              )
              targetPeer.knock = {
                startX: targetPeer.x,
                startY: targetPeer.y,
                tx: dest.x,
                ty: dest.y,
                progress: 0,
                duration: 0.52,
                spinDir: kdx >= 0 ? 1 : -1,
              }
              targetPeer.returnAt = now + 2300
            }
            if (b.emitLobby) {
              propsRef.current.onShotImpact({ ammo: b.ammo, targetPeer, targetFac, deflected: false, extinguished: wasCharred })
            }
          } else {
            sim.sparks.push({ x: b.tx, y: b.ty, t: now, color: b.ammo.color })
            if (targetPeer) {
              targetPeer.bubble = { text: b.ammo.hitBubble, expiresAt: now + 3400 }
            }
            if (b.emitLobby) {
              propsRef.current.onShotImpact({ ammo: b.ammo, targetPeer, targetFac, deflected: false, extinguished: false })
            }
          }
        }
      }

      // 4. Particles
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const pt = sim.particles[i]
        pt.life += dt
        if (pt.life >= pt.maxLife) {
          sim.particles.splice(i, 1)
          continue
        }
        pt.x += pt.vx * dt
        pt.y += pt.vy * dt
        if (pt.gravity) pt.vy += pt.gravity * dt
      }

      // 5. Periodic ambient NPC speech bubble
      if (now - lastAmbient > 15000) {
        lastAmbient = now
        const chatty = Array.from(sim.peers.values()).filter(
          (p) => p.status !== 'dnd' && !p.knock && p.charredUntil <= now && p.idleLines.length > 0,
        )
        const pick = chatty[Math.floor(Math.random() * chatty.length)]
        if (pick) {
          const text = pick.idleLines[Math.floor(Math.random() * pick.idleLines.length)]
          pick.bubble = { text, expiresAt: now + 3800 }
        }
      }

      // 6. Render frame
      const rect = canvas.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const tw = Math.round(rect.width * dpr)
        const th = Math.round(rect.height * dpr)
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw
          canvas.height = th
        }

        const isNarrowView = rect.width <= 520
        if (!isNarrowView || overview) {
          const scale = Math.min(rect.width / curRoom.width, rect.height / curRoom.height)
          const viewW = rect.width / scale
          const viewH = rect.height / scale
          sim.camera.scale = scale
          sim.camera.x = -(viewW - curRoom.width) / 2
          sim.camera.y = -(viewH - curRoom.height) / 2
        } else {
          const scale = Math.max(0.68, Math.min(1.05, (rect.height / curRoom.height) * 0.92))
          const viewW = rect.width / scale
          const viewH = rect.height / scale
          const desiredX = Math.max(0, Math.min(Math.max(0, curRoom.width - viewW), sim.selfX - viewW / 2))
          const desiredY = Math.max(0, Math.min(Math.max(0, curRoom.height - viewH), sim.selfY - viewH * 0.56))
          sim.camera.scale = scale
          sim.camera.x += (desiredX - sim.camera.x) * Math.min(1, dt * 10)
          sim.camera.y += (desiredY - sim.camera.y) * Math.min(1, dt * 10)
        }

        ctx.save()
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, rect.width, rect.height)
        ctx.scale(sim.camera.scale, sim.camera.scale)
        ctx.translate(-sim.camera.x, -sim.camera.y)

        curWorld.renderer.drawBackdrop(ctx, curRoom, timeSec)

        for (const fac of curRoom.facilities) {
          const hovered = sim.hoverTarget?.kind === 'facility' && sim.hoverTarget.id === fac.id
          curWorld.renderer.drawFacility(ctx, fac, timeSec, hovered)
        }

        if (sim.walkRipple) {
          const age = (now - sim.walkRipple.t) / 550
          if (age < 1) {
            if (curWorld.renderer.drawGroundMarker) {
              curWorld.renderer.drawGroundMarker(ctx, sim.walkRipple.x, sim.walkRipple.y, age)
            } else {
              ctx.save()
              ctx.strokeStyle = `rgba(103, 232, 249, ${1 - age})`
              ctx.lineWidth = 3
              ctx.beginPath()
              ctx.ellipse(sim.walkRipple.x, sim.walkRipple.y, 10 + age * 26, 4 + age * 10, 0, 0, Math.PI * 2)
              ctx.stroke()
              ctx.restore()
            }
          } else {
            sim.walkRipple = null
          }
        }

        // Depth-sort all actors by Y coordinate
        const renderActors = [
          ...Array.from(sim.peers.values()).map((peer) => ({
            id: peer.id,
            name: peer.name,
            avatar: resolveAvatar(curWorld.manifest.avatars, peer.avatarId),
            x: peer.x,
            y: peer.y,
            facing: peer.facing,
            walkPhase: peer.walkPhase,
            moving: Boolean(!peer.knock && peer.returnAt && Math.hypot(peer.homeX - peer.x, peer.homeY - peer.y) > 2.5),
            status: peer.status,
            isSelf: false,
            isHovered: sim.hoverTarget?.kind === 'peer' && sim.hoverTarget.id === peer.id,
            charred: peer.charredUntil > now,
            knockZ: peer.knock ? Math.sin(peer.knock.progress * Math.PI) * 56 : 0,
            knockTilt: peer.knock ? Math.sin(peer.knock.progress * Math.PI) * peer.knock.spinDir * 0.45 : 0,
            bubble: peer.bubble && peer.bubble.expiresAt > now ? peer.bubble.text : undefined,
          })),
          {
            id: 'self',
            name: sInfo.name,
            avatar: resolveAvatar(curWorld.manifest.avatars, sInfo.avatarId),
            x: sim.selfX,
            y: sim.selfY,
            facing: sim.facing,
            walkPhase: sim.walkPhase,
            moving: selfMoving,
            status: sInfo.status,
            isSelf: true,
            isHovered: false,
            charred: sim.charredUntil > now,
            knockZ: 0,
            knockTilt: 0,
            bubble: sim.selfBubble && sim.selfBubble.expiresAt > now ? sim.selfBubble.text : undefined,
          },
        ].sort((a, b) => a.y - b.y)

        for (const actor of renderActors) {
          curWorld.renderer.drawActor(ctx, actor, timeSec)
        }

        for (const pt of sim.particles) {
          ctx.save()
          ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.maxLife)
          ctx.fillStyle = pt.color
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }

        for (const b of sim.beams) {
          ctx.save()
          if (b.ammo.beamStyle === 'fire') {
            ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)'
            ctx.lineWidth = 7
            ctx.beginPath()
            ctx.moveTo(b.startX, b.startY)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
            ctx.fillStyle = '#fb923c'
            ctx.shadowColor = '#ea580c'
            ctx.shadowBlur = 16
            ctx.beginPath()
            ctx.arc(b.x, b.y, 10, 0, Math.PI * 2)
            ctx.fill()
            ctx.fillStyle = '#fef08a'
            ctx.beginPath()
            ctx.arc(b.x, b.y, 5, 0, Math.PI * 2)
            ctx.fill()
          } else if (b.ammo.beamStyle === 'water') {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.68)'
            ctx.lineWidth = 10
            ctx.lineCap = 'round'
            ctx.beginPath()
            ctx.moveTo(b.startX, b.startY)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
            ctx.strokeStyle = 'rgba(224, 242, 254, 0.92)'
            ctx.lineWidth = 4
            ctx.stroke()
            ctx.fillStyle = '#7dd3fc'
            ctx.shadowColor = '#0ea5e9'
            ctx.shadowBlur = 14
            ctx.beginPath()
            ctx.arc(b.x, b.y, 9.5, 0, Math.PI * 2)
            ctx.fill()
          } else {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)'
            ctx.lineWidth = 4.5
            ctx.beginPath()
            ctx.moveTo(b.startX, b.startY)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
            ctx.fillStyle = '#fde047'
            ctx.shadowColor = '#22d3ee'
            ctx.shadowBlur = 14
            ctx.beginPath()
            ctx.arc(b.x, b.y, 8, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        }

        for (let i = sim.sparks.length - 1; i >= 0; i--) {
          const sp = sim.sparks[i]
          const age = (now - sp.t) / 420
          if (age >= 1) {
            sim.sparks.splice(i, 1)
            continue
          }
          ctx.save()
          ctx.strokeStyle = sp.color
          ctx.globalAlpha = 1 - age
          ctx.lineWidth = 2.5
          for (let k = 0; k < 8; k++) {
            const ang = (Math.PI * 2 * k) / 8 + age
            ctx.beginPath()
            ctx.moveTo(sp.x + Math.cos(ang) * (8 + age * 18), sp.y + Math.sin(ang) * (8 + age * 18))
            ctx.lineTo(sp.x + Math.cos(ang) * (18 + age * 26), sp.y + Math.sin(ang) * (18 + age * 26))
            ctx.stroke()
          }
          ctx.restore()
        }

        for (let i = sim.shields.length - 1; i >= 0; i--) {
          const sh = sim.shields[i]
          const age = (now - sh.t) / 550
          if (age >= 1) {
            sim.shields.splice(i, 1)
            continue
          }
          if (curWorld.renderer.drawShield) {
            curWorld.renderer.drawShield(ctx, sh.x, sh.y, age)
          } else {
            ctx.save()
            ctx.strokeStyle = `rgba(239, 68, 68, ${1 - age})`
            ctx.fillStyle = `rgba(239, 68, 68, ${(1 - age) * 0.24})`
            ctx.lineWidth = 3
            ctx.beginPath()
            ctx.arc(sh.x, sh.y, 40 + age * 10, 0, Math.PI * 2)
            ctx.fill()
            ctx.stroke()
            ctx.restore()
          }
        }

        if (armed && sim.mouseWorld) {
          const { x: mx, y: my } = sim.mouseWorld
          ctx.save()
          ctx.strokeStyle = ammo.color
          ctx.lineWidth = 2.5
          ctx.beginPath()
          ctx.arc(mx, my, 15, 0, Math.PI * 2)
          ctx.stroke()
          ctx.beginPath()
          ctx.moveTo(mx - 22, my)
          ctx.lineTo(mx - 9, my)
          ctx.moveTo(mx + 9, my)
          ctx.lineTo(mx + 22, my)
          ctx.moveTo(mx, my - 22)
          ctx.lineTo(mx, my - 9)
          ctx.moveTo(mx, my + 9)
          ctx.lineTo(mx, my + 22)
          ctx.stroke()
          ctx.restore()
        }

        ctx.restore()
      }

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      canvas.removeEventListener('mousemove', handleMouseMove)
      canvas.removeEventListener('mouseleave', handleMouseLeave)
      canvas.removeEventListener('click', handleClick)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [])

  return (
    <div ref={wrapRef} class="stage-wrap">
      <canvas ref={canvasRef} class="world-canvas" />
      <div ref={tooltipRef} class="hover-tooltip" />
    </div>
  )
}

export { WorldStage }
export type { PeerEntity, SelfState, ShotBroadcastInput }
