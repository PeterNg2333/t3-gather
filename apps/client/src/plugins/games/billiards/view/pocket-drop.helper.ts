import type { BallState, ShotResult } from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, FRICTION, SIMULATION } from '@/plugins/games/billiards/model/constants.ts'
import { FRAME_STRIDE, OFF_TABLE_POCKET } from '@/plugins/games/billiards/model/simulate.helper.ts'
import { POCKETS } from '@/plugins/games/billiards/model/table.helper.ts'
import { PLAYBACK, POCKET_DROP } from './render.constants.ts'

interface PocketDrop {
  ballId: number
  pocketId: number
  frame: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
}

interface DropPose {
  x: number
  y: number
  z: number
  pocketId: number
}

const collectDrops = (balls: readonly BallState[], result: ShotResult): PocketDrop[] => {
  const drops: PocketDrop[] = []
  const lastFrame = result.frames.length - 1
  for (const event of result.events) {
    if (event.kind !== 'pocket' || event.pocket === OFF_TABLE_POCKET) continue
    const frame = Math.min(lastFrame, Math.ceil((event.step + 1) / SIMULATION.stepsPerFrame))
    if (frame < 1) continue
    const offset = balls.findIndex((ball) => ball.id === event.ball) * FRAME_STRIDE
    const now = result.frames[frame]
    const before = result.frames[frame - 1]
    drops.push({
      ballId: event.ball,
      pocketId: event.pocket,
      frame,
      x: now[offset],
      y: now[offset + 1],
      z: before[offset + 6],
      vx: (now[offset] - before[offset]) * PLAYBACK.fps,
      vy: (now[offset + 1] - before[offset + 1]) * PLAYBACK.fps,
    })
  }
  return drops
}

const dropPoseAt = (drop: PocketDrop, elapsedSeconds: number): DropPose | null => {
  const t = elapsedSeconds - drop.frame / PLAYBACK.fps
  if (t < 0 || t > POCKET_DROP.seconds) return null
  const pocket = POCKETS[drop.pocketId]
  const dx = drop.x + drop.vx * t - pocket.x
  const dy = drop.y + drop.vy * t - pocket.y
  const distance = Math.hypot(dx, dy)
  const fall = (FRICTION.gravity * t * t) / 2
  const sunk = Math.min(1, fall / (BALL.radius * 2))
  const reach = pocket.radius - BALL.radius * sunk
  const scale = distance > reach ? reach / distance : 1
  return {
    x: pocket.x + dx * scale,
    y: pocket.y + dy * scale,
    z: drop.z - fall,
    pocketId: drop.pocketId,
  }
}

const playbackSeconds = (result: ShotResult, drops: readonly PocketDrop[]): number =>
  drops.reduce(
    (latest, drop) => Math.max(latest, drop.frame / PLAYBACK.fps + POCKET_DROP.seconds),
    (result.frames.length - 1) / PLAYBACK.fps,
  )

export { collectDrops, dropPoseAt, playbackSeconds }
export type { PocketDrop }
