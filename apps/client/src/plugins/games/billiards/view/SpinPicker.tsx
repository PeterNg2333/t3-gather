import type { PointerEvent } from 'react'
import { ART_SIZE, SPIN_PICKER_URL } from '@/plugins/games/billiards/assets.manifest.ts'
import type { SpinTip } from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE } from '@/plugins/games/billiards/model/constants.ts'
import { clampTip } from '@/plugins/games/billiards/model/cue.helper.ts'
import {
  describeSpin,
  isPresetActive,
  SPIN_PRESETS,
  ZERO_SPIN,
} from '@/plugins/games/billiards/model/spin.helper.ts'
import { VIEW_TEXT } from './view-text.catalog.ts'

interface SpinPickerProps {
  spin: SpinTip
  autoReset: boolean
  onChange: (spin: SpinTip) => void
  onToggleAutoReset: () => void
}

const SAFE_RING_RADIUS = CUE.maxTipOffset * ART_SIZE.spinFace

const spinFromPointer = (event: PointerEvent<SVGSVGElement>): SpinTip => {
  const rect = event.currentTarget.getBoundingClientRect()
  const side = (((event.clientX - rect.left) / rect.width) * 2 - 1) / ART_SIZE.spinFace
  const vertical = (1 - ((event.clientY - rect.top) / rect.height) * 2) / ART_SIZE.spinFace
  const [clampedSide, clampedVertical] = clampTip(side, vertical)
  return { side: clampedSide, vertical: clampedVertical }
}

const SpinPicker = ({ spin, autoReset, onChange, onToggleAutoReset }: SpinPickerProps) => {
  const summary = describeSpin(spin)
  const update = (event: PointerEvent<SVGSVGElement>) => {
    if (event.buttons === 0 && event.type === 'pointermove') return
    onChange(spinFromPointer(event))
  }
  return (
    <div className="billiards-spin-panel">
      <div className="billiards-spin-top">
        <div className="billiards-spin">
          <svg
            viewBox="-1.08 -1.08 2.16 2.16"
            role="slider"
            aria-label="Cue tip position"
            aria-valuetext={`${summary.title} (side ${spin.side.toFixed(2)}, height ${spin.vertical.toFixed(2)})`}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              update(event)
            }}
            onPointerMove={update}
            onDoubleClick={() => onChange(ZERO_SPIN)}
          >
            <image href={SPIN_PICKER_URL} x="-1" y="-1" width="2" height="2" />
            <line
              x1="-0.85"
              y1="0"
              x2="0.85"
              y2="0"
              stroke="rgba(19,33,29,0.28)"
              strokeWidth="0.025"
            />
            <line
              x1="0"
              y1="-0.85"
              x2="0"
              y2="0.85"
              stroke="rgba(19,33,29,0.28)"
              strokeWidth="0.025"
            />
            <circle
              cx="0"
              cy="0"
              r={SAFE_RING_RADIUS}
              fill="none"
              stroke="rgba(47,111,214,0.45)"
              strokeWidth="0.03"
              strokeDasharray="0.08 0.06"
            />
            <circle
              cx={spin.side * ART_SIZE.spinFace}
              cy={-spin.vertical * ART_SIZE.spinFace}
              r="0.14"
              fill={summary.active ? '#2f6fd6' : '#1f7a64'}
              stroke="#fff"
              strokeWidth="0.035"
            />
            <circle
              cx={spin.side * ART_SIZE.spinFace}
              cy={-spin.vertical * ART_SIZE.spinFace}
              r="0.035"
              fill="#fff"
            />
          </svg>
        </div>
        <div className="billiards-spin-grid" role="group" aria-label="Spin presets">
          {SPIN_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="billiards-spin-btn"
              title={preset.label}
              aria-label={preset.label}
              aria-pressed={isPresetActive(spin, preset)}
              onClick={() => onChange(preset.tip)}
            >
              {preset.symbol}
            </button>
          ))}
        </div>
      </div>
      <div className="billiards-spin-meta">
        <div className="billiards-spin-readout">
          <strong className="billiards-spin-title">{summary.title}</strong>
          <span className="billiards-spin-detail">{summary.detail}</span>
        </div>
        <button
          type="button"
          className="billiards-chip billiards-chip-compact"
          aria-pressed={!autoReset}
          title={autoReset ? VIEW_TEXT.resetSpinAfter : VIEW_TEXT.keepSpin}
          onClick={onToggleAutoReset}
        >
          {autoReset ? 'Auto' : 'Hold'}
        </button>
      </div>
    </div>
  )
}

export { SpinPicker }
