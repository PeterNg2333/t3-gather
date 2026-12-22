import type { SpinTip } from './billiards.types.ts'
import { CUE, SPIN_LIMITS } from './constants.ts'

type SpinPresetId =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'center'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right'

interface SpinPreset {
  id: SpinPresetId
  symbol: string
  label: string
  tip: SpinTip
}

interface SpinSummary {
  title: string
  detail: string
  active: boolean
}

const AXIS = SPIN_LIMITS.axisPreset
const DIAG = SPIN_LIMITS.diagonalPreset
const ZERO_SPIN: SpinTip = { side: 0, vertical: 0 }

const SPIN_PRESETS: readonly SpinPreset[] = [
  { id: 'top-left', symbol: '↖', label: 'Top-left', tip: { side: -DIAG, vertical: DIAG } },
  { id: 'top', symbol: '↑', label: 'Top (Follow)', tip: { side: 0, vertical: AXIS } },
  { id: 'top-right', symbol: '↗', label: 'Top-right', tip: { side: DIAG, vertical: DIAG } },
  { id: 'left', symbol: '←', label: 'Left English', tip: { side: -AXIS, vertical: 0 } },
  { id: 'center', symbol: '●', label: 'Center (Stun)', tip: ZERO_SPIN },
  { id: 'right', symbol: '→', label: 'Right English', tip: { side: AXIS, vertical: 0 } },
  { id: 'bottom-left', symbol: '↙', label: 'Bottom-left', tip: { side: -DIAG, vertical: -DIAG } },
  { id: 'bottom', symbol: '↓', label: 'Bottom (Draw)', tip: { side: 0, vertical: -AXIS } },
  {
    id: 'bottom-right',
    symbol: '↘',
    label: 'Bottom-right',
    tip: { side: DIAG, vertical: -DIAG },
  },
]

const verticalTag = (vertical: number): string | null => {
  if (vertical > SPIN_LIMITS.deadzone) return 'Follow'
  if (vertical < -SPIN_LIMITS.deadzone) return 'Draw'
  return null
}

const sideTag = (side: number): string | null => {
  if (side < -SPIN_LIMITS.deadzone) return 'Left'
  if (side > SPIN_LIMITS.deadzone) return 'Right'
  return null
}

const detailFor = (vertical: string | null, side: string | null): string => {
  if (vertical === 'Follow' && side) return `Rolls forward with ${side.toLowerCase()} rail kick`
  if (vertical === 'Draw' && side) return `Pulls back with ${side.toLowerCase()} rail kick`
  if (vertical === 'Follow') return 'Cue rolls forward after contact'
  if (vertical === 'Draw') return 'Cue pulls backward after contact'
  if (side) return `Rebounds ${side.toLowerCase()} off cushions`
  return 'Clean stun shot on straight hits'
}

const describeSpin = (spin: SpinTip): SpinSummary => {
  const vertical = verticalTag(spin.vertical)
  const side = sideTag(spin.side)
  if (!vertical && !side) {
    return { title: 'Center · Stun', detail: detailFor(null, null), active: false }
  }
  const parts = [vertical, side ? `${side} English` : null].filter(Boolean)
  return {
    title: parts.join(' + '),
    detail: detailFor(vertical, side),
    active: true,
  }
}

const spinIntensity = (spin: SpinTip): number =>
  Math.min(1, Math.hypot(spin.side, spin.vertical) / CUE.maxTipOffset)

const isPresetActive = (spin: SpinTip, preset: SpinPreset): boolean =>
  Math.hypot(spin.side - preset.tip.side, spin.vertical - preset.tip.vertical) < 0.09

export { describeSpin, isPresetActive, SPIN_PRESETS, spinIntensity, ZERO_SPIN }
export type { SpinPreset, SpinPresetId, SpinSummary }
