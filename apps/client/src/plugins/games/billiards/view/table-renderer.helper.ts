import { ART_SIZE } from '@/plugins/games/billiards/assets.manifest.ts'
import type {
  BallState,
  CueClearance,
  PathPoint,
  Prediction,
  ShotResult,
  SpinTip,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE_BALL_ID, SIMULATION } from '@/plugins/games/billiards/model/constants.ts'
import { FRAME_STRIDE } from '@/plugins/games/billiards/model/simulate.helper.ts'
import { ZERO_SPIN } from '@/plugins/games/billiards/model/spin.helper.ts'
import { artImage } from './art-loader.helper.ts'
import { drawBall } from './ball-sprite.helper.ts'
import { createTableCamera, type CameraView } from './camera-3d.helper.ts'
import { integrateSpin, startingOrientation, type Quaternion } from './orientation.helper.ts'
import {
  drawBridge2D,
  drawCue,
  drawCueBallRing,
  drawKitchenZone,
  drawLowestHighlight,
  drawPlacement,
  drawPocketTargets,
  drawPrediction,
  drawPullBadge,
} from './overlay.helper.ts'
import { collectDrops, dropPoseAt, playbackSeconds, type PocketDrop } from './pocket-drop.helper.ts'
import { BALL_MARKS, CANVAS, PLAYBACK, TABLE_COLORS } from './render.constants.ts'
import { drawTable3D } from './table-3d.helper.ts'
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
  pullPercent?: number | null
  spin?: SpinTip
  elevation?: number
  clearance?: CueClearance | null
  cameraView?: CameraView
  prediction: Prediction | null
  placement: (PathPoint & { ok: boolean }) | null
  lowestBallId?: number | null
  legalFirstHit?: boolean
  kitchenOnly?: boolean
  needsPocketCall?: boolean
  calledPocket?: number | null
}

interface BallPose {
  id: number
  x: number
  y: number
  z: number
  pocketed: boolean
  fallingInto: number | null
}

const FRAME_SECONDS = SIMULATION.stepsPerFrame * SIMULATION.stepSeconds

const posesFromFrame = (balls: readonly BallState[], frame: Float32Array): BallPose[] =>
  balls.map((ball, index) => ({
    id: ball.id,
    x: frame[index * FRAME_STRIDE],
    y: frame[index * FRAME_STRIDE + 1],
    pocketed: frame[index * FRAME_STRIDE + 5] === 1,
    z: frame[index * FRAME_STRIDE + 6],
    fallingInto: null,
  }))

class TableRenderer {
  private readonly orientations = new Map<number, Quaternion>()
  private lastFrame = -1
  private activePlayback: Playback | null = null
  private drops: readonly PocketDrop[] = []
  private playbackEnd = 0
  private readonly finished = new WeakSet<Playback>()
  private lastAim: PathPoint = { x: 1, y: 0 }
  private lastCue: PathPoint = { x: 0.635, y: 0.635 }

  constructor(
    private readonly context: CanvasRenderingContext2D,
    private readonly onPlaybackDone: (playback: Playback) => void,
  ) {}

  draw(snapshot: SceneSnapshot, now: number): void {
    const poses = this.poses(snapshot, now)
    if (snapshot.aim) this.lastAim = snapshot.aim
    const cuePose = poses.find((ball) => ball.id === CUE_BALL_ID && !ball.pocketed)
    if (cuePose && !snapshot.playback) this.lastCue = { x: cuePose.x, y: cuePose.y }

    const view = snapshot.cameraView ?? '2d'
    if (view !== '2d') {
      this.draw3D(view, snapshot, poses)
      return
    }
    this.draw2D(snapshot, poses)
  }

  private draw3D(
    view: Exclude<CameraView, '2d'>,
    snapshot: SceneSnapshot,
    poses: readonly BallPose[],
  ): void {
    const rolling = Boolean(snapshot.playback)
    const camera = createTableCamera(
      view,
      this.lastCue,
      this.lastAim,
      snapshot.elevation ?? 0,
      rolling,
    )
    drawTable3D(this.context, {
      camera,
      poses,
      orientationOf: (id) => this.orientationOf(id),
      aim: snapshot.aim,
      power: snapshot.power,
      pullPercent: snapshot.pullPercent ?? null,
      spin: snapshot.spin ?? ZERO_SPIN,
      elevation: snapshot.elevation ?? 0,
      clearance: snapshot.clearance ?? null,
      prediction: snapshot.prediction,
      placement: snapshot.placement,
      lowestBallId: snapshot.lowestBallId ?? null,
      legalFirstHit: snapshot.legalFirstHit ?? true,
      kitchenOnly: Boolean(snapshot.kitchenOnly),
      needsPocketCall: Boolean(snapshot.needsPocketCall),
      calledPocket: snapshot.calledPocket ?? null,
      rolling,
    })
  }

