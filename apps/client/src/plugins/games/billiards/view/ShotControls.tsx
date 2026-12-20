import { ChevronLeft, ChevronRight } from 'lucide-react'
import { ASSIST_ICONS } from '@/plugins/games/billiards/assets.manifest.ts'
import type { AssistLevel } from '@/plugins/games/billiards/model/billiards.types.ts'
import { ASSIST_LEVELS } from '@/plugins/games/billiards/model/constants.ts'
import type { Spin } from './billiards.hooks.ts'
import { ASSIST_LABELS } from './view-text.catalog.ts'
import { SpinPicker } from './SpinPicker.tsx'

interface ShotControlsProps {
  power: number
  spin: Spin
  assist: AssistLevel
  canShoot: boolean
  hint: string | null
  onPower: (power: number) => void
  onSpin: (spin: Spin) => void
  onAssist: (level: AssistLevel) => void
  onNudge: (steps: number) => void
  onShoot: () => void
}

const ShotControls = (props: ShotControlsProps) => (
  <div className="billiards-controls">
    <SpinPicker spin={props.spin} onChange={props.onSpin} />
    <div className="billiards-control-stack">
      <label className="billiards-power">
        <span>Power {props.power}%</span>
        <input
          type="range"
          min={1}
          max={100}
          value={props.power}
          onChange={(event) => props.onPower(Number(event.currentTarget.value))}
        />
      </label>
      <div className="billiards-row" role="group" aria-label="Assist level">
        {ASSIST_LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            className="billiards-chip"
            aria-pressed={props.assist === level}
            title={ASSIST_LABELS[level].hint}
            onClick={() => props.onAssist(level)}
          >
            <img src={ASSIST_ICONS[level]} alt="" width={22} height={22} />
            {ASSIST_LABELS[level].label}
          </button>
        ))}
      </div>
      <div className="billiards-row">
        <button
          type="button"
          className="billiards-chip"
          aria-label="Turn aim left"
          onClick={() => props.onNudge(1)}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="billiards-chip"
          aria-label="Turn aim right"
          onClick={() => props.onNudge(-1)}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="billiards-shoot"
          disabled={!props.canShoot}
          onClick={props.onShoot}
        >
          Shoot
        </button>
      </div>
      {props.hint && <p className="billiards-hint">{props.hint}</p>}
    </div>
  </div>
)

export { ShotControls }
