import type { pastureHazards } from '../model/pasture.helper.ts'
import type { ReadyProduction } from '../model/production.helper.ts'
import { pastureCollectionFits } from '../model/production-view.helper.ts'
import { FarmProductionToolbar, FarmSceneTool } from './FarmProductionToolbar.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import type { PastureSelection } from './pasture-selection.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmPastureToolbarProps {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  hazards: ReturnType<typeof pastureHazards>
  busy: boolean
  onSelect: (selection: PastureSelection) => void
  onClear: (type: 'swat-mosquito' | 'sweep-poop') => void
}
const FarmPastureToolbar = ({
  overlay,
  stock,
  hazards,
  busy,
  onSelect,
  onClear,
}: FarmPastureToolbarProps) => {
  const { t } = useFarmLocale()
  const ready = stock.animals.some((animal) => animal.readyBatches > 0)
  const collectFull = !pastureCollectionFits(stock)
  return (
    <FarmProductionToolbar overlay={overlay}>
      {overlay.own && (
        <FarmSceneTool
          asset="tool-harvest-all"
          label={t('collectAllPasture')}
          hint={t('hintCollect')}
          disabled={busy || !ready || collectFull}
          disabledReason={t(busy ? 'actionBusy' : collectFull ? 'inventoryFull' : 'noPastureReady')}
          onClick={() => overlay.dispatch({ type: 'collect-all-pasture' })}
        />
      )}
      <FarmSceneTool
        asset="icon-fodder"
        label={t('addFodder')}
        onClick={() => onSelect({ kind: 'fodder' })}
      />
      {overlay.own && (
        <FarmSceneTool
          asset="tool-shop"
          label={t('animalShop')}
          onClick={() => onSelect({ kind: 'shop' })}
        />
      )}
      <FarmSceneTool
        asset="basket"
        label={t('animalStock')}
        onClick={() => onSelect({ kind: 'stock' })}
      />
      <FarmSceneTool
        asset="tool-swatter"
        label={t('swatMosquito')}
        disabled={busy || hazards.mosquitoes === 0}
        disabledReason={t(busy ? 'actionBusy' : 'noMosquitoes')}
        onClick={() => onClear('swat-mosquito')}
      />
      <FarmSceneTool
        asset="tool-broom"
        label={t('sweepPoop')}
        disabled={busy || hazards.poop === 0 || stock.poop >= 999}
        disabledReason={t(busy ? 'actionBusy' : stock.poop >= 999 ? 'inventoryFull' : 'noPoop')}
        onClick={() => onClear('sweep-poop')}
      />
    </FarmProductionToolbar>
  )
}

export { FarmPastureToolbar }
