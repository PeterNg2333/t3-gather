import type Phaser from 'phaser'
import { AVENGERS_GROUP_COLORS, GROUP_COLORS, type BoardTileSpec } from '../model/board.catalog.ts'
import { HK_TYCOON_CANVAS, HOTEL_LEVEL } from '../model/constants.ts'
import type { BoardThemeId, HomeStyleId } from '../model/game.dto.ts'
import { BOARD_METRICS, INNER_BOARD, type TileGeometry } from './board-layout.helper.ts'
import { BOARD_TEXT_COLORS, paletteForTheme, tileFillsForTheme } from './board-theme.catalog.ts'

const parseHexColor = (hex: string): number => Number.parseInt(hex.replace('#', ''), 16)

const isSideEdge = (geo: TileGeometry): boolean => geo.edge === 'left' || geo.edge === 'right'

const labelWrapWidth = (tile: BoardTileSpec, geo: TileGeometry): number => {
  if (geo.edge === 'corner') return geo.w - 10
  if (isSideEdge(geo)) return tile.kind === 'property' ? 62 : 52
  return geo.w - 6
}

const deluxeTextureFor = (
  tileId: number,
  houses: number,
  homeStyle: HomeStyleId = 'hk-deluxe',
): string => {
  if (homeStyle === 'stark-tech') {
    return houses < HOTEL_LEVEL ? 'hk:starkbase' : 'hk:starktower'
  }
  if (houses < HOTEL_LEVEL) return 'hk:house'
  return tileId === 37 ? 'hk:t3hq' : 'hk:hotel'
}

const tileCenterX = (tile: BoardTileSpec, geo: TileGeometry): number => {
  if (geo.edge === 'left') return tile.kind === 'property' ? geo.x + 34 : geo.x + 31
  if (geo.edge === 'right') return tile.kind === 'property' ? geo.x + 52 : geo.x + 55
  return geo.cx
}

const tileNameY = (tile: BoardTileSpec, geo: TileGeometry): number => {
  if (tile.kind === 'go') return geo.cy - 18
  if (tile.kind === 'jail') return geo.y + 68
  if (tile.kind === 'free-parking') return geo.cy - 14
  if (tile.kind === 'go-to-jail') return geo.cy + 14
  if (isSideEdge(geo)) {
    const hasSub = tile.price !== undefined || tile.taxAmount !== undefined
    return hasSub ? geo.cy - 8 : geo.cy
  }
  if (geo.edge === 'top') return tile.kind === 'property' ? geo.y + 42 : geo.y + 39
  return tile.kind === 'property' ? geo.y + 43 : geo.y + 50
}

const tilePriceY = (geo: TileGeometry): number => {
  if (geo.edge === 'top') return geo.y + 13
  if (geo.edge === 'bottom') return geo.y + 75
  return geo.y + 46
}

const badgePosition = (geo: TileGeometry): { readonly x: number; readonly y: number } => {
  if (geo.edge === 'left') return { x: geo.x + 70, y: geo.cy }
  if (geo.edge === 'right') return { x: geo.x + 16, y: geo.cy }
  if (geo.edge === 'top') return { x: geo.cx, y: geo.y + 66 }
  return { x: geo.cx, y: geo.y + 22 }
}

