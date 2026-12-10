import type Phaser from 'phaser'
import { drawGlyph } from '@/engine/fx/fx-sprite.helper.ts'
import type { FxMotif } from '@/shared/lobby/fx/fx.types.ts'

type Graphics = Phaser.GameObjects.Graphics
type Point = { x: number; y: number }

interface FloorClip {
  floor: (x: number, y: number) => boolean
  step: number
}

interface FloorCircleStyle {
  tint: number
  motif: FxMotif
  turn: number
}

const FLOOR_MARK = {
  samples: 48,
  coneSamples: 12,
  fillAlpha: 0.18,
  lineAlpha: 0.75,
  lineWidth: 2,
  runeShare: 0.82,
  tickShare: 0.92,
  ticks: 16,
  glyphs: 6,
  glyphShare: 0.62,
  glyphSizeShare: 0.09,
  glyphMinPx: 3,
  glyphMaxPx: 8,
} as const

const TURN = Math.PI * 2

const pointAt = (center: Point, angle: number, distance: number): Point => ({
  x: center.x + Math.cos(angle) * distance,
  y: center.y + Math.sin(angle) * distance,
})

const fillAndStroke = (graphics: Graphics, points: readonly Point[]) => {
  graphics.beginPath()
  points.forEach((point, index) =>
    index === 0 ? graphics.moveTo(point.x, point.y) : graphics.lineTo(point.x, point.y),
  )
  graphics.closePath().fillPath().strokePath()
}

const floorReach = (
  center: Point,
  angle: number,
  limit: number,
  clip: FloorClip | null,
): number => {
  if (!clip) return limit
  for (let distance = clip.step; distance <= limit; distance += clip.step) {
    const probe = pointAt(center, angle, distance)
    if (!clip.floor(probe.x, probe.y)) return Math.max(0, distance - clip.step)
  }
  return limit
}

const floorRadii = (center: Point, radius: number, clip: FloorClip | null): number[] =>
  Array.from({ length: FLOOR_MARK.samples }, (_, index) =>
    floorReach(center, (index / FLOOR_MARK.samples) * TURN, radius, clip),
  )

const radiusAt = (radii: readonly number[], angle: number): number => {
  const total = radii.length
  const index = Math.round((angle / TURN) * total) % total
  return radii[(index + total) % total] ?? 0
}

const strokeClippedRing = (
  graphics: Graphics,
  center: Point,
  ring: number,
  radii: readonly number[],
) => {
  let open = false
  graphics.beginPath()
  for (let index = 0; index <= radii.length; index += 1) {
    const angle = (index / radii.length) * TURN
    if (ring > radiusAt(radii, angle)) {
      open = false
      continue
    }
    const point = pointAt(center, angle, ring)
    if (open) graphics.lineTo(point.x, point.y)
    else graphics.moveTo(point.x, point.y)
    open = true
  }
  graphics.strokePath()
}

const drawTicks = (
  graphics: Graphics,
  center: Point,
  radius: number,
  radii: number[],
  turn: number,
) => {
  const { runeShare, tickShare, ticks } = FLOOR_MARK
  for (let tick = 0; tick < ticks; tick += 1) {
    const angle = turn + (tick / ticks) * TURN
    const outer = radius * tickShare
    if (outer > radiusAt(radii, angle)) continue
    const inner = radius * (tick % 2 === 0 ? runeShare : (runeShare + tickShare) / 2)
    const from = pointAt(center, angle, inner)
    const to = pointAt(center, angle, outer)
    graphics.lineBetween(from.x, from.y, to.x, to.y)
  }
}

const drawGlyphs = (
  graphics: Graphics,
  center: Point,
  radius: number,
  radii: number[],
  style: FloorCircleStyle,
) => {
  const { glyphs, glyphShare, glyphSizeShare, glyphMinPx, glyphMaxPx, lineAlpha } = FLOOR_MARK
  const size = Math.min(glyphMaxPx, Math.max(glyphMinPx, radius * glyphSizeShare))
  const distance = radius * glyphShare
  for (let index = 0; index < glyphs; index += 1) {
    const angle = (index / glyphs) * TURN - style.turn
    if (distance + size > radiusAt(radii, angle)) continue
    const at = pointAt(center, angle, distance)
    drawGlyph(graphics, style.motif, at.x, at.y, size, style.tint, lineAlpha)
  }
}

const drawFloorCircle = (
  graphics: Graphics,
  center: Point,
  radius: number,
  radii: number[],
  style: FloorCircleStyle,
) => {
  const { fillAlpha, lineAlpha, lineWidth, runeShare } = FLOOR_MARK
  const outline = radii.map((distance, index) =>
    pointAt(center, (index / radii.length) * TURN, distance),
  )
  graphics.clear().fillStyle(style.tint, fillAlpha).lineStyle(lineWidth, style.tint, lineAlpha)
  fillAndStroke(graphics, outline)
  graphics.lineStyle(1, style.tint, lineAlpha * 0.8)
  strokeClippedRing(graphics, center, radius * runeShare, radii)
  drawTicks(graphics, center, radius, radii, style.turn)
  drawGlyphs(graphics, center, radius, radii, style)
}

const floorConePoints = (
  origin: Point,
  angle: number,
  spread: number,
  reach: number,
  clip: FloorClip | null,
): Point[] => {
  const arc = Array.from({ length: FLOOR_MARK.coneSamples + 1 }, (_, index) => {
    const sweep = angle - spread + (2 * spread * index) / FLOOR_MARK.coneSamples
    return pointAt(origin, sweep, floorReach(origin, sweep, reach, clip))
  })
  return [origin, ...arc]
}

export { drawFloorCircle, fillAndStroke, FLOOR_MARK, floorConePoints, floorRadii }
export type { FloorCircleStyle, FloorClip }
