import { FortuneTube } from './FortuneTube.tsx'
import type { FortuneTone } from './fortune.reducer.ts'

type StagePhase = 'draw' | 'shaking' | 'revealing'

interface FortuneStageProps {
  phase: StagePhase
  seal: string
  tone: FortuneTone
  buttonLabel: string
  canDraw: boolean
  showStickIcon: boolean
  note: string
  warnNote: boolean
  onDraw: () => void
}

interface RuyiDrawButtonProps {
  label: string
  disabled: boolean
  showStickIcon: boolean
  onClick: () => void
}

const RuyiDrawButton = ({ label, disabled, showStickIcon, onClick }: RuyiDrawButtonProps) => (
  <button type="button" className="fortune-draw" onClick={onClick} disabled={disabled}>
    <svg className="fortune-draw-plaque" viewBox="0 0 320 76" aria-hidden="true">
      <defs>
        <linearGradient id="plaqueRed" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dd5336" />
          <stop offset="0.52" stopColor="#c43922" />
          <stop offset="1" stopColor="#9f2614" />
        </linearGradient>
        <linearGradient id="plaqueGold" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#cfa04d" />
          <stop offset="0.5" stopColor="#f4dc95" />
          <stop offset="1" stopColor="#c69542" />
        </linearGradient>
      </defs>
      <path
        d="M 64 10 L 256 10 C 268 10 272 18 282 18 A 20 20 0 0 1 282 58 C 272 58 268 66 256 66 L 64 66 C 52 66 48 58 38 58 A 20 20 0 0 1 38 18 C 48 18 52 10 64 10 Z"
        fill="url(#plaqueRed)"
        stroke="url(#plaqueGold)"
        strokeWidth="3.2"
      />
      <path
        d="M 66 15 L 254 15 C 265 15 269 23 280 23 A 15 15 0 0 1 280 53 C 269 53 265 61 254 61 L 66 61 C 55 61 51 53 40 53 A 15 15 0 0 1 40 23 C 51 23 55 15 66 15 Z"
        fill="none"
        stroke="rgba(255, 229, 166, 0.58)"
        strokeWidth="1.4"
      />
      <g fill="none" stroke="rgba(255, 220, 154, 0.34)" strokeWidth="1.4" strokeLinecap="round">
        <path d="M 32 45 c 4 -9 14 -9 18 0 c 5 -5 12 -2 10 5" />
        <path d="M 288 45 c -4 -9 -14 -9 -18 0 c -5 -5 -12 -2 -10 5" />
      </g>
    </svg>
    <span className="fortune-draw-label">
      <span>{label}</span>
      {showStickIcon && (
        <svg className="fortune-draw-icon" viewBox="0 0 28 32" aria-hidden="true">
          <g transform="translate(15 16) rotate(26)">
            <rect
              x="-4"
              y="-14"
              width="8"
              height="28"
              rx="3"
              fill="#ebd09b"
              stroke="#7c471b"
              strokeWidth="1.1"
            />
            <rect
              x="-4"
              y="-14"
              width="8"
              height="7"
              rx="3"
              fill="#d94932"
              stroke="#7c471b"
              strokeWidth="1"
            />
            <line x1="-3.5" y1="-5" x2="3.5" y2="-5" stroke="#a83220" strokeWidth="1.2" />
          </g>
        </svg>
      )}
    </span>
  </button>
)

const FortuneStage = ({
  phase,
  seal,
  tone,
  buttonLabel,
  canDraw,
  showStickIcon,
  note,
  warnNote,
  onDraw,
}: FortuneStageProps) => (
  <div className="fortune-stage">
    <h2 className="fortune-title">每日求籤</h2>
    <p className="fortune-subtitle">誠心祈願 · 靜心求籤</p>
    <div className="fortune-tube-wrap">
      <button
        type="button"
        className="fortune-tube-btn"
        onClick={onDraw}
        disabled={!canDraw}
        aria-label="搖動籤筒求籤"
      >
        <FortuneTube
          shaking={phase === 'shaking'}
          revealing={phase === 'revealing'}
          revealSeal={seal}
          revealTone={tone}
        />
      </button>
    </div>
    <RuyiDrawButton
      label={buttonLabel}
      disabled={!canDraw}
      showStickIcon={showStickIcon}
      onClick={onDraw}
    />
    <p className={warnNote ? 'fortune-cost-note is-warn' : 'fortune-cost-note'}>{note}</p>
  </div>
)

export { FortuneStage }
export type { StagePhase }
