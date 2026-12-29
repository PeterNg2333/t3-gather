import Phaser from 'phaser'
import type { Dispose } from '@/kernel/sdk.ts'
import { computeCashDeltas } from '../model/activity.helper.ts'
import { BOARD_SIZE, HK_TYCOON_CANVAS } from '../model/constants.ts'
import {
  boardThemeOf,
  type BoardThemeId,
  type GameState,
  type PieceId,
  type PlayerState,
} from '../model/game.dto.ts'
import { formatCash, readHkLocale, type HkTycoonLocale } from '../model/locale.helper.ts'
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
import { BOARD_TEXT_COLORS, paletteForTheme } from './board-theme.catalog.ts'
import { drawTableBackdrop } from './board-tile.helper.ts'
import { CenterDiceControl } from './dice-center.helper.ts'
import { registerPixelTextures } from './pixel-art.helper.ts'

const pieceTextureKey = (piece: Exclude<PieceId, 'avatar'>): string => `hk:piece:${piece}`

interface PieceVisual {
  readonly container: Phaser.GameObjects.Container
  readonly halo: Phaser.GameObjects.Graphics
  readonly ring: Phaser.GameObjects.Graphics
  readonly sprite: Phaser.GameObjects.Image
  readonly tag: Phaser.GameObjects.Text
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
    len: 6 + (i % 5),
    speed: 0.45 + (i % 5) * 0.08,
  }))
  private backdropGraphics: Phaser.GameObjects.Graphics | null = null
  private centerpieceImage: Phaser.GameObjects.Image | null = null
  private board: BoardRenderer | null = null
  private dice: CenterDiceControl | null = null
  private avatars: AvatarTextureCache | null = null
  private weatherLayer: Phaser.GameObjects.Graphics | null = null
  private state: GameState | null = null
  private prevState: GameState | null = null
  private selectedTileId: number | null = null
  private lastRollRevision = -1
  private locale: HkTycoonLocale = readHkLocale()
  private theme: BoardThemeId = 'avengers'
  private elapsed = 0

  constructor(
    private readonly runtime: HkTycoonRuntime,
    private readonly release: () => void,
  ) {
    super({ key: 'hk-tycoon-scene' })
  }

  create(): void {
    registerPixelTextures(this)
    this.backdropGraphics = this.add.graphics().setDepth(0)
    drawTableBackdrop(this.backdropGraphics, this.theme)
    this.board = new BoardRenderer(this, (tileId) => {
      if (this.state?.status !== 'playing') return
      this.selectedTileId = this.selectedTileId === tileId ? null : tileId
      this.runtime.channel.emit('tile:selected', { tileId: this.selectedTileId })
      this.board?.renderDynamic(this.state, this.selectedTileId, this.runtime.me.uid)
    })
    this.board.buildStaticBoard(this.locale, this.theme)

    this.centerpieceImage = this.add
      .image(CENTER_DIORAMA_POS.x, CENTER_DIORAMA_POS.y, 'hk:avengers-centerpiece')
      .setDisplaySize(288, 192)
      .setDepth(6)

    this.dice = new CenterDiceControl(this, () => {
      this.runtime.channel.emit('dice:clicked', { at: this.runtime.now() })
    })
    this.dice.setLocale(this.locale)
    this.dice.setTheme(this.theme)
    this.avatars = new AvatarTextureCache(this, this.runtime, () => this.syncPieces())
    this.weatherLayer = this.add.graphics().setDepth(35)

    this.disposers.push(
      this.runtime.teammates.subscribe(() => this.syncPieces()),
      this.runtime.channel.on('state:changed', (next) => this.handleState(next)),
      this.runtime.channel.on('tile:selected', ({ tileId }) => {
        this.selectedTileId = tileId
        this.board?.renderDynamic(this.state, this.selectedTileId, this.runtime.me.uid)
      }),
      this.runtime.channel.on('locale:changed', ({ locale }) => {
        this.locale = locale
        this.board?.updateLocale(locale)
        this.dice?.setLocale(locale)
      }),
    )

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup())
    this.runtime.channel.emit('state:request-sync', {})
  }

  override update(_time: number, delta: number): void {
    this.elapsed += delta
    this.dice?.tick(delta)
    this.animateActivePiece()
    this.renderWeather(delta)
  }

  private applyTheme(nextTheme: BoardThemeId): void {
    if (this.theme === nextTheme) return
    this.theme = nextTheme
    if (this.backdropGraphics) drawTableBackdrop(this.backdropGraphics, nextTheme)
    this.board?.setTheme(nextTheme, this.locale)
    this.dice?.setTheme(nextTheme)
    const centerKey = nextTheme === 'avengers' ? 'hk:avengers-centerpiece' : 'hk:centerpiece'
    if (this.centerpieceImage && this.textures.exists(centerKey)) {
      this.centerpieceImage.setTexture(centerKey).setDisplaySize(288, 192)
    }
  }

  private spawnCashPopups(prev: GameState | null, next: GameState): void {
    const deltas = computeCashDeltas(prev, next)
    for (const event of deltas) {
      const geo = TILE_GEOMETRIES[event.tilePos]
      if (!geo) continue
      const label = `${event.delta > 0 ? '+' : ''}${formatCash(event.delta)}`
      const color = event.delta > 0 ? BOARD_TEXT_COLORS.positive : BOARD_TEXT_COLORS.negative
      const popup = this.add
        .text(geo.cx, geo.cy - 28, label, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color,
          stroke: '#fffdf7',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(32)
      this.tweens.add({
        targets: popup,
        y: geo.cy - 68,
        alpha: 0,
        duration: 1250,
        ease: 'Cubic.easeOut',
        onComplete: () => popup.destroy(),
      })
    }
  }

  private handleState(next: GameState | null): void {
    const prev = this.prevState
    this.state = next
    this.prevState = next
    if (next) this.applyTheme(boardThemeOf(next))
    this.board?.renderDynamic(next, this.selectedTileId, this.runtime.me.uid)
    const active = next ? activePlayerOf(next) : null
    const canRoll = Boolean(
      next &&
      next.status === 'playing' &&
      next.phase === 'roll' &&
      active &&
      !active.isBot &&
      active.uid === this.runtime.me.uid,
    )
    this.dice?.render(next?.lastRoll ?? null, canRoll, this.locale)
    if (next?.lastRoll && next.revision !== this.lastRollRevision) {
      this.lastRollRevision = next.revision
      this.dice?.playRollBounce(next.lastRoll)
    }
    if (next) this.spawnCashPopups(prev, next)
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
    const activePlayer = state.status === 'playing' ? activePlayerOf(state) : null
    for (const player of state.players) {
      if (player.bankrupt) continue
      const signature =
        player.piece === 'avatar' ? (this.avatars?.ensurePlayerAvatars(player) ?? '') : ''
      const sameTile = state.players.filter((p) => !p.bankrupt && p.pos === player.pos)
      const slotIndex = sameTile.findIndex((p) => p.uid === player.uid)
      const offset = playerSlotOffset(slotIndex, sameTile.length)
      const visual = this.ensurePieceVisual(player)
      const isActive = activePlayer?.uid === player.uid
      visual.tag.setVisible(isActive)
      visual.halo.setVisible(isActive)
      this.applyPieceTexture(visual, player, signature, player.pos)
      const targetGeo = TILE_GEOMETRIES[player.pos]
      if (!targetGeo) continue
      if (visual.tilePos !== player.pos && !visual.hopping) {
        this.hopPiece(visual, player, signature, visual.tilePos, player.pos, offset.dx, offset.dy)
      } else if (!visual.hopping) {
        visual.container.setPosition(targetGeo.cx + offset.dx, targetGeo.cy + offset.dy)
      }
    }
  }

  private ensurePieceVisual(player: PlayerState): PieceVisual {
    const existing = this.pieces.get(player.uid)
    if (existing) return existing
    const palette = paletteForTheme(this.theme)
    const geo = TILE_GEOMETRIES[player.pos] ?? TILE_GEOMETRIES[0]
    const container = this.add.container(geo.cx, geo.cy).setDepth(26)
    const halo = this.add.graphics().setVisible(false)
    const ring = this.add.graphics()
    const colorNum = Number.parseInt(player.color.replace('#', ''), 16)
    ring.fillStyle(palette.pixelInk, 0.35)
    ring.fillRect(-13, 12, 28, 7)
    ring.fillStyle(colorNum, 1)
    ring.fillRect(-14, 10, 28, 6)
    ring.fillStyle(0xffffff, 0.7)
    ring.fillRect(-14, 10, 28, 2)
    ring.lineStyle(1.5, palette.pixelInk, 1)
    ring.strokeRect(-14, 10, 28, 6)
    const sprite = this.add.image(0, -5, pieceTextureKey('ironman')).setDisplaySize(32, 32)
    const tag = this.add
      .text(0, -29, player.name.slice(0, 10), {
        fontFamily: 'Consolas, "Microsoft JhengHei", monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#0f172a',
        backgroundColor: '#fef9c3',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
      .setVisible(false)
    container.add([halo, ring, sprite, tag])
    const visual: PieceVisual = {
      container,
      halo,
      ring,
      sprite,
      tag,
      tilePos: player.pos,
      hopping: false,
    }
    this.pieces.set(player.uid, visual)
    return visual
  }

  private applyPieceTexture(
    visual: PieceVisual,
    player: PlayerState,
    signature: string,
    tileId: number,
  ): void {
    const facing = facingForTile(tileId)
    if (player.piece === 'avatar') {
      const key = this.avatars?.resolveKey(player.uid, signature, facing)
      if (!key) {
        visual.sprite.setVisible(false)
        return
      }
      visual.sprite.setVisible(true)
      if (visual.sprite.texture.key !== key) visual.sprite.setTexture(key)
      const frame = visual.sprite.frame
      const scale = Math.min(34 / Math.max(1, frame.width), 40 / Math.max(1, frame.height))
      visual.sprite.setDisplaySize(
        Math.max(16, Math.round(frame.width * scale)),
        Math.max(16, Math.round(frame.height * scale)),
      )
      return
    }
    visual.sprite.setVisible(true)
    const key = pieceTextureKey(player.piece)
    if (visual.sprite.texture.key !== key && this.textures.exists(key)) {
      visual.sprite.setTexture(key)
    }
    visual.sprite.setDisplaySize(32, 32)
  }

  private hopPiece(
    visual: PieceVisual,
    player: PlayerState,
    signature: string,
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
      this.applyPieceTexture(visual, player, signature, nextTile)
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
          if (isLast) visual.hopping = false
          else runStep(stepIndex + 1, nextTile)
        },
      })
      this.tweens.add({
        targets: visual.sprite,
        y: -18,
        duration: 62,
        yoyo: true,
        ease: 'Sine.easeOut',
      })
    }
    runStep(0, fromTile)
  }

  private animateActivePiece(): void {
    if (!this.state || this.state.status !== 'playing') return
    const active = activePlayerOf(this.state)
    if (!active) return
    const visual = this.pieces.get(active.uid)
    if (!visual) return
    const palette = paletteForTheme(this.theme)
    const pulse = (Math.sin(this.elapsed * 0.006) + 1) * 0.5
    const pad = Math.round(pulse * 3)
    visual.halo.clear()
    visual.halo.lineStyle(2.5, palette.goldBright, 0.55 + pulse * 0.45)
    visual.halo.strokeRect(-18 - pad, 6 - pad, 36 + pad * 2, 13 + pad * 2)
    if (!visual.hopping) {
      visual.sprite.setY(-5 - Math.round(Math.abs(Math.sin(this.elapsed * 0.005)) * 4))
    }
  }

  private renderWeather(deltaMs: number): void {
    const g = this.weatherLayer
    if (!g) return
    g.clear()
    if (!this.state || this.state.weather !== 'typhoon8') return
    const palette = paletteForTheme(this.theme)
    g.fillStyle(palette.rainOverlay, 0.16)
    g.fillRect(0, 0, HK_TYCOON_CANVAS.width, HK_TYCOON_CANVAS.height)
    g.fillStyle(palette.rainDrop, 0.72)
    for (const drop of this.rainDrops) {
      drop.x -= drop.speed * deltaMs * 0.45
      drop.y += drop.speed * deltaMs
      if (drop.y > HK_TYCOON_CANVAS.height) {
        drop.y = -12
        drop.x = (drop.x + HK_TYCOON_CANVAS.width + 120) % (HK_TYCOON_CANVAS.width + 120)
      }
      if (this.theme === 'avengers') {
        g.fillCircle(Math.round(drop.x), Math.round(drop.y), 2.5)
      } else {
        g.fillRect(Math.round(drop.x), Math.round(drop.y), 2, drop.len)
      }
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