const ownerRibbonRect = (
  geo: TileGeometry,
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | null => {
  const t = 6
  if (geo.edge === 'bottom') return { x: geo.x + 1, y: geo.y + geo.h - t - 1, w: geo.w - 2, h: t }
  if (geo.edge === 'top') return { x: geo.x + 1, y: geo.y + 1, w: geo.w - 2, h: t }
  if (geo.edge === 'left') return { x: geo.x + 1, y: geo.y + 1, w: t, h: geo.h - 2 }
  if (geo.edge === 'right') return { x: geo.x + geo.w - t - 1, y: geo.y + 1, w: t, h: geo.h - 2 }
  return null
}

const tileNameColor = (kind: BoardTileSpec['kind']): string => {
  if (kind === 'go') return BOARD_TEXT_COLORS.go
  if (kind === 'go-to-jail') return BOARD_TEXT_COLORS.crash
  return BOARD_TEXT_COLORS.dark
}

const drawCornerDecor = (
  g: Phaser.GameObjects.Graphics,
  tile: BoardTileSpec,
  geo: TileGeometry,
  theme: BoardThemeId,
): void => {
  const palette = paletteForTheme(theme)
  if (tile.kind === 'go') {
    const ay = geo.y + geo.h - 20
    g.fillStyle(palette.goArrow, 1)
    g.fillRect(geo.x + 22, ay, geo.w - 38, 6)
    g.fillRect(geo.x + 18, ay - 3, 6, 12)
    g.fillRect(geo.x + 14, ay, 4, 6)
    g.fillRect(geo.x + 11, ay + 2, 3, 2)
    return
  }
  if (tile.kind === 'jail') {
    const bx = geo.x + 26
    const by = geo.y + 6
    g.fillStyle(palette.jailBg, 1)
    g.fillRect(bx, by, 54, 44)
    g.fillStyle(palette.jailBar, 1)
    for (let i = 1; i <= 3; i += 1) {
      g.fillRect(bx + i * 13 - 1, by, 3, 44)
    }
    g.lineStyle(2, palette.pixelInk, 1)
    g.strokeRect(bx, by, 54, 44)
    return
  }
  if (tile.kind === 'go-to-jail') {
    g.fillStyle(palette.goArrow, 1)
    g.fillRect(geo.cx - 14, geo.y + 34, 28, 6)
    g.fillRect(geo.cx - 10, geo.y + 28, 20, 6)
    g.fillRect(geo.cx - 6, geo.y + 22, 12, 6)
    g.fillRect(geo.cx - 3, geo.y + 16, 6, 6)
    g.fillStyle(palette.ivory, 1)
    g.fillRect(geo.cx - 1, geo.y + 24, 3, 7)
    g.fillRect(geo.cx - 1, geo.y + 33, 3, 3)
  }
}

const drawTileBase = (
  g: Phaser.GameObjects.Graphics,
  tile: BoardTileSpec,
  geo: TileGeometry,
  theme: BoardThemeId = 'hk',
): void => {
  const palette = paletteForTheme(theme)
  const fills = tileFillsForTheme(theme)
  const groupColors = theme === 'avengers' ? AVENGERS_GROUP_COLORS : GROUP_COLORS
  g.fillStyle(fills[tile.kind] ?? fills.default, 1)
  g.fillRect(geo.x, geo.y, geo.w, geo.h)
  g.lineStyle(1.5, palette.tileStroke, 0.85)
  g.strokeRect(geo.x, geo.y, geo.w, geo.h)
  if (tile.kind === 'property' && tile.group && geo.band) {
    g.fillStyle(parseHexColor(groupColors[tile.group]), 1)
    g.fillRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, geo.band.h - 2)
    g.fillStyle(0xffffff, 0.34)
    g.fillRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, 3)
    g.lineStyle(1.5, palette.pixelInk, 0.85)
    g.strokeRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, geo.band.h - 2)
  }
  drawCornerDecor(g, tile, geo, theme)
}

const drawBoardFrame = (g: Phaser.GameObjects.Graphics, theme: BoardThemeId = 'hk'): void => {
  const palette = paletteForTheme(theme)
  const { originX: ox, originY: oy, boardSize: b } = BOARD_METRICS
  g.fillStyle(palette.frameShadow, 0.42)
  g.fillRect(ox - 6, oy - 6, b + 24, b + 24)
  g.fillStyle(palette.frameOuter, 1)
  g.fillRect(ox - 12, oy - 12, b + 24, b + 24)
  g.lineStyle(2, palette.pixelInk, 1)
  g.strokeRect(ox - 12, oy - 12, b + 24, b + 24)
  g.fillStyle(palette.frameInner, 1)
  g.fillRect(ox - 7, oy - 7, b + 14, b + 14)
  g.lineStyle(1.5, palette.gold, 0.95)
  g.strokeRect(ox - 7, oy - 7, b + 14, b + 14)
  for (const [rx, ry] of [
    [ox - 10, oy - 10],
    [ox + b + 4, oy - 10],
    [ox - 10, oy + b + 4],
    [ox + b + 4, oy + b + 4],
  ] as const) {
    g.fillStyle(palette.brassStud, 1)
    g.fillRect(rx, ry, 6, 6)
    g.fillStyle(palette.pixelInk, 1)
    g.fillRect(rx + 2, ry + 2, 2, 2)
  }
  g.fillStyle(palette.boardSurface, 1)
  g.fillRect(ox, oy, b, b)
  g.lineStyle(2, palette.boardBorder, 1)
  g.strokeRect(INNER_BOARD.x, INNER_BOARD.y, INNER_BOARD.w, INNER_BOARD.h)
  g.lineStyle(2, palette.gold, 0.72)
  g.strokeRect(INNER_BOARD.x + 5, INNER_BOARD.y + 5, INNER_BOARD.w - 10, INNER_BOARD.h - 10)
}

