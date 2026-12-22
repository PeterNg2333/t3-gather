import type { Pocket, Segment } from './billiards.types.ts'
import { TABLE } from './constants.ts'

const W = TABLE.width
const H = TABLE.height
const MID = W / 2

const segment = (ax: number, ay: number, bx: number, by: number): Segment => ({ ax, ay, bx, by })

const flipY = (s: Segment): Segment => segment(s.ax, H - s.ay, s.bx, H - s.by)
const flipX = (s: Segment): Segment => segment(W - s.ax, s.ay, W - s.bx, s.by)

const BOTTOM_LEFT_SEGMENTS: readonly Segment[] = [
  segment(TABLE.cornerJaw, 0, MID - TABLE.sideJaw, 0),
  segment(TABLE.cornerJaw, 0, TABLE.cornerThroat, -TABLE.cornerThroat),
  segment(0, TABLE.cornerJaw, -TABLE.cornerThroat, TABLE.cornerThroat),
  segment(MID - TABLE.sideJaw, 0, MID - TABLE.sideThroatX, -TABLE.sideThroatY),
]

const LEFT_RAIL = segment(0, TABLE.cornerJaw, 0, H - TABLE.cornerJaw)

const buildCushions = (): Segment[] => {
  const bottom = [...BOTTOM_LEFT_SEGMENTS, ...BOTTOM_LEFT_SEGMENTS.map(flipX)]
  return [...bottom, ...bottom.map(flipY), LEFT_RAIL, flipX(LEFT_RAIL)]
}

const CUSHIONS: readonly Segment[] = buildCushions()

const POCKETS: readonly Pocket[] = [
  { id: 0, x: 0, y: 0, radius: TABLE.cornerPocketRadius },
  { id: 1, x: MID, y: -TABLE.sidePocketDrop, radius: TABLE.sidePocketRadius },
  { id: 2, x: W, y: 0, radius: TABLE.cornerPocketRadius },
  { id: 3, x: 0, y: H, radius: TABLE.cornerPocketRadius },
  { id: 4, x: MID, y: H + TABLE.sidePocketDrop, radius: TABLE.sidePocketRadius },
  { id: 5, x: W, y: H, radius: TABLE.cornerPocketRadius },
]

const pocketAt = (x: number, y: number, pocketScale = 1): Pocket | null => {
  for (const pocket of POCKETS) {
    const dx = x - pocket.x
    const dy = y - pocket.y
    const radius = pocket.radius * pocketScale
    if (dx * dx + dy * dy < radius * radius) return pocket
  }
  return null
}

export { CUSHIONS, POCKETS, pocketAt }
