import type {
  CueClearance,
  PathPoint,
  Prediction,
  SpinTip,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, CUE_BALL_ID, RACK, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { outsideBy } from '@/plugins/games/billiards/model/motion.helper.ts'
import { drawBall } from './ball-sprite.helper.ts'
import { project3D, type Camera3D } from './camera-3d.helper.ts'
import type { Quaternion } from './orientation.helper.ts'
import {
  drawCue3D,
  drawHudBadges3D,
  drawPlacement3D,
  drawPrediction3D,
  strokeSegment3D,
} from './overlay-3d.helper.ts'
import {
  clipToPocket3D,
  drawCastings3D,
  drawPocketCalls3D,
  drawPocketWells3D,
} from './pocket-3d.helper.ts'
import { drawApron3D, drawCushions3D, drawPlanks3D } from './rails-3d.helper.ts'
import { CANVAS, OVERLAY_COLORS, POCKET_DROP, TABLE_3D } from './render.constants.ts'
import { fillShape3D } from './shape-3d.helper.ts'

interface Ball3DPose {
  id: number
  x: number
  y: number
  z: number
  pocketed: boolean
  fallingInto: number | null
}

interface Scene3DInput {
  camera: Camera3D
  poses: readonly Ball3DPose[]
  orientationOf: (id: number) => Quaternion
  aim: PathPoint | null
  power: number
  pullPercent: number | null
  spin: SpinTip
  elevation: number
  clearance: CueClearance | null
  prediction: Prediction | null
  placement: (PathPoint & { ok: boolean }) | null
  lowestBallId: number | null
  legalFirstHit: boolean
  kitchenOnly: boolean
  needsPocketCall: boolean
  calledPocket: number | null
  rolling: boolean
}

const drawBackdrop = (ctx: CanvasRenderingContext2D): void => {
  const bg = ctx.createRadialGradient(
    CANVAS.width / 2,
    CANVAS.height * 0.25,
    120,
    CANVAS.width / 2,
    CANVAS.height * 0.5,
    CANVAS.width * 0.8,
  )
  bg.addColorStop(0, '#1e352e')
  bg.addColorStop(0.55, '#101d19')
  bg.addColorStop(1, '#08100d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS.width, CANVAS.height)
}

const drawFelt3D = (ctx: CanvasRenderingContext2D, camera: Camera3D, kitchenOnly: boolean) => {
  const w = TABLE.width
  const h = TABLE.height
  const bed = TABLE_3D.railInset + 0.01
  const felt = [
    { x: -bed, y: -bed, z: 0 },
    { x: w + bed, y: -bed, z: 0 },
    { x: w + bed, y: h + bed, z: 0 },
    { x: -bed, y: h + bed, z: 0 },
  ]
  const feltGrad = ctx.createLinearGradient(0, CANVAS.height * 0.2, 0, CANVAS.height)
  feltGrad.addColorStop(0, '#196653')
  feltGrad.addColorStop(0.55, '#21836b')
  feltGrad.addColorStop(1, '#1a6b57')
  fillShape3D(ctx, camera, felt, feltGrad)

  if (kitchenOnly) {
    const hx = w * RACK.headStringRatio
    fillShape3D(
      ctx,
      camera,
      [
        { x: 0, y: 0, z: 0.001 },
        { x: hx, y: 0, z: 0.001 },
        { x: hx, y: h, z: 0.001 },
        { x: 0, y: h, z: 0.001 },
      ],
      OVERLAY_COLORS.kitchenFill,
    )
  }

  ctx.save()
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 2
  strokeSegment3D(
    ctx,
    camera,
    { x: w * RACK.headStringRatio, y: 0, z: 0.001 },
    { x: w * RACK.headStringRatio, y: h, z: 0.001 },
  )
  ctx.restore()
}

const drawShadow3D = (ctx: CanvasRenderingContext2D, camera: Camera3D, ball: Ball3DPose) => {
  const drift = 0.006 + ball.z * 0.5
  const ground = project3D(camera, { x: ball.x + drift, y: ball.y - drift, z: 0.002 })
  if (!ground) return
  const r = (BALL.radius / ground.depth) * camera.focal * (1 + ball.z * 3)
  ctx.fillStyle = `rgba(0,0,0,${0.34 / (1 + ball.z * 14)})`
  ctx.beginPath()
  ctx.ellipse(ground.x, ground.y, r * 1.05, r * 0.45, 0, 0, Math.PI * 2)
  ctx.fill()
}

const drawFallingBalls3D = (ctx: CanvasRenderingContext2D, input: Scene3DInput) => {
  const { camera, poses, orientationOf } = input
  for (const ball of poses) {
    if (ball.fallingInto === null) continue
    const proj = project3D(camera, { x: ball.x, y: ball.y, z: BALL.radius + ball.z })
    if (!proj) continue
    const radius = Math.max(4, (BALL.radius / proj.depth) * camera.focal)
    ctx.save()
    clipToPocket3D(ctx, camera, ball.fallingInto)
    drawBall(ctx, ball.id, orientationOf(ball.id), { x: proj.x, y: proj.y, radius })
    const depth = Math.min(1, Math.max(0, -ball.z / (BALL.radius * 3)))
    ctx.fillStyle = `rgba(0,0,0,${depth * POCKET_DROP.shade})`
    ctx.beginPath()
    ctx.arc(proj.x, proj.y, radius + 1, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

const drawBalls3D = (ctx: CanvasRenderingContext2D, input: Scene3DInput) => {
  const { camera, poses, orientationOf, lowestBallId } = input
  const sorted = poses
    .filter((ball) => !ball.pocketed && ball.fallingInto === null)
    .map((ball) => ({
      ball,
      proj: project3D(camera, { x: ball.x, y: ball.y, z: BALL.radius + ball.z }),
    }))
    .filter((item): item is { ball: Ball3DPose; proj: NonNullable<typeof item.proj> } =>
      Boolean(item.proj),
    )
    .sort((a, b) => b.proj.depth - a.proj.depth)

  for (const { ball, proj } of sorted) {
    const r = Math.max(4, (BALL.radius / proj.depth) * camera.focal)
    if (outsideBy(ball) <= 0) drawShadow3D(ctx, camera, ball)
    if (lowestBallId === ball.id) {
      ctx.save()
      ctx.strokeStyle = OVERLAY_COLORS.lowestRing
      ctx.lineWidth = 3
      ctx.setLineDash([7, 5])
      ctx.beginPath()
      ctx.arc(proj.x, proj.y, r + 6, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    drawBall(ctx, ball.id, orientationOf(ball.id), { x: proj.x, y: proj.y, radius: r })
  }
}

const drawTable3D = (ctx: CanvasRenderingContext2D, input: Scene3DInput): void => {
  drawBackdrop(ctx)
  drawFelt3D(ctx, input.camera, !input.rolling && input.kitchenOnly)
  drawPocketWells3D(ctx, input.camera)
  drawFallingBalls3D(ctx, input)
  drawCushions3D(ctx, input.camera)
  drawApron3D(ctx, input.camera)
  drawPlanks3D(ctx, input.camera)
  drawCastings3D(ctx, input.camera)
  if (!input.rolling && input.needsPocketCall) {
    drawPocketCalls3D(ctx, input.camera, input.calledPocket)
  }
  if (!input.rolling && input.prediction) {
    drawPrediction3D(ctx, input.camera, input.prediction, input.legalFirstHit)
  }
  if (!input.rolling && input.placement) drawPlacement3D(ctx, input.camera, input.placement)
  drawBalls3D(ctx, input)
  const cue = input.poses.find((ball) => ball.id === CUE_BALL_ID && !ball.pocketed)
  if (!input.rolling && cue && input.aim) {
    drawCue3D(
      ctx,
      input.camera,
      cue,
      input.aim,
      input.power,
      input.spin,
      input.elevation,
      Boolean(input.clearance?.bridgeActive),
    )
    drawHudBadges3D(ctx, input.elevation, input.clearance, input.pullPercent)
  }
}

export { drawTable3D }
export type { Ball3DPose, Scene3DInput }
