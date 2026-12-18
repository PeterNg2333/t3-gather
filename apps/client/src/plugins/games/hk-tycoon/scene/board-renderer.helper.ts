import type Phaser from 'phaser'
import { BOARD_TILES, GROUP_COLORS, type BoardTileSpec } from '../model/board.catalog.ts'
import { HOTEL_LEVEL } from '../model/constants.ts'
import type { GameState } from '../model/game.dto.ts'
import { tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import {
  BOARD_METRICS,
  INNER_BOARD,
  TILE_GEOMETRIES,
  type TileGeometry,
} from './board-layout.helper.ts'

const parseHexColor = (hex: string): number => Number.parseInt(hex.replace('#', ''), 16)

const TILE_FILLS: Readonly<Record<string, number>> = {
  go: 0xe8faee,
  jail: 0xfef0e0,
  'free-parking': 0xfef9da,
  'go-to-jail': 0xfee8e8,
  default: 0xf2f9f4,
}

const SPECIAL_BADGES: Readonly<Record<string, { readonly sym: string; readonly color: string }>> = {
  chance: { sym: '?', color: '#ea580c' },
  chest: { sym: 'T3', color: '#2563eb' },
  railroad: { sym: 'MTR', color: '#0f766e' },
  utility: { sym: 'PWR', color: '#6366f1' },
  tax: { sym: 'TAX', color: '#475569' },
}

interface TileTextRefs {
  readonly nameText: Phaser.GameObjects.Text
  readonly subText: Phaser.GameObjects.Text | null
}

const labelWrapWidth = (geo: TileGeometry): number => {
  if (geo.edge === 'corner') return geo.w - 8
  if (geo.edge === 'left' || geo.edge === 'right') return geo.w - 20
  return geo.w - 4
}

const priceLabelY = (geo: TileGeometry): number => {
  if (geo.edge === 'bottom') return geo.y + geo.h - 11
  if (geo.edge === 'top') return geo.y + 42
  return geo.cy + 14
}

const deluxeTextureFor = (tileId: number, houses: number): string => {
  if (houses < HOTEL_LEVEL) return 'hk:house'
  return tileId === 37 ? 'hk:t3hq' : 'hk:hotel'
}

class BoardRenderer {
  private readonly baseGraphics: Phaser.GameObjects.Graphics
  private readonly dynamicGraphics: Phaser.GameObjects.Graphics
  private readonly buildingLayer: Phaser.GameObjects.Container
  private readonly labels: TileTextRefs[] = []
  private hoveredTileId: number | null = null

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly onTileClick: (tileId: number) => void,
  ) {
    this.baseGraphics = scene.add.graphics().setDepth(2)
    this.dynamicGraphics = scene.add.graphics().setDepth(8)
    this.buildingLayer = scene.add.container(0, 0).setDepth(12)
  }

  buildStaticBoard(locale: HkTycoonLocale): void {
    const { originX: ox, originY: oy, boardSize: b } = BOARD_METRICS
    const g = this.baseGraphics
    g.clear()
    g.fillStyle(0x000000, 0.38)
    g.fillRoundedRect(ox - 6, oy + 6, b + 16, b + 16, 14)
    g.fillStyle(0x18312c, 1)
    g.fillRoundedRect(ox - 8, oy - 8, b + 16, b + 16, 13)
    g.lineStyle(2, 0x5e9e8a, 0.75)
    g.strokeRoundedRect(ox - 8, oy - 8, b + 16, b + 16, 13)
    g.fillStyle(0xd4eee0, 1)
    g.fillRect(ox, oy, b, b)
    g.lineStyle(2, 0x1e3830, 1)
    g.strokeRect(INNER_BOARD.x, INNER_BOARD.y, INNER_BOARD.w, INNER_BOARD.h)

    this.drawDeckCard(INNER_BOARD.x + 68, INNER_BOARD.y + 58, -0.62, 0x2563eb, 'T3')
    this.drawDeckCard(
      INNER_BOARD.x + INNER_BOARD.w - 68,
      INNER_BOARD.y + INNER_BOARD.h - 58,
      -0.62,
      0xea580c,
      '?',
    )

    for (const tile of BOARD_TILES) {
      const geo = TILE_GEOMETRIES[tile.id]
      if (!geo) continue
      this.drawTileBase(tile, geo)
      this.labels.push(this.createTileLabels(tile, geo, locale))
      this.createTileHitZone(tile.id, geo)
    }
  }

  updateLocale(locale: HkTycoonLocale): void {
    for (const tile of BOARD_TILES) {
      const refs = this.labels[tile.id]
      if (!refs) continue
      refs.nameText.setText(tileName(locale, tile))
    }
  }

  renderDynamic(state: GameState | null, selectedTileId: number | null): void {
    const g = this.dynamicGraphics
    g.clear()
    this.buildingLayer.removeAll(true)
    if (this.hoveredTileId !== null) {
      const geo = TILE_GEOMETRIES[this.hoveredTileId]
      if (geo) {
        g.lineStyle(2, 0xfbbf24, 0.85)
        g.strokeRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
      }
    }
    if (selectedTileId !== null) {
      const geo = TILE_GEOMETRIES[selectedTileId]
      if (geo) {
        g.fillStyle(0xfef08a, 0.25)
        g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
        g.lineStyle(2.5, 0xf59e0b, 1)
        g.strokeRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
      }
    }
    if (!state) return
    for (const [key, own] of Object.entries(state.owned)) {
      const tileId = Number(key)
      const geo = TILE_GEOMETRIES[tileId]
      const owner = state.players.find((player) => player.uid === own.ownerUid)
      if (!geo || !owner) continue
      const color = parseHexColor(owner.color)
      g.lineStyle(2.5, color, own.mortgaged ? 0.45 : 0.95)
      g.strokeRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
      if (own.mortgaged) {
        g.fillStyle(0x0f172a, 0.22)
        g.fillRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
      }
      if (own.houses > 0 && geo.band) {
        this.renderTileBuildings(tileId, geo, own.houses, owner.homeStyle)
      }
    }
  }

  private drawDeckCard(
    cx: number,
    cy: number,
    angleRad: number,
    fillHex: number,
    symbol: string,
  ): void {
    const container = this.scene.add.container(cx, cy).setDepth(5).setRotation(angleRad)
    const cardG = this.scene.add.graphics()
    cardG.fillStyle(0x000000, 0.22)
    cardG.fillRoundedRect(-44, -27, 92, 60, 8)
    cardG.fillStyle(fillHex, 0.95)
    cardG.fillRoundedRect(-46, -30, 92, 60, 8)
    cardG.lineStyle(2, 0xffffff, 0.85)
    cardG.strokeRoundedRect(-46, -30, 92, 60, 8)
    const text = this.scene.add
      .text(0, 0, symbol, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
    container.add([cardG, text])
  }

  private drawTileBase(tile: BoardTileSpec, geo: TileGeometry): void {
    const g = this.baseGraphics
    const fill = TILE_FILLS[tile.kind] ?? TILE_FILLS.default
    g.fillStyle(fill, 1)
    g.fillRect(geo.x, geo.y, geo.w, geo.h)
    g.lineStyle(1.5, 0x243832, 1)
    g.strokeRect(geo.x, geo.y, geo.w, geo.h)
    if (tile.kind === 'property' && tile.group && geo.band) {
      g.fillStyle(parseHexColor(GROUP_COLORS[tile.group]), 1)
      g.fillRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, geo.band.h - 2)
      g.lineStyle(1, 0x243832, 0.8)
      g.strokeRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, geo.band.h - 2)
    }
    if (tile.kind === 'go') {
      g.lineStyle(3, 0xdc2626, 1)
      g.lineBetween(geo.x + geo.w - 14, geo.y + geo.h - 14, geo.x + 16, geo.y + geo.h - 14)
      g.fillStyle(0xdc2626, 1)
      g.fillTriangle(
        geo.x + 10,
        geo.y + geo.h - 14,
        geo.x + 20,
        geo.y + geo.h - 19,
        geo.x + 20,
        geo.y + geo.h - 9,
      )
    }
  }

  private createTileLabels(
    tile: BoardTileSpec,
    geo: TileGeometry,
    locale: HkTycoonLocale,
  ): TileTextRefs {
    const label = tileName(locale, tile)
    const tx = this.labelCenterX(tile, geo)
    const ty = this.labelCenterY(tile, geo)
    const isCorner = geo.edge === 'corner'
    const nameText = this.scene.add
      .text(tx, ty, label, {
        fontFamily: 'system-ui, "Microsoft JhengHei", sans-serif',
        fontSize: isCorner ? '11px' : '9px',
        fontStyle: 'bold',
        color: tile.kind === 'go' ? '#dc2626' : '#0f172a',
        align: 'center',
        wordWrap: { width: labelWrapWidth(geo) },
      })
      .setOrigin(0.5)
      .setDepth(6)

    let subText: Phaser.GameObjects.Text | null = null
    const badge = SPECIAL_BADGES[tile.kind]
    if (badge) {
      this.scene.add
        .text(geo.cx, geo.cy - 16, badge.sym, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: badge.sym.length === 1 ? '17px' : '10px',
          fontStyle: 'bold',
          color: badge.color,
        })
        .setOrigin(0.5)
        .setDepth(6)
    }
    const priceVal = tile.price ?? tile.taxAmount
    if (priceVal !== undefined) {
      subText = this.scene.add
        .text(tx, priceLabelY(geo), `$${priceVal}`, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '8.5px',
          fontStyle: 'bold',
          color: '#475569',
        })
        .setOrigin(0.5)
        .setDepth(6)
    } else if (tile.kind === 'go') {
      subText = this.scene.add
        .text(geo.cx, geo.cy + 6, '+$200', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#15803d',
        })
        .setOrigin(0.5)
        .setDepth(6)
    }
    return { nameText, subText }
  }

  private labelCenterX(tile: BoardTileSpec, geo: TileGeometry): number {
    if (tile.kind !== 'property') return geo.cx
    const b = BOARD_METRICS.bandThickness
    if (geo.edge === 'left') return geo.x + (geo.w - b) / 2
    if (geo.edge === 'right') return geo.x + b + (geo.w - b) / 2
    return geo.cx
  }

  private labelCenterY(tile: BoardTileSpec, geo: TileGeometry): number {
    if (tile.kind === 'go') return geo.cy - 14
    if (geo.edge === 'corner') return geo.cy
    if (tile.kind === 'property') {
      if (geo.edge === 'bottom') return geo.y + 34
      if (geo.edge === 'top') return geo.y + 22
      return geo.cy - 6
    }
    return geo.cy + 1
  }

  private createTileHitZone(tileId: number, geo: TileGeometry): void {
    const zone = this.scene.add
      .zone(geo.cx, geo.cy, geo.w, geo.h)
      .setInteractive({ useHandCursor: true })
      .setDepth(15)
    zone.on('pointerover', () => {
      this.hoveredTileId = tileId
    })
    zone.on('pointerout', () => {
      if (this.hoveredTileId === tileId) this.hoveredTileId = null
    })
    zone.on('pointerdown', () => this.onTileClick(tileId))
  }

  private renderDeluxeBuildings(
    tileId: number,
    bx: number,
    by: number,
    isHorizontal: boolean,
    houses: number,
  ): void {
    const textureKey = deluxeTextureFor(tileId, houses)
    const isHotel = houses >= HOTEL_LEVEL
    const count = isHotel ? 1 : Math.min(houses, 4)
    const width = isHotel ? 20 : 14
    const height = isHotel ? 26 : 18
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * 10
      const sx = bx + (isHorizontal ? offset : 0)
      const sy = by + (isHorizontal ? 0 : offset) - 2
      this.buildingLayer.add(this.scene.add.image(sx, sy, textureKey).setDisplaySize(width, height))
    }
  }

  private renderClassicBuildings(
    bx: number,
    by: number,
    isHorizontal: boolean,
    houses: number,
  ): void {
    const g = this.scene.add.graphics()
    if (houses >= HOTEL_LEVEL) {
      g.fillStyle(0xdc2626, 1)
      g.lineStyle(1, 0x7f1d1d, 1)
      g.fillRect(bx - 6, by - 4, 12, 8)
      g.strokeRect(bx - 6, by - 4, 12, 8)
      this.buildingLayer.add(g)
      return
    }
    for (let i = 0; i < houses; i += 1) {
      const offset = (i - (houses - 1) / 2) * 10
      const hx = bx + (isHorizontal ? offset : 0)
      const hy = by + (isHorizontal ? 0 : offset)
      g.fillStyle(0x22c55e, 1)
      g.lineStyle(1, 0x14532d, 1)
      g.fillRect(hx - 3.5, hy - 3, 7, 6)
      g.strokeRect(hx - 3.5, hy - 3, 7, 6)
    }
    this.buildingLayer.add(g)
  }

  private renderTileBuildings(
    tileId: number,
    geo: TileGeometry,
    houses: number,
    homeStyle: 'classic' | 'hk-deluxe',
  ): void {
    const band = geo.band
    if (!band) return
    const bx = band.x + band.w / 2
    const by = band.y + band.h / 2
    const isHorizontal = geo.edge === 'bottom' || geo.edge === 'top'
    if (homeStyle === 'hk-deluxe') {
      this.renderDeluxeBuildings(tileId, bx, by, isHorizontal, houses)
      return
    }
    this.renderClassicBuildings(bx, by, isHorizontal, houses)
  }
}

export { BoardRenderer }
