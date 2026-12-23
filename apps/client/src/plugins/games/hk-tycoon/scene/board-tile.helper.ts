import type Phaser from 'phaser'
import { GROUP_COLORS, type BoardTileSpec } from '../model/board.catalog.ts'
import { HOTEL_LEVEL } from '../model/constants.ts'
import { BOARD_METRICS, INNER_BOARD, type TileGeometry } from './board-layout.helper.ts'
import { BOARD_PALETTE, BOARD_TEXT_COLORS, TILE_FILLS } from './board-theme.catalog.ts'

const parseHexColor = (hex: string): number => Number.parseInt(hex.replace('#', ''), 16)

const isSideEdge = (geo: TileGeometry): boolean => geo.edge === 'left' || geo.edge === 'right'

const labelWrapWidth = (tile: BoardTileSpec, geo: TileGeometry): number => {
  if (geo.edge === 'corner') return geo.w - 10
  if (isSideEdge(geo)) return tile.kind === 'property' ? 62 : 52
  return geo.w - 6
}

const deluxeTextureFor = (tileId: number, houses: number): string => {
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
): void => {
  if (tile.kind === 'go') {
    const ay = geo.y + geo.h - 20
    g.fillStyle(BOARD_PALETTE.goArrow, 1)
    g.fillRect(geo.x + 22, ay, geo.w - 38, 6)
    g.fillRect(geo.x + 18, ay - 3, 6, 12)
    g.fillRect(geo.x + 14, ay, 4, 6)
    g.fillRect(geo.x + 11, ay + 2, 3, 2)
    return
  }
  if (tile.kind === 'jail') {
    const bx = geo.x + 26
    const by = geo.y + 6
    g.fillStyle(BOARD_PALETTE.jailBg, 1)
    g.fillRect(bx, by, 54, 44)
    g.fillStyle(BOARD_PALETTE.jailBar, 1)
    for (let i = 1; i <= 3; i += 1) {
      g.fillRect(bx + i * 13 - 1, by, 3, 44)
    }
    g.lineStyle(2, BOARD_PALETTE.pixelInk, 1)
    g.strokeRect(bx, by, 54, 44)
    return
  }
  if (tile.kind === 'go-to-jail') {
    g.fillStyle(BOARD_PALETTE.goArrow, 1)
    g.fillRect(geo.cx - 14, geo.y + 34, 28, 6)
    g.fillRect(geo.cx - 10, geo.y + 28, 20, 6)
    g.fillRect(geo.cx - 6, geo.y + 22, 12, 6)
    g.fillRect(geo.cx - 3, geo.y + 16, 6, 6)
    g.fillStyle(BOARD_PALETTE.ivory, 1)
    g.fillRect(geo.cx - 1, geo.y + 24, 3, 7)
    g.fillRect(geo.cx - 1, geo.y + 33, 3, 3)
  }
}

const drawTileBase = (
  g: Phaser.GameObjects.Graphics,
  tile: BoardTileSpec,
  geo: TileGeometry,
): void => {
  g.fillStyle(TILE_FILLS[tile.kind] ?? TILE_FILLS.default, 1)
  g.fillRect(geo.x, geo.y, geo.w, geo.h)
  g.lineStyle(1.5, BOARD_PALETTE.tileStroke, 0.85)
  g.strokeRect(geo.x, geo.y, geo.w, geo.h)
  if (tile.kind === 'property' && tile.group && geo.band) {
    g.fillStyle(parseHexColor(GROUP_COLORS[tile.group]), 1)
    g.fillRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, geo.band.h - 2)
    g.fillStyle(0xffffff, 0.28)
    g.fillRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, 2)
    g.lineStyle(1.5, BOARD_PALETTE.pixelInk, 0.85)
    g.strokeRect(geo.band.x + 1, geo.band.y + 1, geo.band.w - 2, geo.band.h - 2)
  }
  drawCornerDecor(g, tile, geo)
}

const drawBoardFrame = (g: Phaser.GameObjects.Graphics): void => {
  const { originX: ox, originY: oy, boardSize: b } = BOARD_METRICS
  g.fillStyle(BOARD_PALETTE.frameShadow, 0.35)
  g.fillRect(ox - 6, oy - 6, b + 24, b + 24)
  g.fillStyle(BOARD_PALETTE.frameOuter, 1)
  g.fillRect(ox - 12, oy - 12, b + 24, b + 24)
  g.lineStyle(2, BOARD_PALETTE.pixelInk, 1)
  g.strokeRect(ox - 12, oy - 12, b + 24, b + 24)
  g.fillStyle(BOARD_PALETTE.frameInner, 1)
  g.fillRect(ox - 7, oy - 7, b + 14, b + 14)
  g.lineStyle(1.5, BOARD_PALETTE.gold, 0.9)
  g.strokeRect(ox - 7, oy - 7, b + 14, b + 14)
  for (const [rx, ry] of [
    [ox - 10, oy - 10],
    [ox + b + 4, oy - 10],
    [ox - 10, oy + b + 4],
    [ox + b + 4, oy + b + 4],
  ] as const) {
    g.fillStyle(BOARD_PALETTE.brassStud, 1)
    g.fillRect(rx, ry, 6, 6)
    g.fillStyle(BOARD_PALETTE.pixelInk, 1)
    g.fillRect(rx + 2, ry + 2, 2, 2)
  }
  g.fillStyle(BOARD_PALETTE.boardSurface, 1)
  g.fillRect(ox, oy, b, b)
  g.lineStyle(2, BOARD_PALETTE.boardBorder, 1)
  g.strokeRect(INNER_BOARD.x, INNER_BOARD.y, INNER_BOARD.w, INNER_BOARD.h)
  g.lineStyle(2, BOARD_PALETTE.gold, 0.65)
  g.strokeRect(INNER_BOARD.x + 5, INNER_BOARD.y + 5, INNER_BOARD.w - 10, INNER_BOARD.h - 10)
}

export {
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
}
