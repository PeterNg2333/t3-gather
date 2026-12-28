import type { pastureHazards } from '../model/pasture.helper.ts'
import type { FarmAction } from '../model/types.ts'
import { pastureYieldFits, type ReadyProduction } from '../model/production.helper.ts'
import { FarmProductionToolbar, FarmSceneTool } from './FarmProductionToolbar.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import type { HazardAction } from './pasture-effect.hooks.ts'
import type { PastureSelection } from './pasture-selection.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmPastureToolbarProps {
  overlay: FarmOverlayModel
  stock: ReadyProduction
  hazards: ReturnType<typeof pastureHazards>
  busy: boolean
  pending: boolean
  onSelect: (selection: PastureSelection) => void
  onDispatch: (action: FarmAction) => void
  onClear: (type: HazardAction) => void
}
const collectDisabledKey = (busy: boolean, collectFull: boolean) => {
  if (busy) return 'actionBusy' as const
  if (collectFull) return 'inventoryFull' as const
  return 'noPastureReady' as const
}

const sweepDisabledKey = (busy: boolean, poop: number) => {
  if (busy) return 'actionBusy' as const
  if (poop >= 999) return 'inventoryFull' as const
  return 'noPoop' as const
}

const FarmPastureToolbar = ({
  overlay,
  stock,
  hazards,
  busy,
  pending,
  onSelect,
  onDispatch,
  onClear,
}: FarmPastureToolbarProps) => {
  const { t } = useFarmLocale()
  const ready = stock.animals.filter((animal) => animal.readyBatches > 0)
  const collectFull = ready.length > 0 && !ready.some((animal) => pastureYieldFits(stock, animal))
  return (
    <FarmProductionToolbar overlay={overlay}>
      {overlay.own && (
        <FarmSceneTool
          asset="tool-harvest-all"
          label={t('collectAllPasture')}
          compactLabel={t('toolbarHarvest')}
          hint={t('hintCollect')}
          disabled={busy || ready.length === 0 || collectFull}
          disabledReason={t(collectDisabledKey(busy, collectFull))}
          onClick={() => onDispatch({ type: 'collect-all-pasture' })}
        />
      )}
      {overlay.own && (
        <FarmSceneTool
          asset="tool-shop"
          label={t('animalShop')}
          compactLabel={t('market')}
          onClick={() => onSelect({ kind: 'shop' })}
        />
      )}
      <FarmSceneTool
        asset="icon-fodder"
        label={t('addFodder')}
        compactLabel={t('feed')}
        onClick={() => onSelect({ kind: 'fodder' })}
      />
      {overlay.own && (
        <FarmSceneTool
          asset="icon-upgrade"
          label={t('training')}
          hint={t('trainingIntro')}
          onClick={() => onSelect({ kind: 'training' })}
        />
      )}
      <FarmSceneTool
        asset="basket"
        label={t('animalStock')}
        compactLabel={t('recipeItems')}
        onClick={() => onSelect({ kind: 'stock' })}
      />
      <FarmSceneTool
        asset="tool-swatter"
        label={t('swatMosquito')}
        disabled={busy || pending || hazards.mosquitoes === 0}
        disabledReason={t(busy ? 'actionBusy' : 'noMosquitoes')}
        onClick={() => onClear('swat-mosquito')}
      />
      <FarmSceneTool
        asset="tool-broom"
        label={t('sweepPoop')}
        disabled={busy || pending || hazards.poop === 0 || stock.poop >= 999}
        disabledReason={t(sweepDisabledKey(busy, stock.poop))}
        onClick={() => onClear('sweep-poop')}
      />
    </FarmProductionToolbar>
  )
}

export { FarmPastureToolbar }
