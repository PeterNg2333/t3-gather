import { POWER } from './render.constants.ts'

interface PowerMeterProps {
  power: number
  pullPower: number | null
  onPower: (power: number) => void
}

const toneClass = (percent: number): string => {
  if (percent >= 75) return 'is-high'
  if (percent >= 40) return 'is-mid'
  return 'is-soft'
}

const PowerMeter = ({ power, pullPower, onPower }: PowerMeterProps) => {
  const shown = pullPower ?? power
  return (
    <label className="billiards-power-block">
      <div className="billiards-power-head">
        <span>Power {shown}%</span>
        <span className="billiards-power-caption">
          {pullPower !== null ? 'Pulling cue…' : 'Slider or pull cue'}
        </span>
      </div>
      <div className={`billiards-power-bar ${toneClass(shown)}`}>
        <div className="billiards-power-fill" style={{ width: `${shown}%` }} />
        <input
          type="range"
          className="billiards-power-range"
          aria-label="Shot power"
          min={POWER.minPercent}
          max={POWER.maxPercent}
          value={shown}
          onChange={(event) => onPower(Number(event.currentTarget.value))}
        />
      </div>
    </label>
  )
}

export { PowerMeter }
