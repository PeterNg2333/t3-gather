import { ART_SIZE } from '@/plugins/games/billiards/assets.manifest.ts'
import type {
  BallState,
  PathPoint,
  Prediction,
  SpinTip,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE, CUE_BALL_ID, RACK, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { POCKETS } from '@/plugins/games/billiards/model/table.helper.ts'
import { artImage } from './art-loader.helper.ts'
import { BALL_MARKS, CANVAS, OVERLAY_COLORS, PLAYBACK, POWER } from './render.constants.ts'
import { BALL_RADIUS_PX, toPx } from './table-art.helper.ts'

const pathColor = (ball: number, firstHit: number | null): string => {
  if (ball === CUE_BALL_ID) return OVERLAY_COLORS.cuePath
  return ball === firstHit ? OVERLAY_COLORS.objectPath : OVERLAY_COLORS.otherPath
}

const strokePath = (context: CanvasRenderingContext2D, points: readonly PathPoint[]): void => {
  context.beginPath()
  points.forEach((point, index) => {
    const px = toPx(point.x, point.y)
    if (index === 0) context.moveTo(px.x, px.y)
    else context.lineTo(px.x, px.y)
  })
  context.stroke()
}

const drawArrowHead = (
  context: CanvasRenderingContext2D,
  from: PathPoint,
  to: PathPoint,
  color: string,
): void => {
  const start = toPx(from.x, from.y)
  const end = toPx(to.x, to.y)
  const angle = Math.atan2(end.y - start.y, end.x - start.x)
  const size = 12
  context.save()
  context.fillStyle = color
  context.translate(end.x, end.y)
  context.rotate(angle)
  context.beginPath()
  context.moveTo(0, 0)
  context.lineTo(-size, -size * 0.48)
  context.lineTo(-size, size * 0.48)
  context.closePath()
  context.fill()
  context.restore()
}

const drawSpinAftermath = (context: CanvasRenderingContext2D, prediction: Prediction): void => {
  if (prediction.objectStub) {
    const [from, to] = prediction.objectStub
    context.setLineDash([])
    context.lineWidth = 3.5
    context.strokeStyle = OVERLAY_COLORS.objectPath
    strokePath(context, [from, to])
    drawArrowHead(context, from, to, OVERLAY_COLORS.objectPath)
  }
  const cueAfter = prediction.cueAfter
  if (cueAfter && cueAfter.length >= 2) {
    context.setLineDash([7, 7])
    context.lineWidth = 3
    context.strokeStyle = OVERLAY_COLORS.cueAfterPath
    strokePath(context, cueAfter)
    const tip = cueAfter[cueAfter.length - 1]
    const prev = cueAfter[cueAfter.length - 2]
    drawArrowHead(context, prev, tip, OVERLAY_COLORS.cueAfterPath)
  }
}

const drawPrediction = (
  context: CanvasRenderingContext2D,
  prediction: Prediction,
  legalFirstHit = true,
): void => {
  context.save()
  context.lineWidth = 3
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.setLineDash([12, 10])
  for (const path of prediction.paths) {
    context.strokeStyle = pathColor(path.ball, prediction.firstHit)
    strokePath(context, path.points)
  }
  drawSpinAftermath(context, prediction)
  context.setLineDash([])
  if (prediction.ghost) {
    const ghost = toPx(prediction.ghost.x, prediction.ghost.y)
    context.strokeStyle = legalFirstHit ? OVERLAY_COLORS.ghost : OVERLAY_COLORS.ghostIllegal
    context.lineWidth = legalFirstHit ? 2.5 : 3.5
    context.beginPath()
    context.arc(ghost.x, ghost.y, BALL_RADIUS_PX, 0, Math.PI * 2)
    context.stroke()
  }
  context.restore()
}

const drawLowestHighlight = (
  context: CanvasRenderingContext2D,
  balls: readonly BallState[],
  lowestId: number | null,
): void => {
  if (lowestId === null) return
  const target = balls.find((ball) => ball.id === lowestId && !ball.pocketed)
  if (!target) return
  const px = toPx(target.x, target.y)
  context.save()
  context.strokeStyle = OVERLAY_COLORS.lowestRing
  context.lineWidth = 3
  context.setLineDash([8, 6])
  context.beginPath()
  context.arc(px.x, px.y, BALL_RADIUS_PX + 7, 0, Math.PI * 2)
  context.stroke()
  context.restore()
}

const drawKitchenZone = (context: CanvasRenderingContext2D): void => {
  const headX = toPx(TABLE.width * RACK.headStringRatio, 0).x
  const topY = toPx(0, TABLE.height).y
  const bottomY = toPx(0, 0).y
  context.save()
  context.fillStyle = OVERLAY_COLORS.kitchenFill
  context.fillRect(CANVAS.originX, topY, headX - CANVAS.originX, bottomY - topY)
  context.strokeStyle = OVERLAY_COLORS.kitchenLine
  context.lineWidth = 3
  context.setLineDash([10, 8])
  context.beginPath()
  context.moveTo(headX, topY)
  context.lineTo(headX, bottomY)
  context.stroke()
  context.restore()
}

const drawPocketTargets = (
  context: CanvasRenderingContext2D,
  calledPocket: number | null,
): void => {
  context.save()
  for (const pocket of POCKETS) {
    const px = toPx(pocket.x, pocket.y)
    const active = calledPocket === pocket.id
    context.strokeStyle = active ? OVERLAY_COLORS.pocketCalled : OVERLAY_COLORS.pocketCall
    context.lineWidth = active ? 6 : 4
    context.beginPath()
    context.arc(px.x, px.y, pocket.radius * CANVAS.pxPerMeter + 12, 0, Math.PI * 2)
    context.stroke()
  }
  context.restore()
}

const drawCueShape = (context: CanvasRenderingContext2D, back: number): void => {
  const half = PLAYBACK.cueWidth / 2
  const gradient = context.createLinearGradient(-back - PLAYBACK.cueLength, 0, -back, 0)
  gradient.addColorStop(0, OVERLAY_COLORS.cueButt)
  gradient.addColorStop(0.35, OVERLAY_COLORS.cueButt)
  gradient.addColorStop(0.36, OVERLAY_COLORS.cueWood)
  gradient.addColorStop(1, OVERLAY_COLORS.cueWood)
  context.fillStyle = gradient
  context.beginPath()
  context.moveTo(-back, -half * 0.55)
  context.lineTo(-back - PLAYBACK.cueLength, -half)
  context.lineTo(-back - PLAYBACK.cueLength, half)
  context.lineTo(-back, half * 0.55)
  context.closePath()
  context.fill()
  context.fillStyle = OVERLAY_COLORS.cueTip
  context.fillRect(-back - 6, -half * 0.55, 6, half * 1.1)
}

const drawCueArt = (
  context: CanvasRenderingContext2D,
  back: number,
  images: { cue: HTMLImageElement; shadow: HTMLImageElement | null },
): void => {
  const height = (PLAYBACK.cueLength * ART_SIZE.cueHeight) / ART_SIZE.cueWidth
  const left = -back - PLAYBACK.cueLength
  if (images.shadow) {
    const offset = BALL_MARKS.shadowOffset * 2
    context.drawImage(images.shadow, left + offset, offset - height / 2, PLAYBACK.cueLength, height)
  }
  context.drawImage(images.cue, left, -height / 2, PLAYBACK.cueLength, height)
}

const drawCue = (
  context: CanvasRenderingContext2D,
  cue: PathPoint,
  aim: PathPoint,
  power: number,
  spin?: SpinTip,
): void => {
  const origin = toPx(cue.x, cue.y)
  const back = BALL_RADIUS_PX + PLAYBACK.cueGap + PLAYBACK.maxPull * power
  const sideShift = spin ? (spin.side / CUE.maxTipOffset) * BALL_RADIUS_PX * 0.45 : 0
  context.save()
  context.translate(origin.x, origin.y)
  context.rotate(Math.atan2(-aim.y, aim.x))
  context.translate(0, sideShift)
  const cueImage = artImage('cue')
  if (cueImage) drawCueArt(context, back, { cue: cueImage, shadow: artImage('cueShadow') })
  else drawCueShape(context, back)
  context.restore()
}

const drawPlacement = (
  context: CanvasRenderingContext2D,
  spot: PathPoint & { ok: boolean },
): void => {
  const px = toPx(spot.x, spot.y)
  context.save()
  context.strokeStyle = spot.ok ? OVERLAY_COLORS.placementOk : OVERLAY_COLORS.placementBad
  context.lineWidth = 3.5
  context.setLineDash([6, 6])
  context.beginPath()
  context.arc(px.x, px.y, BALL_RADIUS_PX, 0, Math.PI * 2)
  context.stroke()
  context.restore()
}

const drawCueBallRing = (context: CanvasRenderingContext2D, cue: PathPoint): void => {
  const origin = toPx(cue.x, cue.y)
  context.save()
  context.strokeStyle = 'rgba(127, 214, 183, 0.55)'
  context.lineWidth = 2
  context.setLineDash([5, 5])
  context.beginPath()
  context.arc(origin.x, origin.y, BALL_RADIUS_PX * 1.9, 0, Math.PI * 2)
  context.stroke()
  context.restore()
}

const drawBridge2D = (context: CanvasRenderingContext2D, cue: PathPoint, aim: PathPoint): void => {
  const origin = toPx(cue.x, cue.y)
  const back = BALL_RADIUS_PX + 110
  context.save()
  context.translate(origin.x, origin.y)
  context.rotate(Math.atan2(-aim.y, aim.x))
  context.strokeStyle = '#d4af5a'
  context.lineWidth = 5
  context.lineCap = 'round'
  context.beginPath()
  context.moveTo(-back, -20)
  context.lineTo(-back, 20)
  context.moveTo(-back, 0)
  context.lineTo(-back - 160, 70)
  context.stroke()
  context.restore()
}

const drawPullBadge = (
  context: CanvasRenderingContext2D,
  cue: PathPoint,
  pullPercent: number,
): void => {
  const origin = toPx(cue.x, cue.y)
  const label = pullPercent < POWER.cancelThreshold ? 'Cancel' : `${pullPercent}%`
  const x = Math.min(CANVAS.width - 110, Math.max(110, origin.x))
  const y = origin.y > 160 ? origin.y - 68 : origin.y + 68
  context.save()
  context.fillStyle = OVERLAY_COLORS.pullBadgeBg
  context.beginPath()
  context.roundRect(x - 54, y - 22, 108, 44, 14)
  context.fill()
  context.fillStyle =
    pullPercent < POWER.cancelThreshold
      ? OVERLAY_COLORS.pullCancelText
      : OVERLAY_COLORS.pullBadgeText
  context.font = '700 24px system-ui, sans-serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(label, x, y)
  context.restore()
}

export {
  drawBridge2D,
  drawCue,
  drawCueBallRing,
  drawKitchenZone,
  drawLowestHighlight,
  drawPlacement,
  drawPocketTargets,
  drawPrediction,
  drawPullBadge,
}
