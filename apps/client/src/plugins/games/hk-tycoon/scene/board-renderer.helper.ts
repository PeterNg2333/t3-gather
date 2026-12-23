import type Phaser from 'phaser'
import { BOARD_TILES, type BoardTileSpec } from '../model/board.catalog.ts'
import { FREE_PARKING_TILE_ID, HOTEL_LEVEL } from '../model/constants.ts'
import { canBuildOnTile, hasFullGroup } from '../model/economy.helper.ts'
import type { GameState } from '../model/game.dto.ts'
import { formatCash, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import { activePlayerOf } from '../model/turn.reducer.ts'
import { DECK_POSITIONS, TILE_GEOMETRIES, type TileGeometry } from './board-layout.helper.ts'
import { BOARD_PALETTE, BOARD_TEXT_COLORS, SPECIAL_BADGES } from './board-theme.catalog.ts'
import {
  badgePosition,
  deluxeTextureFor,
  drawBoardFrame,
  drawTileBase,
  labelWrapWidth,
  ownerRibbonRect,
  parseHexColor,
  tileCenterX,
  tileNameColor,
  tileNameY,
  tilePriceY,
} from './board-tile.helper.ts'

interface TileTextRefs {
  readonly nameText: Phaser.GameObjects.Text
  readonly subText: Phaser.GameObjects.Text | null
}

class BoardRenderer {
  private readonly baseGraphics: Phaser.GameObjects.Graphics
  private readonly dynamicGraphics: Phaser.GameObjects.Graphics
  private readonly hoverGraphics: Phaser.GameObjects.Graphics
  private readonly badgeLayer: Phaser.GameObjects.Container
  private readonly buildingLayer: Phaser.GameObjects.Container
  private readonly labels: TileTextRefs[] = []
  private potText: Phaser.GameObjects.Text | null = null
  private hoveredTileId: number | null = null

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly onTileClick: (tileId: number) => void,
  ) {
    this.baseGraphics = scene.add.graphics().setDepth(2)
    this.dynamicGraphics = scene.add.graphics().setDepth(8)
    this.hoverGraphics = scene.add.graphics().setDepth(9)
    this.badgeLayer = scene.add.container(0, 0).setDepth(10)
    this.buildingLayer = scene.add.container(0, 0).setDepth(12)
  }

  buildStaticBoard(locale: HkTycoonLocale): void {
    const g = this.baseGraphics
    g.clear()
    drawBoardFrame(g)

    this.drawDeckStack(
      DECK_POSITIONS.chest.x,
      DECK_POSITIONS.chest.y,
      DECK_POSITIONS.chest.angle,
      BOARD_PALETTE.deckChest,
      'T3',
    )
    this.drawDeckStack(
      DECK_POSITIONS.chance.x,
      DECK_POSITIONS.chance.y,
      DECK_POSITIONS.chance.angle,
      BOARD_PALETTE.deckChance,
      '?',
    )

    for (const tile of BOARD_TILES) {
      const geo = TILE_GEOMETRIES[tile.id]
      if (!geo) continue
      drawTileBase(g, tile, geo)
      this.labels.push(this.createTileLabels(tile, geo, locale))
      this.createTileHitZone(tile.id, geo)
    }
  }

  updateLocale(locale: HkTycoonLocale): void {
    for (const tile of BOARD_TILES) {
      const refs = this.labels[tile.id]
      if (refs) refs.nameText.setText(tileName(locale, tile))
    }
  }

  renderDynamic(state: GameState | null, selectedTileId: number | null, myUid: string): void {
    const g = this.dynamicGraphics
    g.clear()
    this.buildingLayer.removeAll(true)
    this.badgeLayer.removeAll(true)

    if (selectedTileId !== null) {
      const geo = TILE_GEOMETRIES[selectedTileId]
      if (geo) {
        g.fillStyle(BOARD_PALETTE.goldSoft, 0.28)
        g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
        g.lineStyle(3, BOARD_PALETTE.goldBright, 1)
        g.strokeRect(geo.x + 1.5, geo.y + 1.5, geo.w - 3, geo.h - 3)
      }
    }

    if (!state) {
      this.potText?.setText('')
      return
    }

    this.renderActiveTileSpotlight(g, state)
    this.renderOwnedTiles(g, state, myUid)
    const showPot = state.settings.freeParkingPot && state.pot > 0
    this.potText?.setText(showPot ? formatCash(state.pot) : '')
  }

  private renderHoverOutline(): void {
    const g = this.hoverGraphics
    g.clear()
    if (this.hoveredTileId === null) return
    const geo = TILE_GEOMETRIES[this.hoveredTileId]
    if (!geo) return
    g.lineStyle(2.5, BOARD_PALETTE.goldBright, 0.9)
    g.strokeRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
  }

  private renderActiveTileSpotlight(g: Phaser.GameObjects.Graphics, state: GameState): void {
    if (state.status !== 'playing') return
    const active = activePlayerOf(state)
    if (!active || active.bankrupt) return
    const geo = TILE_GEOMETRIES[active.pos]
    if (!geo) return
    g.fillStyle(BOARD_PALETTE.goldBright, 0.14)
    g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
    g.lineStyle(2, BOARD_PALETTE.goldBright, 0.72)
    g.strokeRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
  }

  private renderOwnedTiles(g: Phaser.GameObjects.Graphics, state: GameState, myUid: string): void {
    const active = state.status === 'playing' ? activePlayerOf(state) : null
    const myTurn = Boolean(active && active.uid === myUid)
    for (const [key, own] of Object.entries(state.owned)) {
      this.renderSingleOwnedTile(g, state, Number(key), own, myUid, myTurn)
    }
  }

  private renderSingleOwnedTile(
    g: Phaser.GameObjects.Graphics,
    state: GameState,
    tileId: number,
    own: { readonly ownerUid: string; readonly houses: number; readonly mortgaged: boolean },
    myUid: string,
    myTurn: boolean,
  ): void {
    const geo = TILE_GEOMETRIES[tileId]
    const owner = state.players.find((player) => player.uid === own.ownerUid)
    const tile = BOARD_TILES[tileId]
    if (!geo || !owner || !tile) return
    const color = parseHexColor(owner.color)
    g.fillStyle(color, own.mortgaged ? 0.06 : 0.14)
    g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
    const ribbon = ownerRibbonRect(geo)
    if (ribbon) {
      g.fillStyle(color, own.mortgaged ? 0.45 : 0.98)
      g.fillRect(ribbon.x, ribbon.y, ribbon.w, ribbon.h)
    }
    if (tile.group && hasFullGroup(state, owner.uid, tile.group) && !own.mortgaged) {
      g.lineStyle(2, BOARD_PALETTE.goldBright, 0.85)
      g.strokeRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
    }
    if (own.mortgaged) this.drawMortgageOverlay(g, geo)
    if (myTurn && canBuildOnTile(state, myUid, tileId)) {
      g.fillStyle(BOARD_PALETTE.buildReadyDot, 1)
      g.fillRect(geo.x + geo.w - 14, geo.y + 4, 10, 10)
      g.lineStyle(2, 0xffffff, 0.95)
      g.strokeRect(geo.x + geo.w - 14, geo.y + 4, 10, 10)
    }
    if (own.houses > 0 && geo.band) {
      this.renderTileBuildings(tileId, geo, own.houses, owner.homeStyle)
    }
  }

  private drawMortgageOverlay(g: Phaser.GameObjects.Graphics, geo: TileGeometry): void {
    g.fillStyle(BOARD_PALETTE.mortgagedOverlay, 0.34)
    g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
    const mBadge = this.scene.add
      .text(geo.cx, geo.cy, 'M', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fffdf7',
        backgroundColor: 'rgba(31, 41, 55, 0.8)',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5)
    this.badgeLayer.add(mBadge)
  }

  private drawDeckStack(
    cx: number,
    cy: number,
    angleRad: number,
    fillHex: number,
    symbol: string,
  ): void {
    const container = this.scene.add.container(cx, cy).setDepth(5).setRotation(angleRad)
    const cardG = this.scene.add.graphics()
    cardG.fillStyle(BOARD_PALETTE.pixelInk, 0.32)
    cardG.fillRect(-43, -26, 92, 58)
    cardG.fillStyle(BOARD_PALETTE.ivory, 0.85)
    cardG.fillRect(-49, -32, 92, 58)
    cardG.lineStyle(1.5, BOARD_PALETTE.pixelInk, 0.9)
    cardG.strokeRect(-49, -32, 92, 58)
    cardG.fillStyle(fillHex, 1)
    cardG.fillRect(-46, -29, 92, 58)
    cardG.lineStyle(2, BOARD_PALETTE.pixelInk, 1)
    cardG.strokeRect(-46, -29, 92, 58)
    cardG.lineStyle(1.5, BOARD_PALETTE.goldSoft, 0.95)
    cardG.strokeRect(-42, -25, 84, 50)
    const text = this.scene.add
      .text(0, 0, symbol, {
        fontFamily: 'Consolas, "Courier New", monospace',
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#fffaf0',
      })
      .setOrigin(0.5)
    container.add([cardG, text])
  }

  private createTileLabels(
    tile: BoardTileSpec,
    geo: TileGeometry,
    locale: HkTycoonLocale,
  ): TileTextRefs {
    const tx = tileCenterX(tile, geo)
    const ty = tileNameY(tile, geo)
    const isCorner = geo.edge === 'corner'
    const nameText = this.scene.add
      .text(tx, ty, tileName(locale, tile), {
        fontFamily: 'system-ui, "Microsoft JhengHei", sans-serif',
        fontSize: isCorner ? '12px' : '10px',
        fontStyle: 'bold',
        color: tileNameColor(tile.kind),
        align: 'center',
        lineSpacing: -1,
        wordWrap: { width: labelWrapWidth(tile, geo) },
      })
      .setOrigin(0.5)
      .setDepth(6)

    this.createSpecialBadge(tile, geo)
    const subText = this.createTileSubLabel(tile, geo, tx)
    return { nameText, subText }
  }

  private createTileSubLabel(
    tile: BoardTileSpec,
    geo: TileGeometry,
    tx: number,
  ): Phaser.GameObjects.Text | null {
    const priceVal = tile.price ?? tile.taxAmount
    if (priceVal !== undefined) {
      return this.scene.add
        .text(tx, tilePriceY(geo), `$${priceVal}`, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '9.5px',
          fontStyle: 'bold',
          color: BOARD_TEXT_COLORS.muted,
        })
        .setOrigin(0.5)
        .setDepth(6)
    }
    if (tile.kind === 'go') {
      return this.scene.add
        .text(geo.cx, geo.cy + 6, '+$200', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: BOARD_TEXT_COLORS.goBonus,
        })
        .setOrigin(0.5)
        .setDepth(6)
    }
    if (tile.id === FREE_PARKING_TILE_ID) {
      this.potText = this.scene.add
        .text(geo.cx, geo.cy + 16, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: BOARD_TEXT_COLORS.pot,
        })
        .setOrigin(0.5)
        .setDepth(6)
    }
    return null
  }

  private createSpecialBadge(tile: BoardTileSpec, geo: TileGeometry): void {
    const pos = badgePosition(geo)
    if (tile.kind === 'railroad' && this.scene.textures.exists('hk:mtr')) {
      this.scene.add.image(pos.x, pos.y, 'hk:mtr').setDisplaySize(24, 20).setDepth(6)
      return
    }
    const badge = SPECIAL_BADGES[tile.kind]
    if (!badge) return
    this.scene.add
      .text(pos.x, pos.y, badge.sym, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: badge.sym.length === 1 ? '18px' : '9px',
        fontStyle: 'bold',
        color: badge.color,
      })
      .setOrigin(0.5)
      .setDepth(6)
  }

  private createTileHitZone(tileId: number, geo: TileGeometry): void {
    const zone = this.scene.add
      .zone(geo.cx, geo.cy, geo.w, geo.h)
      .setInteractive({ useHandCursor: true })
      .setDepth(15)
    zone.on('pointerover', () => {
      this.hoveredTileId = tileId
      this.renderHoverOutline()
    })
    zone.on('pointerout', () => {
      if (this.hoveredTileId === tileId) {
        this.hoveredTileId = null
        this.renderHoverOutline()
      }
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
    const width = isHotel ? 24 : 16
    const height = isHotel ? 30 : 21
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * 12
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
      g.fillStyle(BOARD_PALETTE.hotelFill, 1)
      g.lineStyle(1.2, BOARD_PALETTE.hotelStroke, 1)
      g.fillRect(bx - 8, by - 5, 16, 10)
      g.strokeRect(bx - 8, by - 5, 16, 10)
      this.buildingLayer.add(g)
      return
    }
    for (let i = 0; i < houses; i += 1) {
      const offset = (i - (houses - 1) / 2) * 12
      const hx = bx + (isHorizontal ? offset : 0)
      const hy = by + (isHorizontal ? 0 : offset)
      g.fillStyle(BOARD_PALETTE.houseFill, 1)
      g.lineStyle(1.2, BOARD_PALETTE.houseStroke, 1)
      g.fillRect(hx - 4.5, hy - 3.5, 9, 7)
      g.strokeRect(hx - 4.5, hy - 3.5, 9, 7)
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
