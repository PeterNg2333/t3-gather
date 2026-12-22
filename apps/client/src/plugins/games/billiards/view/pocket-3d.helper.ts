import type { PathPoint, Pocket } from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { POCKETS } from '@/plugins/games/billiards/model/table.helper.ts'
import type { Camera3D } from './camera-3d.helper.ts'
import { OVERLAY_COLORS, TABLE_3D, TABLE_3D_COLORS } from './render.constants.ts'
import { addShape3D, atHeight, facesCamera, fillShape3D, fillWall3D } from './shape-3d.helper.ts'

interface PocketShape {
  pocket: Pocket
  disc: PathPoint[]
  backArc: PathPoint[]
  rim: PathPoint[]
  casting: PathPoint[]
}

const arcPoints = (centerY: number, radius: number, from: number, to: number): PathPoint[] =>
  Array.from({ length: TABLE_3D.pocketArcSteps + 1 }, (_, index) => {
    const angle = from + ((to - from) * index) / TABLE_3D.pocketArcSteps
    return { x: Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius }
  })

const cornerOutline = (arc: readonly PathPoint[]): PathPoint[] => {
  const { railWidth: rail, railInset: inset, cornerCasting: reach } = TABLE_3D
  return [
    { x: -rail, y: -rail },
    { x: reach, y: -rail },
    { x: reach, y: -inset },
    ...arc,
    { x: -inset, y: reach },
    { x: -rail, y: reach },
  ]
}

const sideOutline = (arc: readonly PathPoint[]): PathPoint[] => {
  const { railWidth: rail, railInset: inset, sideCasting: reach } = TABLE_3D
  return [
    { x: -reach, y: -rail },
    { x: reach, y: -rail },
    { x: reach, y: -inset },
    ...arc,
    { x: -reach, y: -inset },
  ]
}

const buildPocketShape = (pocket: Pocket): PocketShape => {
  const isSide = pocket.x > 0 && pocket.x < TABLE.width
  const mirrorX = pocket.x > TABLE.width / 2 ? -1 : 1
  const mirrorY = pocket.y > TABLE.height / 2 ? -1 : 1
  const originY = mirrorY === 1 ? 0 : TABLE.height
  const centerY = isSide ? -TABLE.sidePocketDrop : 0
  const lip = Math.asin((TABLE_3D.railInset + centerY) / pocket.radius)
  const end = isSide ? lip - Math.PI : lip - Math.PI * 1.5
  const toTable = (points: readonly PathPoint[]): PathPoint[] =>
    points.map((point) => ({ x: pocket.x + mirrorX * point.x, y: originY + mirrorY * point.y }))
  const backArc = arcPoints(centerY, pocket.radius, -lip, end)
  const collar = arcPoints(centerY, pocket.radius + TABLE_3D.pocketRimWidth, -lip, end)
  return {
    pocket,
    disc: toTable(arcPoints(centerY, pocket.radius, 0, Math.PI * 2)),
    backArc: toTable(backArc),
    rim: toTable([...backArc, ...collar.reverse()]),
    casting: toTable(isSide ? sideOutline(backArc) : cornerOutline(backArc)),
  }
}

const POCKET_SHAPES: readonly PocketShape[] = POCKETS.map(buildPocketShape)

const drawLiner = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  shape: PocketShape,
  ring: readonly PathPoint[],
  band: { bottom: number; top: number; fill: string },
): void => {
  for (let i = 1; i < ring.length; i += 1) {
    const a = ring[i - 1]
    const b = ring[i]
    if (!facesCamera(camera, a, shape.pocket.x - a.x, shape.pocket.y - a.y)) continue
    fillWall3D(ctx, camera, a, b, band, band.fill)
  }
}

const drawPocketWells3D = (ctx: CanvasRenderingContext2D, camera: Camera3D): void => {
  for (const shape of POCKET_SHAPES) {
    const mouth = atHeight(shape.disc, 0)
    fillShape3D(ctx, camera, mouth, TABLE_3D_COLORS.well, TABLE_3D_COLORS.feltLip)
    ctx.save()
    ctx.beginPath()
    if (addShape3D(ctx, camera, mouth)) {
      ctx.clip()
      for (const band of TABLE_3D_COLORS.linerBands) drawLiner(ctx, camera, shape, shape.disc, band)
    }
    ctx.restore()
    drawLiner(ctx, camera, shape, shape.backArc, {
      bottom: 0,
      top: TABLE_3D.railHeight,
      fill: TABLE_3D_COLORS.linerTop,
    })
  }
}

const clipToPocket3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  pocketId: number,
): void => {
  const shape = POCKET_SHAPES[pocketId]
  ctx.beginPath()
  for (let level = 0; level <= TABLE_3D.pocketClipLevels; level += 1) {
    const z = (BALL.radius * 2 * level) / TABLE_3D.pocketClipLevels
    addShape3D(ctx, camera, atHeight(shape.disc, z))
  }
  ctx.clip()
}

const drawCastings3D = (ctx: CanvasRenderingContext2D, camera: Camera3D): void => {
  for (const shape of POCKET_SHAPES) {
    fillShape3D(
      ctx,
      camera,
      atHeight(shape.casting, TABLE_3D.railHeight),
      TABLE_3D_COLORS.brass,
      TABLE_3D_COLORS.brassEdge,
    )
    fillShape3D(
      ctx,
      camera,
      atHeight(shape.rim, TABLE_3D.railHeight + 0.001),
      TABLE_3D_COLORS.leather,
      TABLE_3D_COLORS.leatherEdge,
    )
  }
}

const drawPocketCalls3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  calledPocket: number | null,
): void => {
  ctx.save()
  for (const shape of POCKET_SHAPES) {
    const active = calledPocket === shape.pocket.id
    ctx.strokeStyle = active ? OVERLAY_COLORS.pocketCalled : OVERLAY_COLORS.pocketCall
    ctx.lineWidth = active ? 6 : 4
    ctx.beginPath()
    if (addShape3D(ctx, camera, atHeight(shape.disc, TABLE_3D.railHeight))) ctx.stroke()
  }
  ctx.restore()
}

export { clipToPocket3D, drawCastings3D, drawPocketCalls3D, drawPocketWells3D }
