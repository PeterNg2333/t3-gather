import type { PathPoint } from '@/plugins/games/billiards/model/billiards.types.ts'
import { TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { project3D, type Camera3D } from './camera-3d.helper.ts'
import { TABLE_3D, TABLE_3D_COLORS, TABLE_COLORS } from './render.constants.ts'
import { atHeight, facesCamera, fillShape3D, fillWall3D } from './shape-3d.helper.ts'

const W = TABLE.width
const H = TABLE.height
const MID = W / 2

const mirrorX = (points: readonly PathPoint[]): PathPoint[] =>
  points.map(({ x, y }) => ({ x: W - x, y }))
const mirrorY = (points: readonly PathPoint[]): PathPoint[] =>
  points.map(({ x, y }) => ({ x, y: H - y }))

const withMirrors = (long: PathPoint[], short: PathPoint[]): PathPoint[][] => [
  long,
  mirrorX(long),
  mirrorY(long),
  mirrorX(mirrorY(long)),
  short,
  mirrorX(short),
]

const CUSHION_BLOCKS = withMirrors(
  [
    { x: TABLE.cornerJaw, y: 0 },
    { x: MID - TABLE.sideJaw, y: 0 },
    { x: MID - TABLE.sideThroatX, y: -TABLE.sideThroatY },
    { x: TABLE.cornerThroat, y: -TABLE.cornerThroat },
  ],
  [
    { x: 0, y: TABLE.cornerJaw },
    { x: 0, y: H - TABLE.cornerJaw },
    { x: -TABLE.cornerThroat, y: H - TABLE.cornerThroat },
    { x: -TABLE.cornerThroat, y: TABLE.cornerThroat },
  ],
)

const { railWidth, railInset, cornerCasting, sideCasting } = TABLE_3D

const WOOD_PLANKS = withMirrors(
  [
    { x: cornerCasting, y: -railInset },
    { x: MID - sideCasting, y: -railInset },
    { x: MID - sideCasting, y: -railWidth },
    { x: cornerCasting, y: -railWidth },
  ],
  [
    { x: -railInset, y: cornerCasting },
    { x: -railInset, y: H - cornerCasting },
    { x: -railWidth, y: H - cornerCasting },
    { x: -railWidth, y: cornerCasting },
  ],
)

const FRAME: readonly PathPoint[] = [
  { x: -railWidth, y: -railWidth },
  { x: W + railWidth, y: -railWidth },
  { x: W + railWidth, y: H + railWidth },
  { x: -railWidth, y: H + railWidth },
]

const DIAMONDS: readonly PathPoint[] = [
  ...TABLE_3D.longDiamonds.flatMap((slot) => {
    const x = (W * slot) / 8
    return [
      { x, y: -TABLE_3D.diamondInset },
      { x, y: H + TABLE_3D.diamondInset },
    ]
  }),
  ...TABLE_3D.shortDiamonds.flatMap((slot) => {
    const y = (H * slot) / 4
    return [
      { x: -TABLE_3D.diamondInset, y },
      { x: W + TABLE_3D.diamondInset, y },
    ]
  }),
]

const centerOf = (points: readonly PathPoint[]): PathPoint => ({
  x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
  y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
})

const drawOutwardWalls = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  outline: readonly PathPoint[],
  heights: { bottom: number; top: number },
  fill: string,
): void => {
  const center = centerOf(outline)
  outline.forEach((a, index) => {
    const b = outline[(index + 1) % outline.length]
    const edgeX = b.y - a.y
    const edgeY = a.x - b.x
    const sign = edgeX * (a.x - center.x) + edgeY * (a.y - center.y) > 0 ? 1 : -1
    if (!facesCamera(camera, a, edgeX * sign, edgeY * sign)) return
    fillWall3D(ctx, camera, a, b, heights, fill)
  })
}

const drawCushions3D = (ctx: CanvasRenderingContext2D, camera: Camera3D): void => {
  const top = TABLE_3D.cushionHeight
  for (const block of CUSHION_BLOCKS) {
    drawOutwardWalls(
      ctx,
      camera,
      block,
      { bottom: 0, top: top * TABLE_3D.noseRatio },
      TABLE_3D_COLORS.cushionUnder,
    )
    drawOutwardWalls(
      ctx,
      camera,
      block,
      { bottom: top * TABLE_3D.noseRatio, top },
      TABLE_3D_COLORS.cushionFace,
    )
    const [noseA, noseB, backB, backA] = block
    fillShape3D(
      ctx,
      camera,
      [...atHeight([noseA, noseB], top), ...atHeight([backB, backA], TABLE_3D.railHeight)],
      TABLE_3D_COLORS.cushionTop,
      TABLE_3D_COLORS.cushionTop,
    )
  }
}

const drawPlanks3D = (ctx: CanvasRenderingContext2D, camera: Camera3D): void => {
  for (const plank of WOOD_PLANKS) {
    fillShape3D(
      ctx,
      camera,
      atHeight(plank, TABLE_3D.railHeight),
      TABLE_3D_COLORS.wood,
      TABLE_3D_COLORS.woodEdge,
    )
  }
  ctx.fillStyle = TABLE_COLORS.diamond
  for (const diamond of DIAMONDS) {
    const p = project3D(camera, { ...diamond, z: TABLE_3D.railHeight })
    if (!p) continue
    ctx.beginPath()
    ctx.arc(p.x, p.y, Math.max(2, (0.007 / p.depth) * camera.focal), 0, Math.PI * 2)
    ctx.fill()
  }
}

const drawApron3D = (ctx: CanvasRenderingContext2D, camera: Camera3D): void => {
  drawOutwardWalls(
    ctx,
    camera,
    FRAME,
    { bottom: TABLE_3D.apronDrop, top: TABLE_3D.railHeight },
    TABLE_3D_COLORS.apron,
  )
}

export { drawApron3D, drawCushions3D, drawPlanks3D }
