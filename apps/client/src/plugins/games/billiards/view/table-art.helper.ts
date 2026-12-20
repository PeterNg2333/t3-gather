import { BALL, RACK, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { POCKETS } from '@/plugins/games/billiards/model/table.helper.ts'
import { CANVAS, TABLE_COLORS } from './render.constants.ts'

const K = CANVAS.pxPerMeter
const FELT_W = TABLE.width * K
const FELT_H = TABLE.height * K
const FELT_TOP = CANVAS.originY - FELT_H
const LONG_DIAMONDS = [1, 2, 3, 5, 6, 7]
const SHORT_DIAMONDS = [1, 2, 3]

const toPx = (x: number, y: number): { x: number; y: number } => ({
  x: CANVAS.originX + x * K,
  y: CANVAS.originY - y * K,
})

const toMeters = (px: number, py: number): { x: number; y: number } => ({
  x: (px - CANVAS.originX) / K,
  y: (CANVAS.originY - py) / K,
})

const drawRails = (context: CanvasRenderingContext2D): void => {
  const gradient = context.createLinearGradient(0, 0, 0, CANVAS.height)
  gradient.addColorStop(0, TABLE_COLORS.rail)
  gradient.addColorStop(1, TABLE_COLORS.railShade)
  context.fillStyle = gradient
  context.beginPath()
  context.roundRect(0, 0, CANVAS.width, CANVAS.height, 48)
  context.fill()
  const band = CANVAS.cushionPx
  context.fillStyle = TABLE_COLORS.cushion
  context.fillRect(CANVAS.originX - band, FELT_TOP - band, FELT_W + band * 2, FELT_H + band * 2)
}

const drawFelt = (context: CanvasRenderingContext2D): void => {
  context.fillStyle = TABLE_COLORS.felt
  context.fillRect(CANVAS.originX, FELT_TOP, FELT_W, FELT_H)
  const centre = toPx(TABLE.width / 2, TABLE.height / 2)
  const vignette = context.createRadialGradient(
    centre.x,
    centre.y,
    FELT_H * 0.3,
    centre.x,
    centre.y,
    FELT_W * 0.6,
  )
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(1, TABLE_COLORS.feltShade)
  context.fillStyle = vignette
  context.fillRect(CANVAS.originX, FELT_TOP, FELT_W, FELT_H)
  const head = toPx(TABLE.width * RACK.headStringRatio, 0)
  context.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(head.x, FELT_TOP)
  context.lineTo(head.x, CANVAS.originY)
  context.stroke()
  const foot = toPx(TABLE.width * RACK.footSpotRatio, TABLE.height / 2)
  context.fillStyle = 'rgba(255, 255, 255, 0.25)'
  context.beginPath()
  context.arc(foot.x, foot.y, 4, 0, Math.PI * 2)
  context.fill()
}

const drawPockets = (context: CanvasRenderingContext2D): void => {
  for (const pocket of POCKETS) {
    const centre = toPx(pocket.x, pocket.y)
    const radius = pocket.radius * K
    context.fillStyle = TABLE_COLORS.pocketRim
    context.beginPath()
    context.arc(centre.x, centre.y, radius + 8, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = TABLE_COLORS.pocket
    context.beginPath()
    context.arc(centre.x, centre.y, radius, 0, Math.PI * 2)
    context.fill()
  }
}

const drawDiamond = (context: CanvasRenderingContext2D, x: number, y: number): void => {
  context.beginPath()
  context.moveTo(x, y - 7)
  context.lineTo(x + 5, y)
  context.lineTo(x, y + 7)
  context.lineTo(x - 5, y)
  context.closePath()
  context.fill()
}

const drawDiamonds = (context: CanvasRenderingContext2D): void => {
  const inset = (CANVAS.railPx + CANVAS.cushionPx) / 2
  context.fillStyle = TABLE_COLORS.diamond
  for (const slot of LONG_DIAMONDS) {
    const x = CANVAS.originX + (FELT_W * slot) / 8
    drawDiamond(context, x, FELT_TOP - inset)
    drawDiamond(context, x, CANVAS.originY + inset)
  }
  for (const slot of SHORT_DIAMONDS) {
    const y = FELT_TOP + (FELT_H * slot) / 4
    drawDiamond(context, CANVAS.originX - inset, y)
    drawDiamond(context, CANVAS.originX + FELT_W + inset, y)
  }
}

let tableLayer: HTMLCanvasElement | null = null

const tableArt = (): HTMLCanvasElement | null => {
  if (tableLayer) return tableLayer
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS.width
  canvas.height = CANVAS.height
  const context = canvas.getContext('2d')
  if (!context) return null
  drawRails(context)
  drawFelt(context)
  drawPockets(context)
  drawDiamonds(context)
  tableLayer = canvas
  return canvas
}

const BALL_RADIUS_PX = BALL.radius * K

export { BALL_RADIUS_PX, tableArt, toMeters, toPx }
