import type { LobbyFloorChunk } from '@/shared/lobby/theme.dto.ts'

type Interval = readonly [number, number]

const band =
  (y: Interval, target: Interval) =>
  (x: Interval, to: Interval = x, foreground = false) => ({
    x: to[0],
    y: target[0],
    w: to[1] - to[0],
    h: target[1] - target[0],
    source: { x: x[0], y: y[0], w: x[1] - x[0], h: y[1] - y[0] },
    foreground,
  })

const room = band([0.89, 6.65], [0.89, 7.03])
const partition = band([6.65, 8.74], [7.03, 8.64])
const passage = band([8.74, 9.8], [8.64, 10.36])
const wing = band([0.89, 9.8], [0.89, 10.36])
const front = band([9.8, 12.57], [10.36, 12.57])
const door = band([9.8, 13.03], [10.36, 13.03])
const lintel = band([9.8, 10.88], [10.36, 11.25])
const threshold = band([10.88, 13.03], [11.25, 13.03])

const hall = [
  room([0, 5.62], [0, 6.25]),
  room([5.62, 10], [6.25, 10]),
  partition([0, 2.43], [0, 2.04], true),
  partition([2.43, 3.66], [2.04, 3.96]),
  partition([3.66, 5.62], [3.96, 6.25], true),
  partition([5.62, 6.94], [6.25, 8], true),
  partition([6.94, 8.08], [8, 9]),
  partition([8.08, 10], [9, 10], true),
  passage([0, 10]),
  front([0, 3.04], [0, 2.15], true),
  door([3.04, 4.04], [2.15, 3], true),
  lintel([4.04, 4.2], [3, 4], true),
  lintel([4, 6], undefined, true),
  lintel([5.8, 5.96], [6, 7], true),
  threshold([4.04, 5.96], [3, 7]),
  door([5.96, 6.96], [7, 7.85], true),
  front([6.96, 10], [7.85, 10], true),
]

const rightWing = [
  wing([0, 0.51], [0, 1.24]),
  wing([0.51, 0.89], [1.24, 1.62]),
  front([0, 0.51], [0, 1.24], true),
  front([0.51, 0.89], [1.24, 1.62], true),
]

const panelClip = (panel: string, left: number, right: number): LobbyFloorChunk['clip'] => {
  if (panel === 'center') return hall
  if (panel === 'cap-right') return rightWing
  return [wing([left, right]), front([left, right], undefined, true)]
}

const officeWall = (panel: string, x: number, w: number, left = 0, right = w): LobbyFloorChunk => ({
  asset: { asset: 'chunk-office-' + panel },
  x,
  y: 0.4,
  w,
  h: 13.4,
  clip: panelClip(panel, left, right),
})

export { officeWall }
