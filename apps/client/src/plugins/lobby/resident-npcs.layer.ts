import type Phaser from 'phaser'
import { createElement } from 'react'
import type { LobbyEntity, MotionState, TilePoint, WorldMap } from '@/engine/types.ts'
import { entityPlacement, LOBBY_LAYOUT } from '@/engine/scenes/lobby-layout.helper.ts'
import type { InterestChange } from '@/engine/interest.helper.ts'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { LobbyService } from './lobby.service.ts'
import { RESIDENT_NPCS, RESIDENT_RULES, type ResidentNpc } from './resident-npcs.catalog.ts'
import { residentLabelX, residentMotion, residentPatrol } from './resident-patrol.helper.ts'
import { ResidentNpcDialog } from './ResidentNpcDialog.tsx'
import { ResidentAvatars } from './resident-avatars.layer.ts'

interface ResidentView {
  resident: ResidentNpc
  path: ReturnType<typeof residentPatrol>
  frame: Phaser.GameObjects.Graphics
  tag: Phaser.GameObjects.Text
  speech: Phaser.GameObjects.Text
  motion: MotionState | null
  pausedAt: number | null
  delayMs: number
  bubble: { text: string; until: number } | null
}

class ResidentNpcs {
  private readonly views: ResidentView[]
  private talkingId: string | null = null
  private readonly avatars: ResidentAvatars

