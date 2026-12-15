import Phaser from 'phaser'
import type { Dispose, GameRuntimeContext } from '@/kernel/sdk.ts'
import tomatoSceneUrl from '@/plugins/games/tomato-kingdom/assets/tomato-kingdom-scene.webp?url'
import npcTomatoSpriteUrl from '@/plugins/games/tomato-kingdom/assets/npc-tomato-sprite.webp?url'
import npcOwlScribeUrl from '@/plugins/games/tomato-kingdom/assets/npc-owl-scribe.webp?url'
import npcCoffeeSquirrelUrl from '@/plugins/games/tomato-kingdom/assets/npc-coffee-squirrel.webp?url'
import npcMushroomUrl from '@/plugins/games/tomato-kingdom/assets/npc-mushroom.webp?url'
import type {
  SeatedTeammate,
  SlackAlert,
  TomatoChannel,
  TomatoUiState,
} from '@/plugins/games/tomato-kingdom/channel.types.ts'
import {
  AVATAR_PALETTE,
  FINAL_PULSE_THRESHOLD_MS,
  STUMP_SEATS,
  TOMATO_CANVAS,
  TOMATO_TOWER_POS,
} from '@/plugins/games/tomato-kingdom/constants.ts'
import { createInitialTomatoState } from '@/plugins/games/tomato-kingdom/tomato-session.service.ts'
import { TomatoEffectsLayer } from './tomato-effects.helper.ts'
import { TomatoNpcCast } from './tomato-npcs.helper.ts'

const STATUS_BADGE: Readonly<Record<TomatoUiState['status'], string>> = {
  focus: '🔥',
  break: '☕',
  idle: '',
}

const TEXTURE_KEYS = {
  backdrop: 'tomato:backdrop',
  tomatoSprite: 'tomato:npc-sprite',
  owlScribe: 'tomato:npc-owl',
  coffeeSquirrel: 'tomato:npc-squirrel',
  mushroom: 'tomato:npc-mushroom',
} as const

interface StumpVisual {
  seatIndex: number
  x: number
  y: number
  hoverRing: Phaser.GameObjects.Graphics
  sitHint: Phaser.GameObjects.Container
  avatarContainer: Phaser.GameObjects.Container
  avatarBody: Phaser.GameObjects.Graphics
  nameTagBg: Phaser.GameObjects.Graphics
  nameTag: Phaser.GameObjects.Text
  statusBadge: Phaser.GameObjects.Text
  occupantUid: string | null
  occupantSignature: string
}

class TomatoScene extends Phaser.Scene {
  private readonly disposers: Dispose[] = []
  private readonly stumps: StumpVisual[] = []
  private readonly seenSlackIds = new Set<string>()

  private state: TomatoUiState = createInitialTomatoState()
  private progressGraphics: Phaser.GameObjects.Graphics | null = null
  private towerGlow: Phaser.GameObjects.Arc | null = null
  private effects: TomatoEffectsLayer | null = null
  private npcs: TomatoNpcCast | null = null
  private elapsed = 0

  constructor(
    private readonly runtime: GameRuntimeContext<TomatoChannel>,
    private readonly release: () => void,
  ) {
    super({ key: 'tomato-kingdom-scene' })
  }

  preload(): void {
    this.load.image(TEXTURE_KEYS.backdrop, tomatoSceneUrl)
    this.load.image(TEXTURE_KEYS.tomatoSprite, npcTomatoSpriteUrl)
    this.load.image(TEXTURE_KEYS.owlScribe, npcOwlScribeUrl)
    this.load.image(TEXTURE_KEYS.coffeeSquirrel, npcCoffeeSquirrelUrl)
    this.load.image(TEXTURE_KEYS.mushroom, npcMushroomUrl)
  }

