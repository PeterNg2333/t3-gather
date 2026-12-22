import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { ASSIST_ICONS } from '@/plugins/games/billiards/assets.manifest.ts'
import type {
  AssistLevel,
  CueClearance,
  SpinTip,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { ASSIST_LEVELS, BALL, CUE, JUMP_SHOT } from '@/plugins/games/billiards/model/constants.ts'
import { PowerMeter } from './PowerMeter.tsx'
import { AIM_TUNING } from './render.constants.ts'
import { SpinPicker } from './SpinPicker.tsx'
import { ASSIST_LABELS, VIEW_TEXT } from './view-text.catalog.ts'

interface ShotControlsProps {
  power: number
  pullPower: number | null
  spin: SpinTip
  elevation: number
  clearance: CueClearance
  jumpMeters: number
  autoResetSpin: boolean
  fineAim: boolean
  assist: AssistLevel
  maxAssist: AssistLevel
  canShoot: boolean
  hint: string | null
  onPower: (power: number) => void
  onSpin: (spin: SpinTip) => void
  onElevation: (degrees: number) => void
  onToggleJump: () => void
  onToggleAutoResetSpin: () => void
  onToggleFineAim: () => void
  onAssist: (level: AssistLevel) => void
  onNudge: (steps: number) => void
  onShoot: () => void
}

const HoldNudgeButton = ({
  direction,
  label,
  onNudge,
  children,
}: {
  direction: 1 | -1
  label: string
  onNudge: (steps: number) => void
  children: React.ReactNode
}) => {
  const timer = useRef<number | null>(null)
  const stop = () => {
    if (timer.current !== null) {
      window.clearInterval(timer.current)
      timer.current = null
    }
  }
  const start = () => {
    stop()
    onNudge(direction)
    timer.current = window.setInterval(() => onNudge(direction), AIM_TUNING.holdRepeatMs)
  }
  return (
    <button
      type="button"
      className="billiards-chip billiards-chip-compact"
      aria-label={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={(event) => {
        if (event.detail === 0) onNudge(direction)
      }}
    >
      {children}
    </button>
  )
}

const liftCaption = (jumpMeters: number, bridgeActive: boolean): string => {
  if (jumpMeters >= JUMP_SHOT.minShownMeters) {
    const height = `Jump ${Math.round(jumpMeters * 100)} cm`
    return jumpMeters > BALL.radius * 2 ? `${height} · clears a ball` : height
  }
  return bridgeActive ? 'Bridge active' : 'Curve / Massé'
}

const ShotControls = (props: ShotControlsProps) => {
  const effectiveLift = Math.max(props.elevation, props.clearance.minElevation)
  return (
    <div className="billiards-controls">
      <SpinPicker
        spin={props.spin}
        autoReset={props.autoResetSpin}
        onChange={props.onSpin}
        onToggleAutoReset={props.onToggleAutoResetSpin}
      />
      <div className="billiards-control-stack">
        <div className="billiards-lift-block">
          <div className="billiards-power-head">
            <span>Cue Lift {effectiveLift}°</span>
            <span className="billiards-power-caption">
              {liftCaption(props.jumpMeters, props.clearance.bridgeActive)}
            </span>
          </div>
          <div className="billiards-lift-row">
            <input
              type="range"
              className="billiards-lift-slider"
              aria-label="Cue elevation angle"
              min={props.clearance.minElevation}
              max={CUE.maxElevationDeg}
              value={effectiveLift}
              onChange={(event) => props.onElevation(Number(event.currentTarget.value))}
            />
            <button
              type="button"
              className="billiards-chip billiards-chip-compact"
              aria-pressed={props.elevation >= JUMP_SHOT.presetElevation}
              title="Raise the cue and hit down to hop over a ball"
              onClick={props.onToggleJump}
            >
              {VIEW_TEXT.jump}
            </button>
          </div>
          {props.clearance.reason && (
            <span className="billiards-lift-note">{props.clearance.reason}</span>
          )}
        </div>
        <PowerMeter power={props.power} pullPower={props.pullPower} onPower={props.onPower} />
        <div className="billiards-assist-row" role="group" aria-label="Assist level">
          {ASSIST_LEVELS.map((level) => {
            const locked = level > props.maxAssist
            return (
              <button
                key={level}
                type="button"
                className="billiards-chip billiards-chip-compact"
                aria-pressed={props.assist === level}
                disabled={locked}
                title={
                  locked
                    ? `Capped at ${ASSIST_LABELS[props.maxAssist].label} by room rules`
                    : ASSIST_LABELS[level].hint
                }
                onClick={() => props.onAssist(level)}
              >
                <img src={ASSIST_ICONS[level]} alt="" width={16} height={16} />
                {ASSIST_LABELS[level].label}
              </button>
            )
          })}
        </div>
        <div className="billiards-row billiards-action-row">
          <HoldNudgeButton direction={1} label="Turn aim left" onNudge={props.onNudge}>
            <ChevronLeft size={16} aria-hidden />
          </HoldNudgeButton>
          <button
            type="button"
            className="billiards-chip billiards-chip-compact"
            aria-pressed={props.fineAim}
            title="Fine aim mode (or hold Shift while dragging)"
            onClick={props.onToggleFineAim}
          >
            {VIEW_TEXT.fineAim}
          </button>
          <HoldNudgeButton direction={-1} label="Turn aim right" onNudge={props.onNudge}>
            <ChevronRight size={16} aria-hidden />
          </HoldNudgeButton>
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
}

export { ShotControls }
