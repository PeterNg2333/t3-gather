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

const BLUSH_FACES = new Set([2, 4, 5, 6])
const SMILE_FACES = new Set([1, 4, 5])

const stepSign = (step: number): number => {
  if (step === 1) return 1
  return step === 2 ? -1 : 0
}

const drawHead = (pen: PixelPen, skin: ShadeRamp, facing: Facing): void => {
  if (facing === 'left' || facing === 'right') {
    box(pen, 9, 9, 14, 14, skin.base)
    hline(pen, 10, 21, 12, skin.shade)
    px(pen, 13, 17, skin.shade)
    return
  }
  box(pen, 8, 9, 16, 14, skin.base)
  hline(pen, 9, 21, 14, skin.shade)
  px(pen, 7, 16, OUTLINE)
  px(pen, 7, 17, OUTLINE)
  px(pen, 8, 16, skin.shade)
  px(pen, 24, 16, OUTLINE)
  px(pen, 24, 17, OUTLINE)
  px(pen, 23, 16, skin.shade)
}

const drawEyePair = (pen: PixelPen, style: number, skin: ShadeRamp): void => {
  if (style === 3 || style === 7) {
    rect(pen, 11, 17, 2, 2, OUTLINE)
    rect(pen, 19, 17, 2, 2, OUTLINE)
    hline(pen, 11, 16, 2, skin.deep)
    hline(pen, 19, 16, 2, skin.deep)
    return
  }
  const eyes: readonly [number, boolean][] = [
    [11, style === 5],
    [19, style === 4 || style === 5],
  ]
  for (const [x, closed] of eyes) {
    if (closed) {
      hline(pen, x, 17, 3, OUTLINE)
      continue
    }
    rect(pen, x, 16, 2, 3, OUTLINE)
    px(pen, x, 16, '#ffffff')
    if (style === 6) px(pen, x + 1, 18, '#ffe07d')
  }
}

const drawFace = (pen: PixelPen, style: number, skin: ShadeRamp, facing: Facing): void => {
  if (facing === 'up') return
  if (facing === 'left' || facing === 'right') {
    rect(pen, 19, 16, 2, 3, OUTLINE)
    px(pen, 19, 16, '#ffffff')
    if (BLUSH_FACES.has(style)) rect(pen, 17, 19, 2, 1, '#f29aa4')
    px(pen, 20, 20, skin.deep)
    return
  }
  drawEyePair(pen, style, skin)
  if (BLUSH_FACES.has(style)) {
    rect(pen, 9, 19, 2, 1, '#f29aa4')
    rect(pen, 21, 19, 2, 1, '#f29aa4')
  }
  if (SMILE_FACES.has(style)) {
    hline(pen, 14, 20, 4, skin.deep)
    px(pen, 15, 21, '#e87a84')
    px(pen, 16, 21, '#e87a84')
    return
  }
  hline(pen, 15, 20, 2, skin.deep)
}

const drawLegsAndShoes = (
  pen: PixelPen,
  bottomStyle: number,
  bottom: ShadeRamp,
  skin: ShadeRamp,
  facing: Facing,
  step: number,
): void => {
  const leftLift = step === 1 ? -1 : 0
  const rightLift = step === 2 ? -1 : 0
  const shoe = '#362d2a'
  if (facing === 'left' || facing === 'right') {
    const stride = stepSign(step) * -2
    box(pen, 13 + stride, 35, 5, 9, bottom.shade)
    box(pen, 13 - stride, 35, 5, 9, bottom.base)
    box(pen, 12 - stride, 42, 7, 4, shoe)
    return
  }
  if (bottomStyle === 3 || bottomStyle === 4) {
    const skirtH = bottomStyle === 4 ? 9 : 6
    box(pen, 9, 34, 14, skirtH, bottom.base)
    hline(pen, 10, 34 + skirtH - 2, 12, bottom.shade)
    vline(pen, 13, 35, skirtH - 2, bottom.shade)
    vline(pen, 18, 35, skirtH - 2, bottom.shade)
    box(pen, 11, 34 + skirtH - 1 + leftLift, 4, 11 - skirtH, skin.base)
    box(pen, 17, 34 + skirtH - 1 + rightLift, 4, 11 - skirtH, skin.base)
  } else {
    const legH = bottomStyle === 2 ? 5 : 9
    box(pen, 10, 34 + leftLift, 6, legH, bottom.base)
    box(pen, 16, 34 + rightLift, 6, legH, bottom.base)
    if (bottomStyle === 2) {
      box(pen, 11, 38 + leftLift, 4, 5, skin.base)
      box(pen, 17, 38 + rightLift, 4, 5, skin.base)
    }
  }
  box(pen, 10, 42 + leftLift, 5, 4, shoe)
  box(pen, 17, 42 + rightLift, 5, 4, shoe)
}

type TopDetailDrawer = (pen: PixelPen, top: ShadeRamp) => void

