import type {
  CueClearance,
  PathPoint,
  Prediction,
  SpinTip,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, CUE, CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { clipSegment3D, project3D, type Camera3D, type Vec3 } from './camera-3d.helper.ts'
import { CANVAS, CUE_FADE, OVERLAY_COLORS, POWER, TABLE_3D } from './render.constants.ts'

const DEG_TO_RAD = Math.PI / 180

const strokeSegment3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  a: Vec3,
  b: Vec3,
): void => {
  const seg = clipSegment3D(camera, a, b)
  if (!seg) return
  ctx.beginPath()
  ctx.moveTo(seg[0].x, seg[0].y)
  ctx.lineTo(seg[1].x, seg[1].y)
  ctx.stroke()
}

const pathColor3D = (ball: number, firstHit: number | null): string => {
  if (ball === CUE_BALL_ID) return OVERLAY_COLORS.cuePath
  return ball === firstHit ? OVERLAY_COLORS.objectPath : OVERLAY_COLORS.otherPath
}

const drawPath3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  points: readonly PathPoint[],
  z: number,
) => {
  for (let i = 1; i < points.length; i += 1) {
    strokeSegment3D(
      ctx,
      camera,
      { x: points[i - 1].x, y: points[i - 1].y, z: z + (points[i - 1].z ?? 0) },
      { x: points[i].x, y: points[i].y, z: z + (points[i].z ?? 0) },
    )
  }
}

const drawPrediction3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  prediction: Prediction,
  legalFirstHit: boolean,
) => {
  const z = BALL.radius * 0.4
  ctx.save()
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.setLineDash([12, 10])
  for (const path of prediction.paths) {
    ctx.strokeStyle = pathColor3D(path.ball, prediction.firstHit)
    drawPath3D(ctx, camera, path.points, z)
  }
  if (prediction.objectStub) {
    ctx.setLineDash([])
    ctx.lineWidth = 3.5
    ctx.strokeStyle = OVERLAY_COLORS.objectPath
    drawPath3D(ctx, camera, prediction.objectStub, z)
  }
  if (prediction.cueAfter && prediction.cueAfter.length >= 2) {
    ctx.setLineDash([7, 7])
    ctx.lineWidth = 3
    ctx.strokeStyle = OVERLAY_COLORS.cueAfterPath
    drawPath3D(ctx, camera, prediction.cueAfter, z)
  }
  if (prediction.ghost) {
    const ghostP = project3D(camera, {
      x: prediction.ghost.x,
      y: prediction.ghost.y,
      z: BALL.radius,
    })
    if (ghostP) {
      const r = (BALL.radius / ghostP.depth) * camera.focal
      ctx.setLineDash([])
      ctx.strokeStyle = legalFirstHit ? OVERLAY_COLORS.ghost : OVERLAY_COLORS.ghostIllegal
      ctx.lineWidth = legalFirstHit ? 2.5 : 3.5
      ctx.beginPath()
      ctx.arc(ghostP.x, ghostP.y, r, 0, Math.PI * 2)
      ctx.stroke()
    }
  }
  ctx.restore()
}

const drawPlacement3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  placement: PathPoint & { ok: boolean },
) => {
  const p = project3D(camera, { x: placement.x, y: placement.y, z: BALL.radius })
  if (!p) return
  const r = (BALL.radius / p.depth) * camera.focal
  ctx.save()
  ctx.strokeStyle = placement.ok ? OVERLAY_COLORS.placementOk : OVERLAY_COLORS.placementBad
  ctx.lineWidth = 4
  ctx.setLineDash([7, 7])
  ctx.beginPath()
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

const drawBridge3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  cue: PathPoint,
  aim: PathPoint,
  elevationRad: number,
) => {
  const bridgeBack = 0.24
  const bx = cue.x - aim.x * bridgeBack
  const by = cue.y - aim.y * bridgeBack
  const bz = BALL.radius + Math.sin(elevationRad) * bridgeBack
  const rightX = aim.y
  const rightY = -aim.x
  const legSpread = 0.04
  ctx.save()
  ctx.strokeStyle = '#d4af5a'
  ctx.lineWidth = 6
  ctx.lineCap = 'round'
  strokeSegment3D(
    ctx,
    camera,
    { x: bx - rightX * legSpread, y: by - rightY * legSpread, z: 0.004 },
    { x: bx, y: by, z: bz },
  )
  strokeSegment3D(
    ctx,
    camera,
    { x: bx + rightX * legSpread, y: by + rightY * legSpread, z: 0.004 },
    { x: bx, y: by, z: bz },
  )
  ctx.strokeStyle = '#8b6830'
  ctx.lineWidth = 5
  strokeSegment3D(
    ctx,
    camera,
    { x: bx, y: by, z: bz * 0.72 },
    {
      x: bx - aim.x * 0.55 + rightX * 0.14,
      y: by - aim.y * 0.55 + rightY * 0.14,
      z: TABLE_3D.railHeight + 0.02,
    },
  )
  ctx.restore()
}

