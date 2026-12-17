import type { Facing } from '@/shared/types.ts'
import {
  OUTLINE,
  box,
  hline,
  px,
  rect,
  vline,
  type PixelPen,
  type ShadeRamp,
} from './modular-avatar-palette.helper.ts'

const drawBackLong = (pen: PixelPen, hair: ShadeRamp, yBottom: number, wide = false): void => {
  const x = wide ? 6 : 7
  const w = wide ? 20 : 18
  box(pen, x, 13, w, yBottom - 13, hair.shade)
  rect(pen, x + 2, 14, w - 4, yBottom - 16, hair.base)
  vline(pen, x + 2, 16, yBottom - 18, hair.shade)
  vline(pen, x + w - 3, 16, yBottom - 18, hair.shade)
}

const crownTopY = (style: number): number => {
  if (style === 2) return 7
  return style === 12 ? 3 : 5
}

const drawCrownBase = (pen: PixelPen, hair: ShadeRamp, topY = 5): void => {
  hline(pen, 10, topY, 12, OUTLINE)
  hline(pen, 8, topY + 1, 16, OUTLINE)
  rect(pen, 7, topY + 2, 18, 7, OUTLINE)
  hline(pen, 10, topY + 1, 12, hair.base)
  hline(pen, 8, topY + 2, 16, hair.base)
  rect(pen, 8, topY + 3, 16, 5, hair.base)
  hline(pen, 10, topY + 2, 10, hair.light)
  hline(pen, 9, topY + 3, 3, hair.light)
}

const drawTopOrnament = (pen: PixelPen, style: number, hair: ShadeRamp): void => {
  if (style === 7) {
    box(pen, 12, 2, 8, 5, hair.base)
    hline(pen, 14, 3, 4, hair.light)
    return
  }
  if (style === 8) {
    box(pen, 5, 3, 6, 6, hair.base)
    box(pen, 21, 3, 6, 6, hair.base)
    px(pen, 7, 4, hair.light)
    px(pen, 23, 4, hair.light)
    return
  }
  if (style === 13) {
    vline(pen, 15, 2, 4, OUTLINE)
    px(pen, 16, 3, hair.light)
  }
}

type HairDrawer = (pen: PixelPen, style: number, hair: ShadeRamp) => void

const SIDE_BACK_DRAWER: HairDrawer = (pen, style, hair) => {
  if (style === 5 || style === 6 || style === 11) {
    const length = style === 6 ? 15 : 21
    box(pen, 7, 13, 10, length, hair.shade)
    rect(pen, 9, 14, 6, length - 2, hair.base)
  }
  if (style === 9 || style === 10) {
    box(pen, 4, 14, 6, style === 10 ? 15 : 13, hair.base)
    rect(pen, 5, 16, 4, 3, hair.light)
  }
}

const FRONT_BACK_DRAWER: HairDrawer = (pen, style, hair) => {
  if (style === 4) drawBackLong(pen, hair, 25)
  if (style === 5 || style === 11) drawBackLong(pen, hair, 35, true)
  if (style === 6) drawBackLong(pen, hair, 29, true)
  if (style === 7) drawBackLong(pen, hair, 30)
  if (style === 9) {
    box(pen, 4, 15, 5, 14, hair.base)
    box(pen, 23, 15, 5, 14, hair.base)
    rect(pen, 5, 17, 2, 10, hair.shade)
    rect(pen, 25, 17, 2, 10, hair.shade)
  }
  if (style === 10) {
    box(pen, 11, 5, 10, 6, hair.base)
    rect(pen, 13, 6, 6, 2, hair.light)
  }
}

const HAIR_BACK_DRAWERS: Readonly<Record<Facing, HairDrawer>> = {
  down: FRONT_BACK_DRAWER,
  up: FRONT_BACK_DRAWER,
  left: SIDE_BACK_DRAWER,
  right: SIDE_BACK_DRAWER,
}

