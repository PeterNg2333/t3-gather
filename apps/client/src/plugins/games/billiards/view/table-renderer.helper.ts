import type {
  BallState,
  PathPoint,
  Prediction,
  ShotResult,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE_BALL_ID, SIMULATION } from '@/plugins/games/billiards/model/constants.ts'
import { FRAME_STRIDE } from '@/plugins/games/billiards/model/simulate.helper.ts'
import { ART_SIZE } from '@/plugins/games/billiards/assets.manifest.ts'
import { artImage } from './art-loader.helper.ts'
import { drawBall } from './ball-sprite.helper.ts'
import { integrateSpin, startingOrientation, type Quaternion } from './orientation.helper.ts'
import { drawCue, drawPlacement, drawPrediction } from './overlay.helper.ts'
import { BALL_MARKS, CANVAS, PLAYBACK, TABLE_COLORS } from './render.constants.ts'
import { BALL_RADIUS_PX, tableArt, toPx } from './table-art.helper.ts'

interface Playback {
  result: ShotResult
  startedAt: number
}

interface SceneSnapshot {
  balls: readonly BallState[]
  playback: Playback | null
  aim: PathPoint | null
  power: number
  prediction: Prediction | null
  placement: (PathPoint & { ok: boolean }) | null
}

interface BallPose {
  id: number
  x: number
  y: number
  pocketed: boolean
}

const FRAME_SECONDS = SIMULATION.stepsPerFrame * SIMULATION.stepSeconds

const posesFromFrame = (balls: readonly BallState[], frame: Float32Array): BallPose[] =>
  balls.map((ball, index) => ({
    id: ball.id,
    x: frame[index * FRAME_STRIDE],
    y: frame[index * FRAME_STRIDE + 1],
    pocketed: frame[index * FRAME_STRIDE + 5] === 1,
  }))

class TableRenderer {
  private readonly orientations = new Map<number, Quaternion>()
  private lastFrame = -1
  private activePlayback: Playback | null = null
  private readonly finished = new WeakSet<Playback>()

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly onPlaybackDone: (playback: Playback) => void,
  ) {}

  draw(snapshot: SceneSnapshot, now: number): void {
    const poses = this.poses(snapshot, now)
    const art = artImage('table') ?? tableArt()
    if (art) this.context.drawImage(art, 0, 0, CANVAS.width, CANVAS.height)
    this.drawShadows(poses)
    for (const pose of poses) {
      if (pose.pocketed) continue
      const centre = toPx(pose.x, pose.y)
      drawBall(this.context, pose.id, this.orientationOf(pose.id), {
        ...centre,
        radius: BALL_RADIUS_PX,
      })
    }
    if (!snapshot.playback) this.drawOverlays(snapshot)
  }

  private poses(snapshot: SceneSnapshot, now: number): BallPose[] {
    const playback = snapshot.playback
    if (!playback) {
      this.activePlayback = null
      return snapshot.balls.map(({ id, x, y, pocketed }) => ({ id, x, y, pocketed }))
    }
    const frames = playback.result.frames
    if (this.finished.has(playback))
      return posesFromFrame(snapshot.balls, frames[frames.length - 1])
    if (this.activePlayback !== playback) {
      this.activePlayback = playback
      this.lastFrame = 0
    }
    const elapsed = Math.max(0, now - playback.startedAt) / 1000
    const index = Math.min(frames.length - 1, Math.floor(elapsed * PLAYBACK.fps))
    this.spinBalls(snapshot.balls, frames, index)
    if (index === frames.length - 1) {
      this.finished.add(playback)
      queueMicrotask(() => this.onPlaybackDone(playback))
    }
    return posesFromFrame(snapshot.balls, frames[index])
  }

  private spinBalls(balls: readonly BallState[], frames: readonly Float32Array[], index: number) {
    for (let frameIndex = this.lastFrame + 1; frameIndex <= index; frameIndex += 1) {
      const frame = frames[frameIndex]
      balls.forEach((ball, slot) => {
        const offset = slot * FRAME_STRIDE
        const next = integrateSpin(
          this.orientationOf(ball.id),
          frame[offset + 2],
          frame[offset + 3],
          frame[offset + 4],
          FRAME_SECONDS,
        )
        this.orientations.set(ball.id, next)
      })
    }
    this.lastFrame = Math.max(this.lastFrame, index)
  }

  private orientationOf(id: number): Quaternion {
    const existing = this.orientations.get(id)
    if (existing) return existing
    const start = startingOrientation(id)
    this.orientations.set(id, start)
    return start
  }

  private drawShadows(poses: readonly BallPose[]): void {
    const shadow = artImage('ballShadow')
    const size = BALL_RADIUS_PX * 2 * ART_SIZE.shadowScale
    this.context.fillStyle = TABLE_COLORS.shadow
    for (const pose of poses) {
      if (pose.pocketed) continue
      const centre = toPx(pose.x, pose.y)
      const x = centre.x + BALL_MARKS.shadowOffset
      const y = centre.y + BALL_MARKS.shadowOffset
      if (shadow) {
        this.context.drawImage(shadow, x - size / 2, y - size / 2, size, size)
        continue
      }
      this.context.beginPath()
      this.context.ellipse(x, y, BALL_RADIUS_PX, BALL_RADIUS_PX * 0.9, 0, 0, Math.PI * 2)
      this.context.fill()
    }
  }

  private drawOverlays(snapshot: SceneSnapshot): void {
    if (snapshot.placement) {
      drawPlacement(this.context, snapshot.placement)
      return
    }
    if (snapshot.prediction) drawPrediction(this.context, snapshot.prediction)
    const cue = snapshot.balls.find((ball) => ball.id === CUE_BALL_ID)
    if (cue && !cue.pocketed && snapshot.aim)
      drawCue(this.context, cue, snapshot.aim, snapshot.power)
  }
}

const startTableRenderer = (
  canvas: HTMLCanvasElement,
  read: () => SceneSnapshot,
  onPlaybackDone: (playback: Playback) => void,
): (() => void) => {
  canvas.width = CANVAS.width
  canvas.height = CANVAS.height
  const context = canvas.getContext('2d')
  if (!context) return () => undefined
  const renderer = new TableRenderer(context, onPlaybackDone)
  let handle = 0
  const tick = (now: number) => {
    renderer.draw(read(), now)
    handle = requestAnimationFrame(tick)
  }
  handle = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(handle)
}

export { startTableRenderer }
export type { Playback, SceneSnapshot }