const drawCue3D = (
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  cue: PathPoint,
  aim: PathPoint,
  power: number,
  spin: SpinTip,
  elevationDeg: number,
  bridgeActive: boolean,
) => {
  const rad = elevationDeg * DEG_TO_RAD
  const cosE = Math.cos(rad)
  const sinE = Math.sin(rad)
  const backGap = BALL.radius * 1.35 + power * 0.24
  const cueLen = 1.35
  const rightX = aim.y
  const rightY = -aim.x
  const sideOffset = (spin.side / CUE.maxTipOffset) * BALL.radius * 0.55
  const vertOffset = (spin.vertical / CUE.maxTipOffset) * BALL.radius * 0.55

  const tip: Vec3 = {
    x: cue.x + rightX * sideOffset - aim.x * backGap * cosE,
    y: cue.y + rightY * sideOffset - aim.y * backGap * cosE,
    z: BALL.radius + vertOffset + backGap * sinE,
  }
  const butt: Vec3 = {
    x: tip.x - aim.x * cueLen * cosE,
    y: tip.y - aim.y * cueLen * cosE,
    z: tip.z + cueLen * sinE,
  }

  if (bridgeActive) drawBridge3D(ctx, camera, cue, aim, rad)

  const shadowSeg = clipSegment3D(
    camera,
    { x: tip.x, y: tip.y, z: 0.002 },
    { x: butt.x, y: butt.y, z: 0.002 },
  )
  if (shadowSeg) {
    ctx.save()
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'
    ctx.lineWidth = 10
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(shadowSeg[0].x, shadowSeg[0].y)
    ctx.lineTo(shadowSeg[1].x, shadowSeg[1].y)
    ctx.stroke()
    ctx.restore()
  }

  const seg = clipSegment3D(camera, tip, butt)
  if (!seg) return
  const [pTip, pButt] = seg
  const tipWidth = Math.max(4, (0.0065 / pTip.depth) * camera.focal)
  const buttWidth = Math.max(12, Math.min(34, (0.015 / pButt.depth) * camera.focal))
  const dx = pButt.x - pTip.x
  const dy = pButt.y - pTip.y
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len

  const grad = ctx.createLinearGradient(pTip.x, pTip.y, pButt.x, pButt.y)
  grad.addColorStop(0, '#3e74cc')
  grad.addColorStop(0.015, '#3e74cc')
  grad.addColorStop(0.016, '#f4efe6')
  grad.addColorStop(0.04, '#f4efe6')
  grad.addColorStop(0.042, '#e2be89')
  grad.addColorStop(0.7, '#c79558')
  grad.addColorStop(0.72, '#2d1c12')
  grad.addColorStop(1, '#1b110b')

  ctx.save()
  ctx.globalAlpha = 1 - CUE_FADE.amount * Math.min(1, elevationDeg / CUE_FADE.fullAtDegrees)
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(pTip.x + nx * tipWidth, pTip.y + ny * tipWidth)
  ctx.lineTo(pButt.x + nx * buttWidth, pButt.y + ny * buttWidth)
  ctx.lineTo(pButt.x - nx * buttWidth, pButt.y - ny * buttWidth)
  ctx.lineTo(pTip.x - nx * tipWidth, pTip.y - ny * tipWidth)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

const drawHudBadges3D = (
  ctx: CanvasRenderingContext2D,
  elevation: number,
  clearance: CueClearance | null,
  pullPercent: number | null,
) => {
  const badges: string[] = []
  if (elevation > 0) badges.push(`Cue Lift ${Math.round(elevation)}°`)
  if (clearance?.bridgeActive) badges.push('Bridge Active')
  if (pullPercent !== null) {
    badges.push(pullPercent < POWER.cancelThreshold ? 'Release to cancel' : `Power ${pullPercent}%`)
  }
  if (badges.length === 0) return
  const text = badges.join(' · ')
  ctx.save()
  ctx.font = '700 22px system-ui, sans-serif'
  const w = ctx.measureText(text).width + 36
  const x = CANVAS.width / 2 - w / 2
  const y = 26
  ctx.fillStyle = OVERLAY_COLORS.pullBadgeBg
  ctx.beginPath()
  ctx.roundRect(x, y, w, 42, 12)
  ctx.fill()
  ctx.fillStyle = OVERLAY_COLORS.pullBadgeText
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, CANVAS.width / 2, y + 21)
  ctx.restore()
}

export { drawCue3D, drawHudBadges3D, drawPlacement3D, drawPrediction3D, strokeSegment3D }
