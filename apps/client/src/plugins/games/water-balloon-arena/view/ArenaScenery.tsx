import { memo } from 'react'
import { step } from '@/plugins/games/water-balloon-arena/model/arena.reducer.ts'
import {
  CELL_COUNT,
  DIRECTIONS,
  MAP,
  SPAWNS,
  WALLS,
  WIDTH,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'

const SIZE = 32
const HEIGHT_PX = (CELL_COUNT / WIDTH) * SIZE
const WIDTH_PX = WIDTH * SIZE

const waterNeighbors = (cell: number) =>
  DIRECTIONS.filter((direction) => {
    const next = step(cell, direction)
    return next !== null && MAP[next] === '~'
  }).length

const LAGOON = Array.from({ length: CELL_COUNT }, (_, cell) => cell).filter(
  (cell) => MAP[cell] === '~' || waterNeighbors(cell) >= 2,
)
const SAND_SPOTS = Array.from({ length: CELL_COUNT }, (_, cell) => cell).filter(
  (cell) => !LAGOON.includes(cell) && !WALLS.has(cell) && !SPAWNS.includes(cell),
)

const origin = (cell: number) => ({
  x: (cell % WIDTH) * SIZE,
  y: Math.floor(cell / WIDTH) * SIZE,
})

const cells = (inflate: number) =>
  LAGOON.map((cell) => {
    const { x, y } = origin(cell)
    return (
      <rect
        key={cell}
        x={x - inflate}
        y={y - inflate}
        width={SIZE + inflate * 2}
        height={SIZE + inflate * 2}
      />
    )
  })

const ArenaScenery = memo(() => (
  <svg
    className="water-arena-scenery"
    viewBox={`0 0 ${WIDTH_PX} ${HEIGHT_PX}`}
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <defs>
      <filter
        id="water-arena-goo"
        x="-20"
        y="-20"
        width={WIDTH_PX + 40}
        height={HEIGHT_PX + 40}
        filterUnits="userSpaceOnUse"
      >
        <feGaussianBlur stdDeviation="5" />
        <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 20 -9" />
      </filter>
      <pattern id="water-arena-sand" width="18" height="14" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="4" r="0.8" fill="#d9ab68" />
        <circle cx="12" cy="9" r="0.7" fill="#fff3cf" />
        <circle cx="15" cy="2" r="0.5" fill="#c99a5a" />
      </pattern>
      <radialGradient id="water-arena-lagoon" cx="50%" cy="50%" r="60%">
        <stop offset="0" stopColor="#1f9fb4" />
        <stop offset="0.6" stopColor="#3cc4c4" />
        <stop offset="1" stopColor="#7fe3cf" />
      </radialGradient>
      <pattern id="water-arena-ripples" width="28" height="18" patternUnits="userSpaceOnUse">
        <path
          d="M2 6 q4 -3 8 0 t8 0 M10 14 q4 -3 8 0 t8 0"
          fill="none"
          stroke="#e6fffb"
          strokeOpacity="0.45"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </pattern>
      <mask id="water-arena-lagoon-mask">
        <g filter="url(#water-arena-goo)" fill="white">
          {cells(0)}
        </g>
      </mask>
      <symbol id="water-arena-reef" viewBox="0 0 32 32">
        <ellipse cx="16" cy="25" rx="13" ry="5" fill="#0d3c44" opacity="0.35" />
        <path
          d="M4 22 C3 14 8 8 15 8 C23 7 29 13 28 21 C28 26 22 28 16 28 C9 28 4 27 4 22 Z"
          fill="#4f6f6c"
        />
        <path d="M6 19 C7 13 11 10 16 10 C21 10 25 13 26 18 C21 16 11 16 6 19 Z" fill="#7d9a92" />
        <path
          d="M11 17 v-6 M11 13 l-3 -3 M11 12 l3 -3 M21 18 v-7 M21 13 l3 -3 M21 14 l-3 -2"
          stroke="#ff7f7a"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="16" cy="19" r="2.6" fill="#ffb36b" />
        <circle cx="25" cy="22" r="1.6" fill="#ff9cc0" />
        <circle cx="8" cy="23" r="1.4" fill="#ffd27a" />
      </symbol>
      <symbol id="water-arena-shell" viewBox="0 0 8 8">
        <path d="M4 7 L1 3 Q4 0 7 3 Z" fill="#ffd8c7" stroke="#d99a86" strokeWidth="0.6" />
      </symbol>
    </defs>

    <rect width={WIDTH_PX} height={HEIGHT_PX} fill="#f1d496" />
    <rect width={WIDTH_PX} height={HEIGHT_PX} fill="url(#water-arena-sand)" />
    <g filter="url(#water-arena-goo)" fill="#e2b977">
      {cells(7)}
    </g>
    <g filter="url(#water-arena-goo)" fill="#f7fffd" opacity="0.9">
      {cells(3)}
    </g>
    <g mask="url(#water-arena-lagoon-mask)">
      <rect width={WIDTH_PX} height={HEIGHT_PX} fill="url(#water-arena-lagoon)" />
      <rect
        className="water-arena-ripples"
        width={WIDTH_PX + 28}
        height={HEIGHT_PX}
        fill="url(#water-arena-ripples)"
      />
    </g>

    {SAND_SPOTS.filter((_, index) => index % 3 === 1).map((cell, index) => {
      const { x, y } = origin(cell)
      return (
        <use
          key={cell}
          href="#water-arena-shell"
          x={x + (index % 2 ? 3 : 22)}
          y={y + (index % 2 ? 22 : 3)}
          width="7"
          height="7"
        />
      )
    })}

    {SPAWNS.map((cell, index) => {
      const { x, y } = origin(cell)
      return (
        <circle
          key={cell}
          className="water-arena-spawn"
          data-team={index % 2}
          cx={x + SIZE / 2}
          cy={y + SIZE / 2}
          r="11"
        />
      )
    })}

    {[...WALLS].map((cell) => {
      const { x, y } = origin(cell)
      return <use key={cell} href="#water-arena-reef" x={x} y={y} width={SIZE} height={SIZE} />
    })}
  </svg>
))
ArenaScenery.displayName = 'ArenaScenery'

export { ArenaScenery }
