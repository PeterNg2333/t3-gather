import type { PathPoint, Prediction } from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { ART_SIZE } from '@/plugins/games/billiards/assets.manifest.ts'
import { artImage } from './art-loader.helper.ts'
import { BALL_MARKS, OVERLAY_COLORS, PLAYBACK } from './render.constants.ts'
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

const drawPrediction = (context: CanvasRenderingContext2D, prediction: Prediction): void => {
  context.save()
  context.lineWidth = 3
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.setLineDash([12, 10])
  for (const path of prediction.paths) {
    context.strokeStyle = pathColor(path.ball, prediction.firstHit)
    strokePath(context, path.points)
  }
  context.setLineDash([])
  if (prediction.ghost) {
    const ghost = toPx(prediction.ghost.x, prediction.ghost.y)
    context.strokeStyle = OVERLAY_COLORS.ghost
    context.lineWidth = 2
    context.beginPath()
    context.arc(ghost.x, ghost.y, BALL_RADIUS_PX, 0, Math.PI * 2)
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
): void => {
  const origin = toPx(cue.x, cue.y)
  const back = BALL_RADIUS_PX + PLAYBACK.cueGap + PLAYBACK.maxPull * power
  context.save()
  context.translate(origin.x, origin.y)
  context.rotate(Math.atan2(-aim.y, aim.x))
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
  context.lineWidth = 3
  context.setLineDash([6, 6])
  context.beginPath()
  context.arc(px.x, px.y, BALL_RADIUS_PX, 0, Math.PI * 2)
  context.stroke()
  context.restore()
}

export { drawCue, drawPlacement, drawPrediction }
