import type Phaser from 'phaser'
import { BOARD_TILES, type BoardTileSpec } from '../model/board.catalog.ts'
import { FREE_PARKING_TILE_ID, HOTEL_LEVEL } from '../model/constants.ts'
import { canBuildOnTile, hasFullGroup } from '../model/economy.helper.ts'
import type { BoardThemeId, GameState, HomeStyleId } from '../model/game.dto.ts'
import { formatCash, tileName, type HkTycoonLocale } from '../model/locale.helper.ts'
import { activePlayerOf } from '../model/turn.reducer.ts'
import { DECK_POSITIONS, TILE_GEOMETRIES, type TileGeometry } from './board-layout.helper.ts'
import { BOARD_TEXT_COLORS, paletteForTheme, specialBadgesForTheme } from './board-theme.catalog.ts'
import {
  badgePosition,
  deluxeTextureFor,
  drawBoardFrame,
  drawClassicBuildingShapes,
  drawDeckCard,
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
  private readonly deckLayer: Phaser.GameObjects.Container
  private readonly specialBadgeLayer: Phaser.GameObjects.Container
  private readonly dynamicGraphics: Phaser.GameObjects.Graphics
  private readonly hoverGraphics: Phaser.GameObjects.Graphics
  private readonly badgeLayer: Phaser.GameObjects.Container
  private readonly buildingLayer: Phaser.GameObjects.Container
  private readonly labels: TileTextRefs[] = []
  private potText: Phaser.GameObjects.Text | null = null
  private hoveredTileId: number | null = null
  private theme: BoardThemeId = 'avengers'

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly onTileClick: (tileId: number) => void,
  ) {
    this.baseGraphics = scene.add.graphics().setDepth(2)
    this.deckLayer = scene.add.container(0, 0).setDepth(5)
    this.specialBadgeLayer = scene.add.container(0, 0).setDepth(6)
    this.dynamicGraphics = scene.add.graphics().setDepth(8)
    this.hoverGraphics = scene.add.graphics().setDepth(9)
    this.badgeLayer = scene.add.container(0, 0).setDepth(10)
    this.buildingLayer = scene.add.container(0, 0).setDepth(12)
  }

  buildStaticBoard(locale: HkTycoonLocale, theme: BoardThemeId = 'avengers'): void {
    this.theme = theme
    this.drawThemeSurface()
    for (const tile of BOARD_TILES) {
      const geo = TILE_GEOMETRIES[tile.id]
      if (!geo) continue
      this.labels.push(this.createTileLabels(tile, geo, locale))
      this.createTileHitZone(tile.id, geo)
    }
    this.rebuildSpecialBadges()
  }

  setTheme(theme: BoardThemeId, locale: HkTycoonLocale): void {
    if (this.theme === theme) return
    this.theme = theme
    this.drawThemeSurface()
    this.rebuildSpecialBadges()
    this.updateLocale(locale)
  }

  updateLocale(locale: HkTycoonLocale): void {
    for (const tile of BOARD_TILES) {
      const refs = this.labels[tile.id]
      if (refs) refs.nameText.setText(tileName(locale, tile, this.theme))
    }
  }

  renderDynamic(state: GameState | null, selectedTileId: number | null, myUid: string): void {
    const g = this.dynamicGraphics
    const palette = paletteForTheme(this.theme)
    g.clear()
    this.buildingLayer.removeAll(true)
    this.badgeLayer.removeAll(true)

    if (selectedTileId !== null) {
      const geo = TILE_GEOMETRIES[selectedTileId]
      if (geo) {
        g.fillStyle(palette.goldSoft, 0.28)
        g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
        g.lineStyle(3, palette.goldBright, 1)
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

  private drawThemeSurface(): void {
    const g = this.baseGraphics
    const palette = paletteForTheme(this.theme)
    g.clear()
    drawBoardFrame(g, this.theme)
    this.deckLayer.removeAll(true)

    this.drawDeckStack(
      DECK_POSITIONS.chest.x,
      DECK_POSITIONS.chest.y,
      DECK_POSITIONS.chest.angle,
      palette.deckChest,
      this.theme === 'avengers' ? 'S' : 'T3',
    )
    this.drawDeckStack(
      DECK_POSITIONS.chance.x,
      DECK_POSITIONS.chance.y,
      DECK_POSITIONS.chance.angle,
      palette.deckChance,
      this.theme === 'avengers' ? '∞' : '?',
    )

    for (const tile of BOARD_TILES) {
      const geo = TILE_GEOMETRIES[tile.id]
      if (!geo) continue
      drawTileBase(g, tile, geo, this.theme)
    }
  }

  private rebuildSpecialBadges(): void {
    this.specialBadgeLayer.removeAll(true)
    for (const tile of BOARD_TILES) {
      const geo = TILE_GEOMETRIES[tile.id]
      if (!geo) continue
      this.createSpecialBadge(tile, geo)
    }
  }

  private renderHoverOutline(): void {
    const g = this.hoverGraphics
    const palette = paletteForTheme(this.theme)
    g.clear()
    if (this.hoveredTileId === null) return
    const geo = TILE_GEOMETRIES[this.hoveredTileId]
    if (!geo) return
    g.lineStyle(2.5, palette.goldBright, 0.92)
    g.strokeRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
  }

  private renderActiveTileSpotlight(g: Phaser.GameObjects.Graphics, state: GameState): void {
    if (state.status !== 'playing') return
    const active = activePlayerOf(state)
    if (!active || active.bankrupt) return
    const geo = TILE_GEOMETRIES[active.pos]
    if (!geo) return
    const palette = paletteForTheme(this.theme)
    g.fillStyle(palette.goldBright, 0.16)
    g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
    g.lineStyle(2, palette.goldBright, 0.85)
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
    const palette = paletteForTheme(this.theme)
    const color = parseHexColor(owner.color)
    g.fillStyle(color, own.mortgaged ? 0.06 : 0.14)
    g.fillRect(geo.x + 1, geo.y + 1, geo.w - 2, geo.h - 2)
    const ribbon = ownerRibbonRect(geo)
    if (ribbon) {
      g.fillStyle(color, own.mortgaged ? 0.45 : 0.98)
      g.fillRect(ribbon.x, ribbon.y, ribbon.w, ribbon.h)
    }
    if (tile.group && hasFullGroup(state, owner.uid, tile.group) && !own.mortgaged) {
      g.lineStyle(2, palette.goldBright, 0.9)
      g.strokeRect(geo.x + 2, geo.y + 2, geo.w - 4, geo.h - 4)
    }
    if (own.mortgaged) this.drawMortgageOverlay(g, geo)
    if (myTurn && canBuildOnTile(state, myUid, tileId)) {
      g.fillStyle(palette.buildReadyDot, 1)
      g.fillRect(geo.x + geo.w - 14, geo.y + 4, 10, 10)
      g.lineStyle(2, 0xffffff, 0.95)
      g.strokeRect(geo.x + geo.w - 14, geo.y + 4, 10, 10)
    }
    if (own.houses > 0 && geo.band) {
      this.renderTileBuildings(tileId, geo, own.houses, owner.homeStyle)
    }
  }

  private drawMortgageOverlay(g: Phaser.GameObjects.Graphics, geo: TileGeometry): void {
    const palette = paletteForTheme(this.theme)
    g.fillStyle(palette.mortgagedOverlay, 0.34)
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
    const container = this.scene.add.container(cx, cy).setRotation(angleRad)
    const cardG = this.scene.add.graphics()
    drawDeckCard(cardG, fillHex, this.theme)
    const text = this.scene.add
      .text(0, 0, symbol, {
        fontFamily: 'Consolas, "Courier New", monospace',
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#fffaf0',
      })
      .setOrigin(0.5)
    container.add([cardG, text])
    this.deckLayer.add(container)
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
      .text(tx, ty, tileName(locale, tile, this.theme), {
        fontFamily: 'system-ui, "Microsoft JhengHei", sans-serif',
        fontSize: isCorner ? '11.5px' : '10px',
        fontStyle: 'bold',
        color: tileNameColor(tile.kind),
        align: 'center',
        lineSpacing: -1,
        wordWrap: { width: labelWrapWidth(tile, geo) },
      })
      .setOrigin(0.5)
      .setDepth(7)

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
        .setDepth(7)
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
        .setDepth(7)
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
        .setDepth(7)
    }
    return null
  }

  private createSpecialBadge(tile: BoardTileSpec, geo: TileGeometry): void {
    const pos = badgePosition(geo)
    if (tile.kind === 'railroad') {
      const spriteKey = this.theme === 'avengers' ? 'hk:quinjet' : 'hk:mtr'
      if (this.scene.textures.exists(spriteKey)) {
        this.specialBadgeLayer.add(
          this.scene.add.image(pos.x, pos.y, spriteKey).setDisplaySize(24, 20),
        )
        return
      }
    }
    const badge = specialBadgesForTheme(this.theme)[tile.kind]
    if (!badge) return
    this.specialBadgeLayer.add(
      this.scene.add
        .text(pos.x, pos.y, badge.sym, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: badge.sym.length === 1 ? '18px' : '9px',
          fontStyle: 'bold',
          color: badge.color,
        })
        .setOrigin(0.5),
    )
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
    homeStyle: HomeStyleId,
  ): void {
    const textureKey = deluxeTextureFor(tileId, houses, homeStyle)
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
    drawClassicBuildingShapes(g, bx, by, isHorizontal, houses, this.theme)
    this.buildingLayer.add(g)
  }

  private renderTileBuildings(
    tileId: number,
    geo: TileGeometry,
    houses: number,
    homeStyle: HomeStyleId,
  ): void {
    const band = geo.band
    if (!band) return
    const bx = band.x + band.w / 2
    const by = band.y + band.h / 2
    const isHorizontal = geo.edge === 'bottom' || geo.edge === 'top'
    if (homeStyle === 'hk-deluxe' || homeStyle === 'stark-tech') {
      this.renderDeluxeBuildings(tileId, bx, by, isHorizontal, houses, homeStyle)
      return
    }
    this.renderClassicBuildings(bx, by, isHorizontal, houses)
  }
}

export { BoardRenderer }
