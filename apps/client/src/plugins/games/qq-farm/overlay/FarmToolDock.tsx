import { useId, useState } from 'react'
import { farmBatchCounts } from '../model/production-view.helper.ts'
import type { FarmTextKey } from '../model/locale.helper.ts'
import type { FarmAssetKey } from '../assets.manifest.ts'
import { FarmSceneTool } from './FarmProductionToolbar.tsx'
import { FarmClassicToolIcon, type ClassicFarmTool } from './FarmClassicToolIcon.tsx'
import { useFarmLocale } from './locale.context.ts'
import { matureCropUrl } from '../assets.manifest.ts'
import { cropName } from '../model/locale.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const CLASSIC_TOOLS: readonly {
  id: ClassicFarmTool
  label: FarmTextKey
  compactLabel?: FarmTextKey
  asset: FarmAssetKey
  hint: FarmTextKey
}[] = [
  { id: 'shovel', label: 'toolbarShovel', asset: 'tool-shovel', hint: 'hintClear' },
  {
    id: 'backpack',
    label: 'toolbarBackpack',
    compactLabel: 'seeds',
    asset: 'tool-seeds',
    hint: 'hintSeeds',
  },
  { id: 'water', label: 'water', asset: 'tool-water', hint: 'hintWater' },
  { id: 'spray', label: 'spray', asset: 'icon-spray', hint: 'hintSpray' },
  { id: 'weed', label: 'weed', asset: 'icon-weed', hint: 'hintWeed' },
  { id: 'harvest', label: 'toolbarHarvest', asset: 'tool-harvest', hint: 'hintHarvest' },
  {
    id: 'harvest-all',
    label: 'toolbarHarvestAll',
    compactLabel: 'toolbarPickAll',
    asset: 'tool-harvest-all',
    hint: 'hintHarvestAll',
  },
  {
    id: 'warehouse',
    label: 'toolbarWarehouse',
    compactLabel: 'barn',
    asset: 'basket',
    hint: 'hintStock',
  },
  { id: 'toolbox', label: 'toolbarToolbox', asset: 'icon-fertilizer', hint: 'hintTools' },
]

const resolveSelectedTool = (
  id: (typeof CLASSIC_TOOLS)[number]['id'],
  harvestTool: 'harvest' | 'steal',
) => {
  if (id === 'harvest') return harvestTool
  if (id === 'backpack') return 'plant'
  return id
}

const resolveToolDisabledKey = (busy: boolean, ownOnly: boolean) => {
  if (busy) return 'actionBusy' as const
  if (ownOnly) return 'ownFarmOnly' as const
  return 'noHarvest' as const
}

const FarmToolDock = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const [hint, setHint] = useState<string | null>(null)
  const hintId = useId()
  const counts = farmBatchCounts(overlay.viewedFarm, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  const harvestTool = overlay.own ? 'harvest' : 'steal'
  const seed = overlay.snapshot.selectedSeed
  const seedCount = overlay.myFarm?.seeds[seed] ?? 0
  const activate = (id: ClassicFarmTool) => {
    if (id === 'backpack') {
      if (overlay.own) overlay.selectTool('plant')
      overlay.open('seeds')
    } else if (id === 'warehouse') overlay.open('barn')
    else if (id === 'toolbox') overlay.open('tools')
    else if (id === 'harvest-all') overlay.dispatch({ type: 'harvest-all' })
    else {
      const tool = id === 'harvest' ? harvestTool : id
      overlay.selectTool(overlay.snapshot.selectedTool === tool ? 'smart' : tool)
    }
  }
  return (
    <nav className="farm-bottom-tools" data-style="classic" aria-label={t('tools')}>
      {overlay.own && overlay.snapshot.selectedTool === 'plant' && (
        <span className="farm-seed-in-hand" role="status" aria-label={t('marketSeedHeld')}>
          <FarmClassicToolIcon tool="backpack" />
          <img src={matureCropUrl(seed)} alt="" />
          <span>
            {cropName(locale, seed)} ×{seedCount}
            {seedCount === 0 ? ` · ${t('marketNoStock')}` : ''}
          </span>
        </span>
      )}
      <span className="farm-classic-hint" id={hintId} role="tooltip" hidden={!hint}>
        {hint}
      </span>
      <div
        className="farm-classic-tools-track"
        role="group"
        tabIndex={0}
        aria-label={t('scrollTools')}
      >
        {CLASSIC_TOOLS.map((item) => {
          const ownOnly = !overlay.own && (item.id === 'shovel' || item.id === 'harvest-all')
          const noHarvest = item.id === 'harvest-all' && counts.harvest === 0
          const selected = resolveSelectedTool(item.id, harvestTool)
          return (
            <FarmSceneTool
              key={item.id}
              label={t(item.label)}
              compactLabel={item.compactLabel && t(item.compactLabel)}
              asset={item.asset}
              icon={<FarmClassicToolIcon tool={item.id} />}
              hint={t(item.id === 'harvest' && !overlay.own ? 'hintSteal' : item.hint)}
              hintId={hintId}
              onHintChange={setHint}
              pressed={overlay.snapshot.selectedTool === selected}
              disabled={busy || ownOnly || noHarvest}
              disabledReason={t(resolveToolDisabledKey(busy, ownOnly))}
              onClick={() => activate(item.id)}
            />
          )
        })}
      </div>
      <span className="farm-classic-scroll-cue" aria-hidden="true">
        ↔
      </span>
    </nav>
  )
}
export { FarmToolDock }
