import { CUE_BALL_ID, EIGHT_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { conjugate, rotate, type Quaternion, type Vector3 } from './orientation.helper.ts'
import { BALL_COLORS, BALL_MARKS, LIGHT } from './render.constants.ts'

type Rgb = [number, number, number]

const WHITE: Rgb = [247, 243, 232]
const LIGHT_LENGTH = Math.hypot(LIGHT.x, LIGHT.y, LIGHT.z)
const LX = LIGHT.x / LIGHT_LENGTH
const LY = LIGHT.y / LIGHT_LENGTH
const LZ = LIGHT.z / LIGHT_LENGTH
const HALF_LENGTH = Math.hypot(LX, LY, LZ + 1)
const HX = LX / HALF_LENGTH
const HY = LY / HALF_LENGTH
const HZ = (LZ + 1) / HALF_LENGTH

const hexToRgb = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

const baseColor = (id: number): Rgb => {
  if (id === CUE_BALL_ID) return WHITE
  const key = id > EIGHT_BALL_ID ? id - EIGHT_BALL_ID : id
  return hexToRgb(BALL_COLORS[key] ?? BALL_COLORS[EIGHT_BALL_ID])
}

const surfaceColor = (id: number, body: Vector3, color: Rgb): Rgb => {
  if (id === CUE_BALL_ID) return WHITE
  if (id > EIGHT_BALL_ID) {
    if (body[0] > BALL_MARKS.numberCap) return WHITE
    return Math.abs(body[2]) < BALL_MARKS.stripeHalfWidth ? color : WHITE
  }
  return Math.abs(body[2]) > BALL_MARKS.numberCap ? WHITE : color
}

const numberAxis = (id: number): Vector3 => (id > EIGHT_BALL_ID ? [1, 0, 0] : [0, 0, 1])

interface SpriteCanvas {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  image: ImageData
}

const sprites = new Map<number, SpriteCanvas>()

const spriteOfSize = (size: number): SpriteCanvas | null => {
  const cached = sprites.get(size)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null
  const sprite = { canvas, context, image: context.createImageData(size, size) }
  sprites.set(size, sprite)
  return sprite
}

const shade = (color: Rgb, nx: number, ny: number, nz: number): Rgb => {
  const diffuse = LIGHT.ambient + LIGHT.diffuse * Math.max(0, nx * LX + ny * LY + nz * LZ)
  const spec = LIGHT.gloss * 255 * Math.max(0, nx * HX + ny * HY + nz * HZ) ** LIGHT.shine
  return [
    Math.min(255, color[0] * diffuse + spec),
    Math.min(255, color[1] * diffuse + spec),
    Math.min(255, color[2] * diffuse + spec),
  ]
}

const paintPixels = (sprite: SpriteCanvas, id: number, orientation: Quaternion): void => {
  const { data, width } = sprite.image
  const half = width / 2
  const inverse = conjugate(orientation)
  const color = baseColor(id)
  for (let py = 0; py < width; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const nx = (px + 0.5 - half) / half
      const ny = (half - py - 0.5) / half
      const r2 = nx * nx + ny * ny
      const offset = (py * width + px) * 4
      if (r2 > 1) {
        data[offset + 3] = 0
        continue
      }
      const nz = Math.sqrt(1 - r2)
      const lit = shade(surfaceColor(id, rotate(inverse, [nx, ny, nz]), color), nx, ny, nz)
      data[offset] = lit[0]
      data[offset + 1] = lit[1]
      data[offset + 2] = lit[2]
      data[offset + 3] = Math.min(255, (1 - r2) * half * 255 * 4)
    }
  }
}

const drawNumber = (
  context: CanvasRenderingContext2D,
  id: number,
  orientation: Quaternion,
  center: { x: number; y: number; radius: number },
): void => {
  if (id === CUE_BALL_ID) return
  const axis = rotate(orientation, numberAxis(id))
  const sign = id < EIGHT_BALL_ID + 1 && axis[2] < 0 ? -1 : 1
  const facing = axis[2] * sign
  if (facing < BALL_MARKS.numberMinFacing) return
  const fontSize = center.radius * 2 * BALL_MARKS.numberFont * facing
  context.fillStyle = '#111'
  context.font = `700 ${fontSize}px system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const x = center.x + axis[0] * sign * center.radius
  const y = center.y - axis[1] * sign * center.radius
  context.fillText(String(id), x, y + fontSize * 0.04)
}

const drawBall = (
  context: CanvasRenderingContext2D,
  id: number,
  orientation: Quaternion,
  center: { x: number; y: number; radius: number },
): void => {
  const size = Math.max(8, Math.round(center.radius * 2))
  const sprite = spriteOfSize(size)
  if (!sprite) return
  paintPixels(sprite, id, orientation)
  sprite.context.putImageData(sprite.image, 0, 0)
  context.drawImage(sprite.canvas, center.x - size / 2, center.y - size / 2)
  drawNumber(context, id, orientation, center)
}

export { drawBall }