  create(): void {
    this.add
      .image(TOMATO_CANVAS.width / 2, TOMATO_CANVAS.height / 2, TEXTURE_KEYS.backdrop)
      .setDisplaySize(TOMATO_CANVAS.width, TOMATO_CANVAS.height)
      .setDepth(0)

    this.towerGlow = this.add
      .circle(TOMATO_TOWER_POS.x, TOMATO_TOWER_POS.y, 134, 0xffd166, 0)
      .setDepth(6)
    this.progressGraphics = this.add.graphics().setDepth(16)
    this.effects = new TomatoEffectsLayer(this)
    this.createStumpDesks()
    this.npcs = new TomatoNpcCast(this, TEXTURE_KEYS, this.effects)

    this.disposers.push(
      this.runtime.channel.on('tomato:state', (next) => this.applyState(next)),
      this.runtime.channel.on('tomato:celebrate', ({ completedCount }) => {
        this.effects?.spawnCelebrationBurst(completedCount)
      }),
    )

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup())
    this.runtime.channel.emit('tomato:request-sync', {})
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.1, deltaMs / 1000)
    this.elapsed += dt
    this.updateTowerOverlays()
    this.effects?.update(this.elapsed, dt)
    this.npcs?.update(this.elapsed, dt, this.state.status)
    for (const stump of this.stumps) {
      if (!stump.occupantUid) continue
      const speed = this.state.status === 'focus' ? 7 : 2
      const amp = this.state.status === 'focus' ? 1.6 : 1.0
      stump.avatarContainer.setY(
        stump.y - 12 + Math.sin(this.elapsed * speed + stump.seatIndex) * amp,
      )
    }
  }

  private createStumpDesks(): void {
    for (const seat of STUMP_SEATS) {
      const hoverRing = this.add.graphics().setDepth(18).setVisible(false)
      hoverRing.lineStyle(2.5, 0xf6d57a, 0.92).strokeEllipse(seat.x, seat.y + 4, 86, 50)

      const hintBg = this.add.graphics()
      hintBg.fillStyle(0xfff8e6, 0.95).fillRoundedRect(-22, -11, 44, 22, 8)
      hintBg.lineStyle(1.5, 0xc9a975, 1).strokeRoundedRect(-22, -11, 44, 22, 8)
      const hintLabel = this.add
        .text(0, 0, 'Sit', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#4a3525',
        })
        .setOrigin(0.5)
      const sitHint = this.add
        .container(seat.x, seat.y - 26, [hintBg, hintLabel])
        .setDepth(28)
        .setVisible(false)

      const avatarBody = this.add.graphics()
      const nameTagBg = this.add.graphics()
      const nameTag = this.add
        .text(0, 26, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#4a3525',
        })
        .setOrigin(0.5)
      const statusBadge = this.add
        .text(0, -34, '', { fontFamily: 'system-ui, sans-serif', fontSize: '15px' })
        .setOrigin(0.5)
      const avatarContainer = this.add
        .container(seat.x, seat.y - 12, [avatarBody, nameTagBg, nameTag, statusBadge])
        .setDepth(26)
        .setVisible(false)

      const hitZone = this.add
        .zone(seat.x, seat.y, 90, 62)
        .setDepth(29)
        .setInteractive({ useHandCursor: true })

      const visual: StumpVisual = {
        seatIndex: seat.index,
        x: seat.x,
        y: seat.y,
        hoverRing,
        sitHint,
        avatarContainer,
        avatarBody,
        nameTagBg,
        nameTag,
        statusBadge,
        occupantUid: null,
        occupantSignature: '',
      }

      hitZone.on('pointerover', () => {
        if (visual.occupantUid === null) {
          hoverRing.setVisible(true)
          sitHint.setVisible(true)
        }
      })
      hitZone.on('pointerout', () => {
        hoverRing.setVisible(false)
        sitHint.setVisible(false)
      })
      hitZone.on('pointerdown', () => {
        if (visual.occupantUid === null || visual.occupantUid === this.runtime.me.uid) {
          this.runtime.channel.emit('tomato:claim-seat', { seatIndex: seat.index })
        }
      })

      this.stumps.push(visual)
    }
  }

  private applyState(next: TomatoUiState): void {
    this.state = next
    const bySeat = new Map<number, SeatedTeammate>()
    for (const occupant of next.seated) bySeat.set(occupant.seatIndex, occupant)

    for (const stump of this.stumps) {
      const occupant = bySeat.get(stump.seatIndex) ?? null
      if (!occupant) {
        stump.occupantUid = null
        stump.occupantSignature = ''
        stump.avatarContainer.setVisible(false)
        continue
      }
      stump.hoverRing.setVisible(false)
      stump.sitHint.setVisible(false)
      const signature = `${occupant.uid}|${occupant.displayName}|${occupant.tint ?? ''}|${next.status}`
      if (stump.occupantSignature !== signature) {
        stump.occupantUid = occupant.uid
        stump.occupantSignature = signature
        this.renderSeatedAvatar(stump, occupant, next.status)
      }
      stump.avatarContainer.setVisible(true)
    }

    for (const alert of next.slackAlerts) this.handleSlackAlert(alert)
  }

  private renderSeatedAvatar(
    stump: StumpVisual,
    occupant: SeatedTeammate,
    status: TomatoUiState['status'],
  ): void {
    let hash = 0
    for (let i = 0; i < occupant.uid.length; i += 1) {
      hash = (hash * 31 + occupant.uid.charCodeAt(i)) >>> 0
    }
    const cleanTint = occupant.tint?.trim()
    const color =
      cleanTint && /^#[0-9a-fA-F]{6}$/.test(cleanTint)
        ? Number.parseInt(cleanTint.slice(1), 16)
        : AVATAR_PALETTE[hash % AVATAR_PALETTE.length]

    const g = stump.avatarBody
    g.clear()
    g.fillStyle(0x3b281a, 0.28).fillEllipse(0, 14, 34, 11)
    g.fillStyle(color, 1).fillRoundedRect(-12, -2, 24, 17, 7)
    g.lineStyle(2, 0x4a3525, 1).strokeRoundedRect(-12, -2, 24, 17, 7)
    g.fillStyle(0xffe4c4, 1).fillCircle(0, -11, 11)
    g.lineStyle(2, 0x4a3525, 1).strokeCircle(0, -11, 11)
    g.fillStyle(0x4a3525, 1).fillCircle(-3.5, -11.5, 1.5).fillCircle(3.5, -11.5, 1.5)
    g.fillStyle(0xe89c8a, 0.55).fillCircle(-6.5, -9, 2).fillCircle(6.5, -9, 2)

    const rawLabel = occupant.isSelf ? `${occupant.displayName} (you)` : occupant.displayName
    stump.nameTag.setText(rawLabel.length <= 14 ? rawLabel : `${rawLabel.slice(0, 13)}…`)
    const padW = stump.nameTag.width + 12
    stump.nameTagBg.clear()
    stump.nameTagBg.fillStyle(0xfff8e6, 0.94).fillRoundedRect(-padW / 2, 17, padW, 18, 7)
    stump.nameTagBg.lineStyle(1.2, 0xc9a975, 1).strokeRoundedRect(-padW / 2, 17, padW, 18, 7)
    stump.statusBadge.setText(STATUS_BADGE[status])
  }

  private handleSlackAlert(alert: SlackAlert): void {
    if (this.seenSlackIds.has(alert.id)) return
    this.seenSlackIds.add(alert.id)
    const seat = STUMP_SEATS[alert.seatIndex] ?? STUMP_SEATS[0]
    this.effects?.spawnBubble(seat.x, seat.y - 44, `${alert.displayName} snuck out! 👀`, 4.4)
  }

  private updateTowerOverlays(): void {
    const progressGfx = this.progressGraphics
    if (!progressGfx) return
    progressGfx.clear()
    this.updateTowerGlow()
    if (this.state.status === 'idle' || this.state.durationMs <= 0) return

    const ratio = Phaser.Math.Clamp(this.state.remainingMs / this.state.durationMs, 0, 1)
    const startAngle = -Math.PI / 2
    progressGfx
      .lineStyle(6, 0x4a3525, 0.28)
      .strokeCircle(TOMATO_TOWER_POS.x, TOMATO_TOWER_POS.y, 140)
    progressGfx
      .lineStyle(5, this.state.status === 'focus' ? 0xf6c95e : 0x7bc47f, 0.94)
      .beginPath()
      .arc(
        TOMATO_TOWER_POS.x,
        TOMATO_TOWER_POS.y,
        140,
        startAngle,
        startAngle + Math.PI * 2 * ratio,
      )
      .strokePath()
  }

  private updateTowerGlow(): void {
    if (!this.towerGlow) return
    if (this.state.status === 'focus') {
      const isFinalPulse =
        this.state.remainingMs > 0 && this.state.remainingMs <= FINAL_PULSE_THRESHOLD_MS
      const pulse = isFinalPulse
        ? 0.12 + Math.sin(this.elapsed * 5.2) * 0.08
        : 0.07 + Math.sin(this.elapsed * 2.0) * 0.03
      this.towerGlow.setFillStyle(0xffc966, pulse)
      return
    }
    if (this.state.status === 'break') {
      this.towerGlow.setFillStyle(0x88c984, 0.08 + Math.sin(this.elapsed * 1.6) * 0.03)
      return
    }
    this.towerGlow.setFillStyle(0xffd166, 0)
  }

  private cleanup(): void {
    this.disposers.splice(0).forEach((dispose) => dispose())
    this.effects?.destroy()
    this.release()
  }
}

export { TomatoScene }
