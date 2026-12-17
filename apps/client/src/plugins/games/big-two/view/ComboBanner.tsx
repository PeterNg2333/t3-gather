import { comboName } from '@/plugins/games/big-two/model/combo.helper.ts'
import type { Combo } from '@/plugins/games/big-two/model/table.dto.ts'
import { useTimedFlag } from './big-two.hooks.ts'

const BANNER_MS = 1_400

const ComboBanner = ({ combo }: { combo: Combo }) => {
  const visible = useTimedFlag(combo.size === 5, BANNER_MS)
  if (!visible) return null
  return (
    <div className="big-two-banner" aria-hidden="true">
      <span>{comboName(combo)}</span>
    </div>
  )
}

export { ComboBanner }