const SIDE_FRONT_DRAWER: HairDrawer = (pen, style, hair) => {
  const topY = crownTopY(style)
  hline(pen, 10, topY, 12, OUTLINE)
  rect(pen, 8, topY + 1, 16, 9, OUTLINE)
  rect(pen, 9, topY + 2, 14, 7, hair.base)
  hline(pen, 11, topY + 2, 8, hair.light)
  rect(pen, 8, topY + 8, 9, 8, OUTLINE)
  rect(pen, 9, topY + 8, 7, 7, hair.base)
  rect(pen, 9, topY + 12, 4, 3, hair.shade)
  if (style === 3) {
    px(pen, 11, topY - 1, OUTLINE)
    px(pen, 15, topY - 1, OUTLINE)
    px(pen, 19, topY - 1, OUTLINE)
    px(pen, 15, topY, hair.light)
  }
  if (style === 7) box(pen, 12, 2, 7, 5, hair.base)
  if (style === 8) box(pen, 13, 2, 7, 6, hair.base)
  if (style === 13) {
    vline(pen, 15, 2, 4, OUTLINE)
    px(pen, 16, 3, hair.light)
  }
}

const BACK_HEIGHT_BY_STYLE: Readonly<Record<number, number>> = {
  4: 19,
  5: 26,
  6: 22,
  11: 26,
}

const UP_FRONT_DRAWER: HairDrawer = (pen, style, hair) => {
  const topY = crownTopY(style)
  const h = BACK_HEIGHT_BY_STYLE[style] ?? 16
  hline(pen, 10, topY, 12, OUTLINE)
  rect(pen, 7, topY + 1, 18, h, OUTLINE)
  rect(pen, 8, topY + 2, 16, h - 2, hair.base)
  hline(pen, 10, topY + 2, 12, hair.light)
  hline(pen, 9, topY + h - 3, 14, hair.shade)
  drawTopOrnament(pen, style, hair)
  if (style === 10) {
    box(pen, 12, 9, 8, 14, hair.base)
    hline(pen, 13, 10, 6, hair.light)
  }
  if (style === 11) hline(pen, 10, 15, 12, hair.deep)
}

const DOWN_FRONT_DRAWER: HairDrawer = (pen, style, hair) => {
  if (style === 2) {
    drawCrownBase(pen, hair, 7)
    hline(pen, 9, 13, 14, hair.shade)
    return
  }
  if (style === 12) {
    box(pen, 5, 3, 22, 12, hair.base)
    rect(pen, 7, 5, 18, 3, hair.light)
    hline(pen, 7, 13, 18, hair.shade)
    return
  }
  drawCrownBase(pen, hair, 5)
  rect(pen, 7, 11, 2, 7, OUTLINE)
  rect(pen, 23, 11, 2, 7, OUTLINE)
  vline(pen, 8, 11, 6, hair.base)
  vline(pen, 23, 11, 6, hair.base)
  if (style === 0 || style === 13) {
    rect(pen, 9, 11, 4, 4, hair.base)
    rect(pen, 14, 11, 4, 3, hair.base)
    rect(pen, 19, 11, 4, 4, hair.base)
    hline(pen, 9, 14, 4, hair.shade)
    hline(pen, 19, 14, 4, hair.shade)
  } else if (style === 1) {
    rect(pen, 9, 11, 9, 4, hair.base)
    rect(pen, 19, 11, 4, 3, hair.base)
    px(pen, 18, 12, hair.shade)
  } else if (style === 3) {
    rect(pen, 9, 11, 14, 3, hair.base)
    for (const x of [9, 13, 17, 21]) {
      rect(pen, x, 3, 2, 3, OUTLINE)
      px(pen, x, 4, hair.light)
    }
  } else {
    rect(pen, 9, 11, 5, 4, hair.base)
    rect(pen, 18, 11, 5, 4, hair.base)
    rect(pen, 14, 11, 4, 3, hair.shade)
  }
  drawTopOrnament(pen, style, hair)
}

const HAIR_FRONT_DRAWERS: Readonly<Record<Facing, HairDrawer>> = {
  down: DOWN_FRONT_DRAWER,
  up: UP_FRONT_DRAWER,
  left: SIDE_FRONT_DRAWER,
  right: SIDE_FRONT_DRAWER,
}

const drawHairBack = (pen: PixelPen, style: number, hair: ShadeRamp, facing: Facing): void =>
  HAIR_BACK_DRAWERS[facing](pen, style, hair)

const drawHairFront = (pen: PixelPen, style: number, hair: ShadeRamp, facing: Facing): void =>
  HAIR_FRONT_DRAWERS[facing](pen, style, hair)

export { drawHairBack, drawHairFront }
