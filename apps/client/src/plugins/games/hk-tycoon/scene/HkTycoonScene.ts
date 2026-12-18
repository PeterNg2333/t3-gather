import Phaser from 'phaser'
import type { Dispose } from '@/kernel/sdk.ts'
import { HK_TYCOON_ASSETS, PIECE_ASSET_URLS } from '../assets.manifest.ts'
import { BOARD_SIZE, HK_TYCOON_CANVAS } from '../model/constants.ts'
import type { GameState, PieceId, PlayerState } from '../model/game.dto.ts'
import { readHkLocale, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'
import { activePlayerOf } from '../model/turn.reducer.ts'
import { AvatarTextureCache } from './avatar-texture.helper.ts'
import {
  CENTER_DIORAMA_POS,
  TILE_GEOMETRIES,
  facingForTile,
  playerSlotOffset,
} from './board-layout.helper.ts'
import { BoardRenderer } from './board-renderer.helper.ts'
import { CenterDiceControl } from './dice-center.helper.ts'

const pieceTextureKey = (piece: Exclude<PieceId, 'avatar'>): string => `hk:piece:${piece}`

interface PieceVisual {
  readonly container: Phaser.GameObjects.Container
  readonly ring: Phaser.GameObjects.Graphics
  readonly sprite: Phaser.GameObjects.Image
  tilePos: number
  hopping: boolean
}

interface RainDrop {
  x: number
  y: number
  len: number
  speed: number
}

class HkTycoonScene extends Phaser.Scene {
  private readonly disposers: Dispose[] = []
  private readonly pieces = new Map<string, PieceVisual>()
  private readonly rainDrops: RainDrop[] = Array.from({ length: 48 }, (_, i) => ({
    x: ((i * 73) % HK_TYCOON_CANVAS.width) + 20,
    y: (i * 59) % HK_TYCOON_CANVAS.height,
    len: 14 + (i % 10),
    speed: 0.45 + (i % 5) * 0.08,
  }))
  private board: BoardRenderer | null = null
  private dice: CenterDiceControl | null = null
  private avatars: AvatarTextureCache | null = null
  private weatherLayer: Phaser.GameObjects.Graphics | null = null
  private state: GameState | null = null
  private selectedTileId: number | null = null
  private lastRollRevision = -1
  private locale: HkTycoonLocale = readHkLocale()
  private elapsed = 0

  constructor(
    private readonly runtime: HkTycoonRuntime,
    private readonly release: () => void,
  ) {
    super({ key: 'hk-tycoon-scene' })
  }

  preload(): void {
    this.load.image('hk:centerpiece', HK_TYCOON_ASSETS.centerpiece)
    this.load.image('hk:house', HK_TYCOON_ASSETS.house)
    this.load.image('hk:hotel', HK_TYCOON_ASSETS.hotel)
    this.load.image('hk:mtr', HK_TYCOON_ASSETS.mtr)
    this.load.image('hk:t3hq', HK_TYCOON_ASSETS.t3hq)
    for (const [piece, url] of Object.entries(PIECE_ASSET_URLS)) {
      this.load.image(pieceTextureKey(piece as Exclude<PieceId, 'avatar'>), url)
    }
  }

  create(): void {
    this.drawTableBackdrop()
    this.board = new BoardRenderer(this, (tileId) => {
      if (this.state?.status !== 'playing') return
      this.selectedTileId = this.selectedTileId === tileId ? null : tileId
      this.runtime.channel.emit('tile:selected', { tileId: this.selectedTileId })
      this.board?.renderDynamic(this.state, this.selectedTileId)
    })
    this.board.buildStaticBoard(this.locale)

    const diorama = this.add
      .image(CENTER_DIORAMA_POS.x, CENTER_DIORAMA_POS.y, 'hk:centerpiece')
      .setDepth(6)
    const scale = CENTER_DIORAMA_POS.maxWidth / Math.max(1, diorama.width)
    diorama.setScale(scale)

    this.dice = new CenterDiceControl(this, () => {
      this.runtime.channel.emit('dice:clicked', { at: this.runtime.now() })
    })
    this.avatars = new AvatarTextureCache(this, this.runtime, () => this.syncPieces())
    this.weatherLayer = this.add.graphics().setDepth(35)

    this.disposers.push(
      this.runtime.channel.on('state:changed', (next) => this.handleState(next)),
      this.runtime.channel.on('tile:selected', ({ tileId }) => {
        this.selectedTileId = tileId
        this.board?.renderDynamic(this.state, this.selectedTileId)
      }),
      this.runtime.channel.on('locale:changed', ({ locale }) => {
        this.locale = locale
        this.board?.updateLocale(locale)
      }),
    )

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup())
    this.runtime.channel.emit('state:request-sync', {})
  }

  override update(_time: number, delta: number): void {
    this.elapsed += delta
    this.dice?.tick(delta)
    this.animateActivePieceBob()
    this.renderWeather(delta)
  }

  private drawTableBackdrop(): void {
    const g = this.add.graphics().setDepth(0)
    g.fillStyle(0x0f1c22, 1)
    g.fillRect(0, 0, HK_TYCOON_CANVAS.width, HK_TYCOON_CANVAS.height)
    g.fillStyle(0x1b343b, 0.45)
    g.fillCircle(HK_TYCOON_CANVAS.width / 2, HK_TYCOON_CANVAS.height / 2, 460)
  }

  private handleState(next: GameState | null): void {
    this.state = next
    this.board?.renderDynamic(next, this.selectedTileId)
    const active = next ? activePlayerOf(next) : null
    const canRoll = Boolean(
      next &&
      next.status === 'playing' &&
      next.phase === 'roll' &&
      active &&
      !active.isBot &&
      active.uid === this.runtime.me.uid,
    )
    this.dice?.render(next?.lastRoll ?? null, canRoll)
    if (next?.lastRoll && next.revision !== this.lastRollRevision) {
      this.lastRollRevision = next.revision
      this.dice?.playRollBounce(next.lastRoll)
    }
    this.syncPieces()
  }

  private syncPieces(): void {
    const state = this.state
    if (!state) {
      for (const visual of this.pieces.values()) visual.container.destroy()
      this.pieces.clear()
      return
    }
    const activeUids = new Set(state.players.filter((player) => !player.bankrupt).map((p) => p.uid))
    for (const [uid, visual] of this.pieces) {
      if (!activeUids.has(uid)) {
        visual.container.destroy()
        this.pieces.delete(uid)
      }
    }
    for (const player of state.players) {
      if (player.bankrupt) continue
      if (player.piece === 'avatar') {
        this.avatars?.ensurePlayerAvatars(player.uid, player.avatar)
      }
      const sameTile = state.players.filter((p) => !p.bankrupt && p.pos === player.pos)
      const slotIndex = sameTile.findIndex((p) => p.uid === player.uid)
      const offset = playerSlotOffset(slotIndex, sameTile.length)
      const visual = this.ensurePieceVisual(player)
      this.applyPieceTexture(visual, player, player.pos)
      const targetGeo = TILE_GEOMETRIES[player.pos]
      if (!targetGeo) continue
      if (visual.tilePos !== player.pos && !visual.hopping) {
        this.hopPiece(visual, player, visual.tilePos, player.pos, offset.dx, offset.dy)
      } else if (!visual.hopping) {
        visual.container.setPosition(targetGeo.cx + offset.dx, targetGeo.cy + offset.dy)
      }
    }
  }

  private ensurePieceVisual(player: PlayerState): PieceVisual {
    const existing = this.pieces.get(player.uid)
    if (existing) return existing
    const geo = TILE_GEOMETRIES[player.pos] ?? TILE_GEOMETRIES[0]
    const container = this.add.container(geo.cx, geo.cy).setDepth(26)
    const ring = this.add.graphics()
    ring.fillStyle(0x0f172a, 0.35)
    ring.fillEllipse(0, 12, 26, 10)
    ring.lineStyle(2, Number.parseInt(player.color.replace('#', ''), 16), 1)
    ring.strokeEllipse(0, 12, 26, 10)
    const fallbackKey = pieceTextureKey('taxi')
    const sprite = this.add.image(0, -2, fallbackKey).setDisplaySize(32, 32)
    container.add([ring, sprite])
    const visual: PieceVisual = { container, ring, sprite, tilePos: player.pos, hopping: false }
    this.pieces.set(player.uid, visual)
    return visual
  }

  private applyPieceTexture(visual: PieceVisual, player: PlayerState, tileId: number): void {
    const facing = facingForTile(tileId)
    if (player.piece === 'avatar') {
      const key = this.avatars?.resolveKey(player.uid, facing)
      if (key && visual.sprite.texture.key !== key) {
        visual.sprite.setTexture(key)
      }
      visual.sprite.setDisplaySize(30, 38)
      return
    }
    const key = pieceTextureKey(player.piece)
    if (visual.sprite.texture.key !== key && this.textures.exists(key)) {
      visual.sprite.setTexture(key)
    }
    visual.sprite.setDisplaySize(32, 32)
  }

  private hopPiece(
    visual: PieceVisual,
    player: PlayerState,
    fromTile: number,
    toTile: number,
    endDx: number,
    endDy: number,
  ): void {
    const forwardDist = (toTile - fromTile + BOARD_SIZE) % BOARD_SIZE
    const steps = forwardDist > 0 && forwardDist <= 14 ? forwardDist : 1
    visual.hopping = true
    const runStep = (stepIndex: number, currentTile: number): void => {
      if (!this.sys || !this.sys.isActive()) return
      const nextTile = steps === 1 ? toTile : (currentTile + 1) % BOARD_SIZE
      const geo = TILE_GEOMETRIES[nextTile]
      if (!geo) {
        visual.tilePos = toTile
        visual.hopping = false
        return
      }
      this.applyPieceTexture(visual, player, nextTile)
      const isLast = stepIndex + 1 >= steps
      const destX = geo.cx + (isLast ? endDx : 0)
      const destY = geo.cy + (isLast ? endDy : 0)
      this.tweens.add({
        targets: visual.container,
        x: destX,
        y: destY,
        duration: 125,
        ease: 'Quad.easeOut',
        onComplete: () => {
          visual.tilePos = nextTile
          if (isLast) {
            visual.hopping = false
          } else {
            runStep(stepIndex + 1, nextTile)
          }
        },
      })
      this.tweens.add({
        targets: visual.sprite,
        y: -16,
        duration: 62,
        yoyo: true,
        ease: 'Sine.easeOut',
      })
    }
    runStep(0, fromTile)
  }

  private animateActivePieceBob(): void {
    if (!this.state || this.state.status !== 'playing') return
    const active = activePlayerOf(this.state)
    if (!active) return
    const visual = this.pieces.get(active.uid)
    if (!visual || visual.hopping) return
    visual.sprite.setY(-2 - Math.abs(Math.sin(this.elapsed * 0.005)) * 4)
  }

  private renderWeather(deltaMs: number): void {
    const g = this.weatherLayer
    if (!g) return
    g.clear()
    if (!this.state || this.state.weather !== 'typhoon8') return
    g.fillStyle(0x0b1f2e, 0.24)
    g.fillRect(0, 0, HK_TYCOON_CANVAS.width, HK_TYCOON_CANVAS.height)
    g.lineStyle(1.4, 0xbae6fd, 0.55)
    for (const drop of this.rainDrops) {
      drop.x -= drop.speed * deltaMs * 0.45
      drop.y += drop.speed * deltaMs
      if (drop.y > HK_TYCOON_CANVAS.height) {
        drop.y = -12
        drop.x = (drop.x + HK_TYCOON_CANVAS.width + 120) % (HK_TYCOON_CANVAS.width + 120)
      }
      g.lineBetween(drop.x, drop.y, drop.x - drop.len * 0.45, drop.y + drop.len)
    }
  }

  private cleanup(): void {
    for (const stop of this.disposers) stop()
    this.disposers.length = 0
    this.avatars?.dispose()
    this.pieces.clear()
    this.release()
  }
}

export { HkTycoonScene }
