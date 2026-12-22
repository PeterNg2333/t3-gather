import type { PathPoint } from '@/plugins/games/billiards/model/billiards.types.ts'
import { BALL, TABLE } from '@/plugins/games/billiards/model/constants.ts'
import { CANVAS } from './render.constants.ts'

type CameraView = '3d-eye' | '3d-high' | '2d'

interface Vec3 {
  x: number
  y: number
  z: number
}

interface Camera3D {
  eye: Vec3
  right: Vec3
  up: Vec3
  forward: Vec3
  focal: number
  centerX: number
  centerY: number
  near: number
}

interface ProjectedPoint {
  x: number
  y: number
  depth: number
}

const CAMERA_PRESETS = {
  eyeDistance: 0.72,
  eyeHeight: 0.27,
  eyeLookAhead: 0.95,
  highDistance: 1.12,
  highHeight: 0.64,
  highLookAhead: 0.85,
  playbackDistance: 1.25,
  playbackHeight: 0.76,
  focalRatio: 0.68,
  horizonRatio: 0.54,
  nearClip: 0.05,
} as const

const normalize3 = (v: Vec3): Vec3 => {
  const len = Math.hypot(v.x, v.y, v.z)
  return len > 1e-6 ? { x: v.x / len, y: v.y / len, z: v.z / len } : { x: 1, y: 0, z: 0 }
}

const cross3 = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})

const dot3 = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z

const buildCamera = (eye: Vec3, target: Vec3): Camera3D => {
  const forward = normalize3({
    x: target.x - eye.x,
    y: target.y - eye.y,
    z: target.z - eye.z,
  })
  const worldUp: Vec3 = { x: 0, y: 0, z: 1 }
  const right = normalize3(cross3(forward, worldUp))
  const up = cross3(right, forward)
  return {
    eye,
    right,
    up,
    forward,
    focal: CANVAS.width * CAMERA_PRESETS.focalRatio,
    centerX: CANVAS.width / 2,
    centerY: CANVAS.height * CAMERA_PRESETS.horizonRatio,
    near: CAMERA_PRESETS.nearClip,
  }
}

const createTableCamera = (
  view: Exclude<CameraView, '2d'>,
  cue: PathPoint,
  aim: PathPoint,
  elevationDeg: number,
  rolling: boolean,
): Camera3D => {
  if (rolling) {
    const eye: Vec3 = {
      x: cue.x - aim.x * CAMERA_PRESETS.playbackDistance,
      y: cue.y - aim.y * CAMERA_PRESETS.playbackDistance,
      z: CAMERA_PRESETS.playbackHeight,
    }
    const target: Vec3 = {
      x: (cue.x + TABLE.width / 2) * 0.5 + aim.x * 0.35,
      y: (cue.y + TABLE.height / 2) * 0.5 + aim.y * 0.35,
      z: BALL.radius,
    }
    return buildCamera(eye, target)
  }
  const isEye = view === '3d-eye'
  const dist = isEye ? CAMERA_PRESETS.eyeDistance : CAMERA_PRESETS.highDistance
  const liftBoost = (elevationDeg / 45) * 0.18
  const height = (isEye ? CAMERA_PRESETS.eyeHeight : CAMERA_PRESETS.highHeight) + liftBoost
  const ahead = isEye ? CAMERA_PRESETS.eyeLookAhead : CAMERA_PRESETS.highLookAhead
  const eye: Vec3 = {
    x: cue.x - aim.x * dist,
    y: cue.y - aim.y * dist,
    z: height,
  }
  const target: Vec3 = {
    x: cue.x + aim.x * ahead,
    y: cue.y + aim.y * ahead,
    z: BALL.radius * 0.9,
  }
  return buildCamera(eye, target)
}

const toCameraSpace = (camera: Camera3D, p: Vec3): Vec3 => {
  const rx = p.x - camera.eye.x
  const ry = p.y - camera.eye.y
  const rz = p.z - camera.eye.z
  return {
    x: rx * camera.right.x + ry * camera.right.y + rz * camera.right.z,
    y: rx * camera.up.x + ry * camera.up.y + rz * camera.up.z,
    z: rx * camera.forward.x + ry * camera.forward.y + rz * camera.forward.z,
  }
}

const projectCameraPoint = (camera: Camera3D, c: Vec3): ProjectedPoint | null => {
  if (c.z < camera.near) return null
  return {
    x: camera.centerX + (c.x / c.z) * camera.focal,
    y: camera.centerY - (c.y / c.z) * camera.focal,
    depth: c.z,
  }
}

const project3D = (camera: Camera3D, p: Vec3): ProjectedPoint | null =>
  projectCameraPoint(camera, toCameraSpace(camera, p))

const clipSegment3D = (
  camera: Camera3D,
  a: Vec3,
  b: Vec3,
): [ProjectedPoint, ProjectedPoint] | null => {
  let ca = toCameraSpace(camera, a)
  let cb = toCameraSpace(camera, b)
  if (ca.z < camera.near && cb.z < camera.near) return null
  if (ca.z < camera.near) {
    const t = (camera.near - ca.z) / (cb.z - ca.z)
    ca = { x: ca.x + (cb.x - ca.x) * t, y: ca.y + (cb.y - ca.y) * t, z: camera.near }
  } else if (cb.z < camera.near) {
    const t = (camera.near - cb.z) / (ca.z - cb.z)
    cb = { x: cb.x + (ca.x - cb.x) * t, y: cb.y + (ca.y - cb.y) * t, z: camera.near }
  }
  const pa = projectCameraPoint(camera, ca)
  const pb = projectCameraPoint(camera, cb)
  return pa && pb ? [pa, pb] : null
}

const clipPolygon3D = (camera: Camera3D, points: readonly Vec3[]): ProjectedPoint[] => {
  const camPts = points.map((p) => toCameraSpace(camera, p))
  const clipped: Vec3[] = []
  for (let i = 0; i < camPts.length; i += 1) {
    const curr = camPts[i]
    const next = camPts[(i + 1) % camPts.length]
    const currIn = curr.z >= camera.near
    const nextIn = next.z >= camera.near
    if (currIn) clipped.push(curr)
    if (currIn !== nextIn) {
      const t = (camera.near - curr.z) / (next.z - curr.z)
      clipped.push({
        x: curr.x + (next.x - curr.x) * t,
        y: curr.y + (next.y - curr.y) * t,
        z: camera.near,
      })
    }
  }
  const result: ProjectedPoint[] = []
  for (const pt of clipped) {
    const projected = projectCameraPoint(camera, pt)
    if (projected) result.push(projected)
  }
  return result
}

const screenToFelt3D = (camera: Camera3D, px: number, py: number): PathPoint | null => {
  const nx = (px - camera.centerX) / camera.focal
  const ny = (camera.centerY - py) / camera.focal
  const dir: Vec3 = {
    x: camera.forward.x + camera.right.x * nx + camera.up.x * ny,
    y: camera.forward.y + camera.right.y * nx + camera.up.y * ny,
    z: camera.forward.z + camera.right.z * nx + camera.up.z * ny,
  }
  if (Math.abs(dir.z) < 1e-5) return null
  const t = -camera.eye.z / dir.z
  if (t <= 0) return null
  return {
    x: camera.eye.x + dir.x * t,
    y: camera.eye.y + dir.y * t,
  }
}

export {
  clipPolygon3D,
  clipSegment3D,
  createTableCamera,
  dot3,
  project3D,
  screenToFelt3D,
  toCameraSpace,
}
export type { Camera3D, CameraView, ProjectedPoint, Vec3 }
