import { Droplets, Footprints, MoveHorizontal } from 'lucide-react'
import type { ArenaFrame } from '@/plugins/games/water-balloon-arena/model/arena.dto.ts'
import {
  POWER_LABELS,
  POWER_UPS,
  type PowerUp,
} from '@/plugins/games/water-balloon-arena/model/constants.ts'

const ICONS = { capacity: Droplets, range: MoveHorizontal, speed: Footprints }

const ArenaPowerIcon = ({ kind }: { kind: PowerUp }) => {
  const Icon = ICONS[kind]
  return <Icon aria-hidden="true" />
}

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
