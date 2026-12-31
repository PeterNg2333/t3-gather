import type { AvatarArt } from '@/kernel/sdk.ts'
import { ArenaAvatar } from './ArenaAvatar.tsx'
import { ArenaPowerIcon } from './ArenaPowerIcon.tsx'
import { ArenaScenery } from './ArenaScenery.tsx'
import type { ArenaFrame, Move } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  CELL_COUNT,
  CRATES,
  HEIGHT,
  LAYOUTS,
  MAP_NAME,
  POWER_LABELS,
  TEAM_NAMES,
  WIDTH,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'

type AvatarLookup = (uid: string, facing: Move) => AvatarArt | null

const tileKind = (
  cell: number,
  walls: ReadonlySet<number>,
  crates: ReadonlySet<number>,
  tiles: string,
) => {
  if (walls.has(cell)) return 'reef'
  if (crates.has(cell)) return 'crate'
  if (tiles[cell] === '~') return 'water'
  return 'sand'
}

const ArenaBoard = ({
  frame,
  uid,
  avatarOf,
}: {
  frame: ArenaFrame | null
  uid: string
  avatarOf: AvatarLookup
}) => {
  const layout = frame?.layout ?? 0
  const { tiles, walls } = LAYOUTS[layout]
  const players = frame?.players.filter((player) => player.status !== 'out') ?? []
  const crates = new Set(frame?.crates ?? CRATES)
  const splashes = new Set(frame?.splashes)
  const balloons = new Map(frame?.balloons.map((balloon) => [balloon.cell, balloon]))
  const pickups = new Map(frame?.pickups.map((pickup) => [pickup.cell, pickup.kind]))
  const playerLabels = players.map((player) => {
    const row = Math.floor(player.cell / WIDTH) + 1
    const column = (player.cell % WIDTH) + 1
    return `${player.name}, ${TEAM_NAMES[player.team]}, row ${row}, column ${column}${player.status === 'trapped' ? ', trapped' : ''}`
  })
  const pickupLabels = [...pickups].map(
    ([cell, kind]) =>
      `${POWER_LABELS[kind].pickup}, row ${Math.floor(cell / WIDTH) + 1}, column ${(cell % WIDTH) + 1}`,
  )
  const boardLabel = [MAP_NAME, ...playerLabels, ...pickupLabels].join('. ')

  return (
    <div className="water-arena-board" role="img" aria-label={boardLabel}>
      <div className="water-arena-grid" aria-hidden="true">
        <ArenaScenery layout={layout} />
        {Array.from({ length: CELL_COUNT }, (_, cell) => {
          const balloon = balloons.get(cell)
          const power = pickups.get(cell)
          const tile = tileKind(cell, walls, crates, tiles)
          return (
            <div
              key={cell}
              className="water-arena-tile"
              data-tile={tile}
              data-splash={splashes.has(cell)}
            >
              {tile === 'crate' && (
                <svg className="water-arena-crate" viewBox="0 0 32 32">
                  <use href="#water-arena-crate" width="32" height="32" />
                </svg>
              )}
              {power && (
                <span
                  className="water-arena-pickup"
                  data-power={power}
                  title={POWER_LABELS[power].pickup}
                >
                  <ArenaPowerIcon kind={power} />
                </span>
              )}
              {balloon && (
                <span
                  className="water-arena-balloon"
                  data-urgent={balloon.burstsAt - (frame?.elapsed ?? 0) < 800}
                >
                  <span className="water-arena-fuse">
                    {Math.max(0, (balloon.burstsAt - (frame?.elapsed ?? 0)) / 1000).toFixed(1)}
                  </span>
                </span>
              )}
            </div>
          )
        })}
        {players.map((player) => (
          <span
            key={player.uid}
            className="water-arena-pawn"
            data-team={player.team}
            data-trapped={player.status === 'trapped'}
            data-self={player.uid === uid}
            title={player.name}
            style={{
              left: `${(((player.cell % WIDTH) + 0.5) / WIDTH) * 100}%`,
              top: `${((Math.floor(player.cell / WIDTH) + 0.5) / HEIGHT) * 100}%`,
            }}
          >
            {(() => {
              const blob = <span className="water-arena-blob" />
              const art = avatarOf(player.uid, player.facing)
              return art ? <ArenaAvatar art={art} fallback={blob} /> : blob
            })()}
            <span className="water-arena-pawn-tag">
              {(frame?.players.indexOf(player) ?? 0) + 1}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

export { ArenaBoard }
export type { AvatarLookup }
