import type { ReadyProduction } from '../model/production.helper.ts'
import type { FarmAction } from '../model/types.ts'
import {
  FarmAnimalCare,
  FarmCatCare,
  FarmPastureStock,
  FarmFodderControls,
} from './FarmPastureContext.tsx'
import { FarmPastureShopModal } from './FarmPastureShopModal.tsx'
import { FarmProductionContext } from './FarmProductionContext.tsx'
import { FarmTrainingPanel } from './FarmTrainingPanel.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import {
  pastureSelectionKey,
  pastureSelectionPoint,
  pastureSelectionTitle,
  type PastureSelection,
} from './pasture-selection.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmPastureSelectionProps {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  selected: PastureSelection | null
  onClose: () => void
  onAction: (action: FarmAction) => void
}
const FarmPastureSelection = ({
  overlay,
  stock,
  selected,
  onClose,
  onAction,
}: FarmPastureSelectionProps) => {
  const { t } = useFarmLocale()
  if (!selected) return null
  const animal =
    selected.kind === 'animal'
      ? stock.animals.find((candidate) => candidate.id === selected.id)
      : undefined
  if (selected.kind === 'animal' && !animal) return null
  const title = t(pastureSelectionTitle(selected, animal))
  if (selected.kind === 'shop' || selected.kind === 'enclosure') {
    return (
      <FarmPastureShopModal
        key={pastureSelectionKey(selected)}
        overlay={overlay}
        stock={stock}
        initialTab={selected.kind === 'enclosure' ? selected.enclosure : undefined}
        onClose={onClose}
      />
    )
  }
  return (
    <FarmProductionContext
      expanded={['training', 'stock', 'fodder'].includes(selected.kind)}
      key={pastureSelectionKey(selected)}
      overlay={overlay}
      title={title}
      point={pastureSelectionPoint(selected)}
      onClose={onClose}
    >
      {selected.kind === 'animal' && animal && (
        <FarmAnimalCare overlay={overlay} stock={stock} animal={animal} onAction={onAction} />
      )}
      {selected.kind === 'cat' && <FarmCatCare overlay={overlay} stock={stock} />}
      {selected.kind === 'fodder' && <FarmFodderControls overlay={overlay} stock={stock} />}
      {selected.kind === 'stock' && <FarmPastureStock overlay={overlay} stock={stock} />}
      {selected.kind === 'training' && <FarmTrainingPanel overlay={overlay} domain="pasture" />}
    </FarmProductionContext>
  )
}

export { FarmPastureSelection }
