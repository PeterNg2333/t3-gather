interface ShadeRamp {
  readonly base: string
  readonly light: string
  readonly shade: string
  readonly deep: string
}

const OUTLINE = '#231a18'

const clampChannel = (value: number): number => Math.max(0, Math.min(255, Math.round(value)))

const shiftHex = (hex: string, factor: number): string => {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex
  const num = Number.parseInt(clean, 16)
  const r = (num >> 16) & 255
  const g = (num >> 8) & 255
  const b = num & 255
  const adjust = (channel: number) =>
    factor >= 0 ? channel + (255 - channel) * factor : channel * (1 + factor)
  const next =
    (clampChannel(adjust(r)) << 16) | (clampChannel(adjust(g)) << 8) | clampChannel(adjust(b))
  return '#' + next.toString(16).padStart(6, '0')
}

const makeRamp = (hex: string): ShadeRamp => ({
  base: hex,
  light: shiftHex(hex, 0.24),
  shade: shiftHex(hex, -0.22),
  deep: shiftHex(hex, -0.45),
})

interface PixelPen {
  readonly ctx: CanvasRenderingContext2D
  readonly ox: number
  readonly oy: number
  readonly flipX: boolean
}

const px = (pen: PixelPen, x: number, y: number, color: string): void => {
  const rx = pen.flipX ? 31 - x : x
  pen.ctx.fillStyle = color
  pen.ctx.fillRect(pen.ox + rx, pen.oy + y, 1, 1)
}

const rect = (pen: PixelPen, x: number, y: number, w: number, h: number, color: string): void => {
  if (w <= 0 || h <= 0) return
  const rx = pen.flipX ? 32 - x - w : x
  pen.ctx.fillStyle = color
  pen.ctx.fillRect(pen.ox + rx, pen.oy + y, w, h)
}

const hline = (pen: PixelPen, x: number, y: number, w: number, color: string): void =>
  rect(pen, x, y, w, 1, color)

const vline = (pen: PixelPen, x: number, y: number, h: number, color: string): void =>
  rect(pen, x, y, 1, h, color)

const box = (
  pen: PixelPen,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  border = OUTLINE,
): void => {
  rect(pen, x, y, w, h, border)
  if (w > 2 && h > 2) rect(pen, x + 1, y + 1, w - 2, h - 2, fill)
}

export { OUTLINE, box, hline, makeRamp, px, rect, shiftHex, vline }
export type { PixelPen, ShadeRamp }