  constructor(
    scene: Phaser.Scene,
    world: WorldMap,
    private readonly tileSize: number,
    private readonly ctx: KernelContext,
    private readonly lobby: LobbyService,
  ) {
    this.avatars = new ResidentAvatars(scene, tileSize, ctx)
    this.views = RESIDENT_NPCS.map((resident) => ({
      resident,
      path: residentPatrol(world, resident.route),
      frame: scene.add.graphics(),
      tag: scene.add
        .text(0, 0, `NPC · ${resident.nickname ?? resident.name}`, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '13px',
          color: `#${resident.color.toString(16)}`,
          backgroundColor: '#171e31',
          padding: { x: 7, y: 4 },
        })
        .setOrigin(0.5, 1)
        .setResolution(2),
      speech: scene.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '13px',
          color: '#ffffff',
          backgroundColor: '#171e31',
          padding: { x: 8, y: 5 },
          wordWrap: { width: 210 },
          align: 'center',
        })
        .setOrigin(0.5, 1)
        .setResolution(2)
        .setVisible(false),
      motion: null,
      pausedAt: null,
      delayMs: 0,
      bubble: null,
    }))
  }

  update(now: number): void {
    const chatting = this.ctx.host.getState().modal?.id === RESIDENT_RULES.modalId
    const team = this.ctx.team.get()
    const { motion } = this.lobby.get()
    const player = motion && entityPlacement({ x: motion.px, y: motion.py }, this.tileSize)
    const entities: LobbyEntity[] = this.views.flatMap((view, index) => {
      const paused = chatting && this.talkingId === view.resident.id
      this.move(view, now, index, paused)
      this.draw(view, now, player)
      if (!view.motion) return []
      const member = team.find((person) => person.displayName === view.resident.name)
      return [
        {
          id: view.resident.id,
          spec: member?.avatar ?? view.resident.avatar,
          appearanceRef: member?.appearanceRef,
          motion: view.motion,
        },
      ]
    })
    this.avatars.sync(entities)
  }

  private move(view: ResidentView, now: number, index: number, paused: boolean): void {
    if (paused && view.pausedAt === null) view.pausedAt = now
    if (!paused && view.pausedAt !== null) {
      view.delayMs += now - view.pausedAt
      view.pausedAt = null
    }
    const motion = residentMotion(view.path, (view.pausedAt ?? now) - view.delayMs + index * 3300)
    view.motion = motion && { ...motion, moving: motion.moving && !paused }
  }

  static playerInterest(change: InterestChange<string>): InterestChange<string> {
    const isPlayer = (id: string) => !id.startsWith(RESIDENT_RULES.prefix)
    return {
      inView: new Set([...change.inView].filter(isPlayer)),
      entered: change.entered.filter(isPlayer),
      left: change.left.filter(isPlayer),
    }
  }

  private draw(view: ResidentView, now: number, player: TilePoint | null): void {
    const { motion, frame, tag, speech, resident } = view
    frame.clear().setVisible(Boolean(motion))
    tag.setVisible(Boolean(motion))
    speech.setVisible(Boolean(motion && view.bubble && view.bubble.until > now))
    if (!motion) return
    const point = entityPlacement({ x: motion.px, y: motion.py }, this.tileSize)
    const width = this.tileSize * 1.15
    const height = this.tileSize * 1.65
    frame.setPosition(point.x, point.y).setDepth(point.depth + 0.002)
    frame.lineStyle(2.5, resident.color, 0.95)
    frame.strokeRoundedRect(-width / 2, -height, width, height, 8)
    const { width: viewport, zoom } = tag.scene.cameras.main
    const scale = 1 / zoom
    const available = viewport / 2 - (width * zoom) / 2 - 8
    tag.setScale(scale * Math.min(1, Math.max(0.85, available / tag.width)))
    const y = point.y - height - 5 * scale
    const label = { x: point.x, y, width: tag.displayWidth, height: tag.displayHeight }
    const x = residentLabelX(label, player, this.tileSize, tag.x)
    tag.setPosition(x, y).setDepth(LOBBY_LAYOUT.depth.nameTags + motion.py)
    if (speech.visible && view.bubble) {
      speech
        .setText(view.bubble.text)
        .setScale(scale)
        .setPosition(point.x, tag.y - tag.displayHeight - 6 * scale)
        .setDepth(LOBBY_LAYOUT.depth.bubbles + motion.py)
    }
  }

  talkAt(point: TilePoint): boolean {
    const view = this.views.find(
      ({ motion }) =>
        motion && Math.hypot(motion.px - point.x, motion.py - point.y) <= RESIDENT_RULES.hitRadius,
    )
    if (!view) return false
    return this.talk(view)
  }

  talkNearby(): boolean {
    const player = this.lobby.get().motion
    if (!player) return false
    const nearby = this.views.filter(
      ({ motion }) =>
        motion &&
        Math.hypot(motion.px - player.px, motion.py - player.py) <= RESIDENT_RULES.talkRadius,
    )
    nearby.sort(
      (a, b) =>
        Math.hypot(a.motion!.px - player.px, a.motion!.py - player.py) -
        Math.hypot(b.motion!.px - player.px, b.motion!.py - player.py),
    )
    return nearby[0] ? this.talk(nearby[0]) : false
  }

  private talk(view: ResidentView): boolean {
    if (this.lobby.inputBlocked || this.lobby.get().frozen) return true
    this.lobby.leaveInteraction()
    this.lobby.selectProjectile(null)
    this.talkingId = view.resident.id
    const isSelf = this.ctx.session.get()?.me.displayName === view.resident.name
    this.ctx.host.openModal({
      id: RESIDENT_RULES.modalId,
      title: `${view.resident.nickname ?? view.resident.name} · NPC`,
      Component: () =>
        createElement(ResidentNpcDialog, {
          resident: view.resident,
          isSelf,
          respond: (text: string) => {
            const now = this.ctx.session.get()?.presence.now() ?? 0
            view.bubble = { text, until: now + RESIDENT_RULES.bubbleMs }
          },
        }),
    })
    return true
  }

  positions(): string {
    return JSON.stringify(
      this.views.flatMap(({ resident, motion }) =>
        motion
          ? [
              {
                id: resident.id,
                name: resident.name,
                x: motion.px,
                y: motion.py,
              },
            ]
          : [],
      ),
    )
  }

  destroy(): void {
    if (this.ctx.host.getState().modal?.id === RESIDENT_RULES.modalId) this.ctx.host.closeModal()
    this.avatars.destroy()
    for (const view of this.views) {
      view.frame.destroy()
      view.tag.destroy()
      view.speech.destroy()
    }
  }
}

export { ResidentNpcs }
