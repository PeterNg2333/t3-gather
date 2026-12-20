import type { PointerEvent } from 'react'
import { ART_SIZE, SPIN_PICKER_URL } from '@/plugins/games/billiards/assets.manifest.ts'
import { clampTip } from '@/plugins/games/billiards/model/cue.helper.ts'
import type { Spin } from './billiards.hooks.ts'

const spinFromPointer = (event: PointerEvent<SVGSVGElement>): Spin => {
  const rect = event.currentTarget.getBoundingClientRect()
  const side = (((event.clientX - rect.left) / rect.width) * 2 - 1) / ART_SIZE.spinFace
  const vertical = (1 - ((event.clientY - rect.top) / rect.height) * 2) / ART_SIZE.spinFace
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
        <image href={SPIN_PICKER_URL} x="-1" y="-1" width="2" height="2" />
        <circle
          cx={spin.side * ART_SIZE.spinFace}
          cy={-spin.vertical * ART_SIZE.spinFace}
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
