type Quaternion = [number, number, number, number]
type Vector3 = [number, number, number]

const normalize = (q: Quaternion): Quaternion => {
  const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length]
}

const integrateSpin = (q: Quaternion, wx: number, wy: number, wz: number, dt: number) => {
  const [w, x, y, z] = q
  const h = dt / 2
  return normalize([
    w - h * (wx * x + wy * y + wz * z),
    x + h * (wx * w + wy * z - wz * y),
    y + h * (wy * w + wz * x - wx * z),
    z + h * (wz * w + wx * y - wy * x),
  ])
}

const rotate = (q: Quaternion, v: Vector3): Vector3 => {
  const [w, x, y, z] = q
  const [vx, vy, vz] = v
  const tx = 2 * (y * vz - z * vy)
  const ty = 2 * (z * vx - x * vz)
  const tz = 2 * (x * vy - y * vx)
  return [
    vx + w * tx + (y * tz - z * ty),
    vy + w * ty + (z * tx - x * tz),
    vz + w * tz + (x * ty - y * tx),
  ]
}

const conjugate = (q: Quaternion): Quaternion => [q[0], -q[1], -q[2], -q[3]]

const startingOrientation = (id: number): Quaternion => {
  const tilt = 0.35 + (id % 5) * 0.21
  const turn = id * 0.9
  return normalize([
    Math.cos(tilt),
    Math.sin(tilt) * Math.cos(turn),
    Math.sin(tilt) * Math.sin(turn),
    0,
  ])
}

export { conjugate, integrateSpin, rotate, startingOrientation }
export type { Quaternion, Vector3 }