const drawTableBackdrop = (
  g: Phaser.GameObjects.Graphics,
  theme: BoardThemeId = 'avengers',
): void => {
  const palette = paletteForTheme(theme)
  g.clear()
  const { width, height } = HK_TYCOON_CANVAS
  if (theme === 'avengers') {
    g.fillStyle(palette.tableBg, 1)
    g.fillRect(0, 0, width, height)
    g.lineStyle(1, palette.tableGrain, 0.35)
    for (let x = 0; x <= width; x += 48) g.lineBetween(x, 0, x, height)
    for (let y = 0; y <= height; y += 48) g.lineBetween(0, y, width, y)
    g.fillStyle(palette.tableGlow, 0.14)
    g.fillCircle(width / 2, height / 2, 390)
    g.lineStyle(2, palette.tableBorder, 0.45)
    g.strokeRect(10, 10, width - 20, height - 20)
    return
  }
  const plankH = 36
  for (let row = 0; row * plankH < height; row += 1) {
    g.fillStyle(row % 2 === 0 ? palette.tableBg : palette.tablePlankAlt, 1)
    g.fillRect(0, row * plankH, width, plankH)
    g.fillStyle(palette.tablePlank, 0.55)
    g.fillRect(0, (row + 1) * plankH - 2, width, 2)
    g.fillStyle(palette.tableGrain, 0.4)
    for (let col = 0; col < 10; col += 1) {
      const gx = (col * 149 + row * 71) % (width - 28)
      const gy = row * plankH + 8 + ((col * 13 + row * 7) % 18)
      g.fillRect(gx, gy, 20, 3)
    }
  }
  g.lineStyle(2, palette.tableBorder, 0.65)
  g.strokeRect(10, 10, width - 20, height - 20)
}

const drawDeckCard = (
  g: Phaser.GameObjects.Graphics,
  fillHex: number,
  theme: BoardThemeId,
): void => {
  const palette = paletteForTheme(theme)
  g.fillStyle(palette.pixelInk, 0.32)
  g.fillRect(-43, -26, 92, 58)
  g.fillStyle(palette.ivory, 0.88)
  g.fillRect(-49, -32, 92, 58)
  g.lineStyle(1.5, palette.pixelInk, 0.9)
  g.strokeRect(-49, -32, 92, 58)
  g.fillStyle(fillHex, 1)
  g.fillRect(-46, -29, 92, 58)
  g.lineStyle(2, palette.pixelInk, 1)
  g.strokeRect(-46, -29, 92, 58)
  g.lineStyle(1.5, palette.goldSoft, 0.95)
  g.strokeRect(-42, -25, 84, 50)
}

const drawClassicBuildingShapes = (
  g: Phaser.GameObjects.Graphics,
  bx: number,
  by: number,
  isHorizontal: boolean,
  houses: number,
  theme: BoardThemeId,
): void => {
  const palette = paletteForTheme(theme)
  if (houses >= HOTEL_LEVEL) {
    g.fillStyle(palette.hotelFill, 1)
    g.lineStyle(1.2, palette.hotelStroke, 1)
    g.fillRect(bx - 8, by - 5, 16, 10)
    g.strokeRect(bx - 8, by - 5, 16, 10)
    return
  }
  for (let i = 0; i < houses; i += 1) {
    const offset = (i - (houses - 1) / 2) * 12
    const hx = bx + (isHorizontal ? offset : 0)
    const hy = by + (isHorizontal ? 0 : offset)
    g.fillStyle(palette.houseFill, 1)
    g.lineStyle(1.2, palette.houseStroke, 1)
    g.fillRect(hx - 4.5, hy - 3.5, 9, 7)
    g.strokeRect(hx - 4.5, hy - 3.5, 9, 7)
  }
}

export {
  badgePosition,
  deluxeTextureFor,
  drawBoardFrame,
  drawClassicBuildingShapes,
  drawDeckCard,
  drawTableBackdrop,
  drawTileBase,
  labelWrapWidth,
  ownerRibbonRect,
  parseHexColor,
  tileCenterX,
  tileNameColor,
  tileNameY,
  tilePriceY,
}
