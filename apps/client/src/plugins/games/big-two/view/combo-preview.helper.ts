import { classify, comboName } from '@/plugins/games/big-two/model/combo.helper.ts'
import type { BigTwoOptions } from '@/plugins/games/big-two/model/table.dto.ts'

type ComboTone = 'ready' | 'blocked' | 'invalid' | 'idle'

interface ComboPreview {
  label: string
  tone: ComboTone
}

interface ComboPreviewInput {
  chosen: readonly number[]
  options: BigTwoOptions
  turn: boolean
  error: Error | null
}

const comboPreview = ({ chosen, options, turn, error }: ComboPreviewInput): ComboPreview | null => {
  if (chosen.length === 0) return null
  const combo = classify(chosen, options)
  if (!combo) return { label: '唔係牌型', tone: 'invalid' }
  const label = comboName(combo)
  if (!turn) return { label, tone: 'idle' }
  return { label, tone: error ? 'blocked' : 'ready' }
}

export { comboPreview }
export type { ComboPreview, ComboTone }
