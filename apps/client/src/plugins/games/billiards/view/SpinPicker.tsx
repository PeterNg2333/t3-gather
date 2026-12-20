import type { PointerEvent } from 'react'
import { CUE } from '@/plugins/games/billiards/model/constants.ts'
import { clampTip } from '@/plugins/games/billiards/model/cue.helper.ts'
import type { Spin } from './billiards.hooks.ts'

const spinFromPointer = (event: PointerEvent<SVGSVGElement>): Spin => {
  const rect = event.currentTarget.getBoundingClientRect()
  const side = ((event.clientX - rect.left) / rect.width) * 2 - 1
  const vertical = 1 - ((event.clientY - rect.top) / rect.height) * 2
  const [clampedSide, clampedVertical] = clampTip(side, vertical)
  return { side: clampedSide, vertical: clampedVertical }
}

const SpinPicker = ({ spin, onChange }: { spin: Spin; onChange: (spin: Spin) => void }) => {
  const update = (event: PointerEvent<SVGSVGElement>) => {
    if (event.buttons === 0 && event.type === 'pointermove') return
    onChange(spinFromPointer(event))
  }
  return (
    <div className="billiards-spin">
      <svg
        viewBox="-1 -1 2 2"
        role="slider"
        aria-label="Cue tip position"
        aria-valuetext={`side ${spin.side.toFixed(2)}, height ${spin.vertical.toFixed(2)}`}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          update(event)
        }}
        onPointerMove={update}
        onDoubleClick={() => onChange({ side: 0, vertical: 0 })}
      >
        <circle r="0.96" fill="#f7f3e8" stroke="#c9c2b2" strokeWidth="0.04" />
        <circle
          r={CUE.maxTipOffset}
          fill="none"
          stroke="#9aa3ad"
          strokeWidth="0.02"
          strokeDasharray="0.06 0.05"
        />
        <path d="M -0.96 0 H 0.96 M 0 -0.96 V 0.96" stroke="#d8d1c2" strokeWidth="0.02" />
        <circle
          cx={spin.side}
          cy={-spin.vertical}
          r="0.12"
          fill="#2f6fd6"
          stroke="#fff"
          strokeWidth="0.03"
        />
      </svg>
      <button
        type="button"
        className="billiards-chip"
        onClick={() => onChange({ side: 0, vertical: 0 })}
      >
        Centre
      </button>
    </div>
  )
}

export { SpinPicker }
