import { ArenaSprites } from './ArenaSprites.tsx'
import { memo } from 'react'
import { neighbors } from '@/plugins/games/water-balloon-arena/model/grid.helper.ts'
import {
  CELL_COUNT,
  LAYOUTS,
  SPAWNS,
  WIDTH,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'

const SIZE = 32
const HEIGHT_PX = (CELL_COUNT / WIDTH) * SIZE
const WIDTH_PX = WIDTH * SIZE

const ArenaPatterns = () => (
  <>
    <pattern id="water-arena-sand" width="18" height="14" patternUnits="userSpaceOnUse">
      <circle cx="3" cy="4" r="0.8" fill="#d9ab68" />
      <circle cx="12" cy="9" r="0.7" fill="#fff3cf" />
      <circle cx="15" cy="2" r="0.5" fill="#c99a5a" />
    </pattern>
    <radialGradient id="water-arena-lagoon" cx="50%" cy="50%" r="60%">
      <stop offset="0" stopColor="#1188bd" />
      <stop offset="0.6" stopColor="#19c4d3" />
      <stop offset="1" stopColor="#7aefce" />
    </radialGradient>
    <pattern id="water-arena-ripples" width="28" height="18" patternUnits="userSpaceOnUse">
      <path
        d="M2 6 q3 2 6 0 t6 0 M15 14 q3 2 6 0"
        fill="none"
        stroke="#e6fffb"
        strokeOpacity="0.33"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <circle cx="24" cy="4" r=".8" fill="#ebffff" opacity=".65" />
    </pattern>
    <pattern id="water-arena-glints" width="73" height="57" patternUnits="userSpaceOnUse">
      <path
        d="M10 30q4 0 4-5 0 5 4 5-4 0-4 5 0-5-4-5M52 10q2 0 2-3 0 3 2 3-2 0-2 3 0-3-2-3"
        fill="white"
        opacity=".88"
      />
      <path
        d="M24 45q5 2 9 0t9 0"
        stroke="#0b79aa"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        opacity=".18"
      />
    </pattern>
  </>
)

const ArenaScenery = memo(({ layout }: { layout: number }) => {
  const { tiles, walls } = LAYOUTS[layout]
  const lagoon = Array.from({ length: CELL_COUNT }, (_, cell) => cell).filter(
    (cell) =>
      tiles[cell] === '~' || neighbors(cell).filter((next) => tiles[next.cell] === '~').length >= 2,
  )
  const sandSpots = Array.from({ length: CELL_COUNT }, (_, cell) => cell).filter(
    (cell) => !lagoon.includes(cell) && !walls.has(cell) && !SPAWNS.includes(cell),
  )

  const origin = (cell: number) => ({
    x: (cell % WIDTH) * SIZE,
    y: Math.floor(cell / WIDTH) * SIZE,
  })

  const cells = (inflate: number) =>
    lagoon.map((cell) => {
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

  return (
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
          <feGaussianBlur stdDeviation="4" />
          <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 20 -9" />
        </filter>
        <ArenaPatterns />
        <mask id="water-arena-lagoon-mask">
          <g filter="url(#water-arena-goo)" fill="white">
            {cells(0)}
          </g>
        </mask>
        <ArenaSprites />
      </defs>

      <rect width={WIDTH_PX} height={HEIGHT_PX} fill="#ffdf9d" />
      <rect width={WIDTH_PX} height={HEIGHT_PX} fill="url(#water-arena-sand)" />
      <g filter="url(#water-arena-goo)" fill="#edb574">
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
        <rect width={WIDTH_PX} height={HEIGHT_PX} fill="url(#water-arena-glints)" />
      </g>

      {sandSpots
        .filter((_, index) => index % 3 === 1)
        .map((cell, index) => {
          const { x, y } = origin(cell)
          return (
            <use
              key={cell}
              href="#water-arena-starfish"
              x={x + (index % 2 ? 3 : 22)}
              y={y + (index % 2 ? 22 : 3)}
              width="9"
              height="9"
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

      {[...walls].map((cell) => {
        const { x, y } = origin(cell)
        return (
          <use
            key={cell}
            href="#water-arena-reef"
            color={cell % 3 === 1 ? '#fc84ba' : '#ff7063'}
            transform={
              cell % 2 ? `translate(${x + SIZE} ${y}) scale(-1 1)` : `translate(${x} ${y})`
            }
            width={SIZE}
            height={SIZE}
          />
        )
      })}
    </svg>
  )
})
ArenaScenery.displayName = 'ArenaScenery'

export { ArenaScenery }