  private draw2D(snapshot: SceneSnapshot, poses: readonly BallPose[]): void {
    const art = artImage('table') ?? tableArt()
    if (art) this.context.drawImage(art, 0, 0, CANVAS.width, CANVAS.height)
    if (!snapshot.playback && snapshot.kitchenOnly) drawKitchenZone(this.context)
    this.drawShadows(poses)
    for (const pose of poses) {
      if (pose.pocketed) continue
      const centre = toPx(pose.x, pose.y)
      drawBall(this.context, pose.id, this.orientationOf(pose.id), {
        ...centre,
        radius: BALL_RADIUS_PX * Math.max(0.4, 1 + pose.z * BALL_MARKS.heightScale),
      })
    }
    if (!snapshot.playback) this.drawOverlays(snapshot)
  }

  private poses(snapshot: SceneSnapshot, now: number): BallPose[] {
    const playback = snapshot.playback
    if (!playback) {
      this.activePlayback = null
      return snapshot.balls.map(({ id, x, y, z, pocketed }) => ({
        id,
        x,
        y,
        z,
        pocketed,
        fallingInto: null,
      }))
    }
    const frames = playback.result.frames
    if (this.finished.has(playback))
      return posesFromFrame(snapshot.balls, frames[frames.length - 1])
    if (this.activePlayback !== playback) {
      this.activePlayback = playback
      this.lastFrame = 0
      this.drops = collectDrops(snapshot.balls, playback.result)
      this.playbackEnd = playbackSeconds(playback.result, this.drops)
    }
    const elapsed = Math.max(0, now - playback.startedAt) / 1000
    const index = Math.min(frames.length - 1, Math.floor(elapsed * PLAYBACK.fps))
    this.spinBalls(snapshot.balls, frames, index)
    if (elapsed >= this.playbackEnd) {
      this.finished.add(playback)
      queueMicrotask(() => this.onPlaybackDone(playback))
    }
    return this.withDrops(posesFromFrame(snapshot.balls, frames[index]), elapsed)
  }

  private withDrops(poses: BallPose[], elapsed: number): BallPose[] {
    return poses.map((pose) => {
      if (!pose.pocketed) return pose
      const drop = this.drops.find((candidate) => candidate.ballId === pose.id)
      const falling = drop ? dropPoseAt(drop, elapsed) : null
      if (!falling) return pose
      const { x, y, z, pocketId } = falling
      return { id: pose.id, x, y, z, pocketed: false, fallingInto: pocketId }
    })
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
      if (pose.pocketed || pose.fallingInto !== null) continue
      const centre = toPx(pose.x, pose.y)
      const offset = BALL_MARKS.shadowOffset + pose.z * CANVAS.pxPerMeter * 0.5
      const x = centre.x + offset
      const y = centre.y + offset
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
    if (snapshot.lowestBallId !== undefined && snapshot.lowestBallId !== null) {
      drawLowestHighlight(this.context, snapshot.balls, snapshot.lowestBallId)
    }
    if (snapshot.needsPocketCall) {
      drawPocketTargets(this.context, snapshot.calledPocket ?? null)
    }
    if (snapshot.placement) {
      drawPlacement(this.context, snapshot.placement)
      return
    }
    if (snapshot.prediction) {
      drawPrediction(this.context, snapshot.prediction, snapshot.legalFirstHit ?? true)
    }
    const cue = snapshot.balls.find((ball) => ball.id === CUE_BALL_ID)
    if (cue && !cue.pocketed && snapshot.aim) {
      drawCueBallRing(this.context, cue)
      if (snapshot.clearance?.bridgeActive) drawBridge2D(this.context, cue, snapshot.aim)
      drawCue(this.context, cue, snapshot.aim, snapshot.power, snapshot.spin)
      if (snapshot.pullPercent !== undefined && snapshot.pullPercent !== null) {
        drawPullBadge(this.context, cue, snapshot.pullPercent)
      }
    }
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
