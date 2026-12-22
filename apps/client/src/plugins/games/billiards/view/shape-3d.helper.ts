import type { PathPoint } from '@/plugins/games/billiards/model/billiards.types.ts'
import { clipPolygon3D, type Camera3D, type Vec3 } from './camera-3d.helper.ts'

const atHeight = (points: readonly PathPoint[], z: number): Vec3[] =>
  points.map(({ x, y }) => ({ x, y, z }))

const addShape3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  points: readonly Vec3[],
): boolean => {
  const poly = clipPolygon3D(camera, points)
  if (poly.length < 3) return false
  ctx.moveTo(poly[0].x, poly[0].y)
  for (let i = 1; i < poly.length; i += 1) ctx.lineTo(poly[i].x, poly[i].y)
  ctx.closePath()
  return true
}

const fillShape3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  points: readonly Vec3[],
  fill: string | CanvasGradient,
  stroke?: string,
): void => {
  ctx.beginPath()
  if (!addShape3D(ctx, camera, points)) return
  ctx.fillStyle = fill
  ctx.fill()
  if (!stroke) return
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.5
  ctx.stroke()
}

const facesCamera = (camera: Camera3D, on: PathPoint, normalX: number, normalY: number): boolean =>
  (camera.eye.x - on.x) * normalX + (camera.eye.y - on.y) * normalY > 0

const fillWall3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  a: PathPoint,
  b: PathPoint,
  heights: { bottom: number; top: number },
  fill: string,
): void => {
  fillShape3D(
    ctx,
    camera,
    [
      { x: a.x, y: a.y, z: heights.bottom },
      { x: b.x, y: b.y, z: heights.bottom },
      { x: b.x, y: b.y, z: heights.top },
      { x: a.x, y: a.y, z: heights.top },
    ],
    fill,
    fill,
  )
}

export { addShape3D, atHeight, facesCamera, fillShape3D, fillWall3D }
