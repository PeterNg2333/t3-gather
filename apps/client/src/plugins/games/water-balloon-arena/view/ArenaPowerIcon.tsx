import type { ArenaFrame } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  POWER_LABELS,
  POWER_UPS,
  type PowerUp,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'

const ICONS = {
  capacity: (
    <>
      <path fill="#ff548b" d="M19 11 16 5l10 1-3 6c17 5 14 30-3 30S1 18 19 11Z" />
      <path fill="#cb266b" stroke="none" d="M8 29c4 11 23 7 24-6 5 18-20 25-24 6Z" />
      <path d="M18 11h6" />
      <path d="M12 24q1-5 6-7" stroke="white" strokeWidth="4" />
      <path fill="#92f754" d="M31 23h7v6h6v7h-6v6h-7v-6h-6v-7h6Z" />
      <path d="M33 26h3" stroke="#efffbc" strokeWidth="2" />
    </>
  ),
  range: (
    <>
      <path
        fill="#369aff"
        d="M10 37Q8 27 3 20q8-1 13 4Q14 14 24 4q9 11 8 20 5-6 13-4-6 8-7 17-14 9-28 0Z"
      />
      <path fill="#65f3ff" stroke="none" d="M12 34 7 22l12 8q-3-12 5-22 6 10 3 22l13-8-5 12Z" />
      <path fill="white" strokeWidth="2.3" d="M3 31 15 20v7h18v-7l12 11-12 11v-7H15v7Z" />
      <path d="M10 14 7 10m31 4 3-4" stroke="#16468a" strokeWidth="6" />
      <path d="M10 14 7 10m31 4 3-4" stroke="#a5fbff" />
    </>
  ),
  speed: (
    <g transform="rotate(-12 24 24)">
      <path fill="#ffba1b" d="M8 32 13 10l15 2q0 10 11 13 6 1 5 12H9Z" />
      <path fill="#ff722b" stroke="none" d="M10 31 14 17l6 2 6 13Z" />
      <path fill="#fff5ca" d="M8 32h36v4q0 4-6 4H11q-5 0-3-8Z" />
      <path d="m28 18-5 2m9 3-5 2" strokeWidth="2.5" />
      <path fill="#fffdf2" d="M20 21Q17 11 4 5q-1 8 5 12l-5-1q3 12 14 10Z" />
      <path d="m10 13 6 6" stroke="#ffb736" strokeWidth="2" />
    </g>
  ),
}

const ArenaPowerIcon = ({ kind }: { kind: PowerUp }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 48 48"
    stroke="#192b50"
    strokeWidth="3"
    strokeLinejoin="round"
    strokeLinecap="round"
  >
    {ICONS[kind]}
  </svg>
)

const ArenaPowerList = ({ player }: { player?: ArenaFrame['players'][number] }) => (
  <div className="water-arena-power">
    <h4>Power-ups</h4>
    <ul aria-label="Power-ups">
      {POWER_UPS.map((kind) => (
        <li key={kind} data-power={kind}>
          <ArenaPowerIcon kind={kind} />
          <span>{POWER_LABELS[kind].stat}</span>
          {player && <strong>{player.power[kind]}</strong>}
        </li>
      ))}
    </ul>
  </div>
)

export { ArenaPowerIcon, ArenaPowerList }