const TOP_DETAILS: Readonly<Record<number, TopDetailDrawer>> = {
  0: (pen, top) => {
    box(pen, 12, 29, 8, 5, top.shade)
    vline(pen, 14, 24, 3, top.light)
    vline(pen, 17, 24, 3, top.light)
  },
  2: (pen) => rect(pen, 14, 24, 4, 10, '#f8f5ef'),
  3: (pen, top) => {
    vline(pen, 15, 24, 10, OUTLINE)
    vline(pen, 16, 24, 10, top.light)
  },
  4: (pen) => {
    hline(pen, 10, 27, 12, '#f8f5ef')
    hline(pen, 10, 31, 12, '#f8f5ef')
  },
  5: (pen) => {
    rect(pen, 14, 24, 4, 10, '#f8f5ef')
    rect(pen, 15, 25, 2, 7, '#c24646')
  },
  6: (pen) => {
    vline(pen, 12, 24, 10, '#4c6b9c')
    vline(pen, 19, 24, 10, '#4c6b9c')
    rect(pen, 12, 29, 8, 6, '#4c6b9c')
  },
  7: (pen, top) => {
    box(pen, 8, 32, 16, 7, top.base)
    hline(pen, 9, 37, 14, top.shade)
  },
}

const drawTop = (
  pen: PixelPen,
  style: number,
  top: ShadeRamp,
  skin: ShadeRamp,
  facing: Facing,
  step: number,
): void => {
  const swing = stepSign(step)
  if (facing === 'left' || facing === 'right') {
    box(pen, 10, 23, 12, 13, top.base)
    hline(pen, 11, 24, 10, top.light)
    hline(pen, 11, 34, 10, top.shade)
    box(pen, 13 + swing, 26, 5, 8, top.shade)
    box(pen, 14 + swing, 32, 3, 3, skin.base)
    return
  }
  box(pen, 9, 23, 14, 13, top.base)
  hline(pen, 10, 24, 12, top.light)
  hline(pen, 10, 34, 12, top.shade)
  box(pen, 7, 25 + swing, 3, 8, top.shade)
  box(pen, 22, 25 - swing, 3, 8, top.shade)
  box(pen, 7, 32 + swing, 3, 3, skin.base)
  box(pen, 22, 32 - swing, 3, 3, skin.base)
  if (facing === 'up') {
    if (style === 0) box(pen, 11, 23, 10, 5, top.shade)
    return
  }
  TOP_DETAILS[style]?.(pen, top)
}

type AccessoryDrawer = (pen: PixelPen, facing: Facing) => void

const drawLensPair = (pen: PixelPen, shaded: boolean, facing: Facing): void => {
  if (facing === 'up') return
  const lens = shaded ? '#293040' : '#d6eef8'
  const frame = shaded ? '#d9a441' : '#262220'
  if (facing === 'left' || facing === 'right') {
    box(pen, 17, 15, 6, 5, lens, frame)
    hline(pen, 12, 17, 5, frame)
    return
  }
  box(pen, 9, 15, 6, 5, lens, frame)
  box(pen, 17, 15, 6, 5, lens, frame)
  hline(pen, 15, 17, 2, frame)
}

const ACCESSORY_DRAWERS: Readonly<Record<number, AccessoryDrawer>> = {
  1: (pen, facing) => drawLensPair(pen, false, facing),
  2: (pen, facing) => drawLensPair(pen, true, facing),
  3: (pen, facing) => {
    box(pen, 7, 5, 18, 6, '#d14343')
    hline(pen, 9, 6, 14, '#f07171')
    hline(pen, facing === 'up' ? 9 : 6, 10, facing === 'up' ? 14 : 20, OUTLINE)
  },
  4: (pen) => {
    box(pen, 11, 4, 4, 4, '#e65c7b')
    box(pen, 17, 4, 4, 4, '#e65c7b')
    box(pen, 14, 5, 4, 3, '#ff9fb4')
  },
  5: (pen) => {
    hline(pen, 8, 4, 16, '#38455c')
    box(pen, 6, 13, 3, 7, '#4f86f7')
    box(pen, 23, 13, 3, 7, '#4f86f7')
  },
  6: (pen) => {
    box(pen, 7, 2, 5, 5, '#3b3330')
    box(pen, 20, 2, 5, 5, '#3b3330')
    px(pen, 9, 4, '#f5a3b7')
    px(pen, 22, 4, '#f5a3b7')
  },
  7: (pen) => {
    box(pen, 11, 2, 10, 5, '#f5c242')
    px(pen, 12, 1, OUTLINE)
    px(pen, 16, 1, OUTLINE)
    px(pen, 20, 1, OUTLINE)
    px(pen, 16, 4, '#e64d5e')
  },
  8: (pen, facing) => {
    box(pen, 9, 22, 14, 4, '#d94c4c')
    hline(pen, 10, 23, 12, '#f58484')
    if (facing !== 'up') box(pen, 18, 25, 4, 6, '#d94c4c')
  },
}

const drawAccessory = (pen: PixelPen, style: number, facing: Facing): void => {
  ACCESSORY_DRAWERS[style]?.(pen, facing)
}

export { drawAccessory, drawEyePair, drawFace, drawHead, drawLegsAndShoes, drawTop }
