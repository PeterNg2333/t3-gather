import { farmBatchCounts } from '../model/production-view.helper.ts'
import type { FarmTool } from '../model/types.ts'
import { FarmSceneTool } from './FarmProductionToolbar.tsx'
import { useFarmLocale } from './locale.context.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const FarmToolDock = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const counts = farmBatchCounts(overlay.viewedFarm, overlay.now)
  const busy = overlay.snapshot.busy || !overlay.myFarm || !overlay.viewedFarm
  const tool = (name: FarmTool) => overlay.selectTool(name)
  return (
    <nav className="farm-bottom-tools" aria-label={t('tools')}>
      {overlay.own && (
        <FarmSceneTool
          label={t('plow')}
          asset="tool-shovel"
          pressed={overlay.snapshot.selectedTool === 'shovel'}
          onClick={() => tool('shovel')}
        />
      )}
      <FarmSceneTool
        label={t('water')}
        asset="tool-water"
        pressed={overlay.snapshot.selectedTool === 'water'}
        onClick={() => tool('water')}
      />
      <FarmSceneTool
        label={t('weed')}
        asset="icon-weed"
        pressed={overlay.snapshot.selectedTool === 'weed'}
        onClick={() => tool('weed')}
      />
      <FarmSceneTool
        label={t('spray')}
        asset="icon-spray"
        pressed={overlay.snapshot.selectedTool === 'spray'}
        onClick={() => tool('spray')}
      />
      <FarmSceneTool
        label={t(overlay.own ? 'smart' : 'steal')}
        asset="tool-harvest"
        pressed={overlay.snapshot.selectedTool === (overlay.own ? 'smart' : 'steal')}
        onClick={() => tool(overlay.own ? 'smart' : 'steal')}
      />
      {overlay.own && (
        <>
          <FarmSceneTool
            label={t('harvestAll')}
            asset="tool-harvest-all"
            disabled={busy || counts.harvest === 0}
            onClick={() => overlay.dispatch({ type: 'harvest-all' })}
          />
          <FarmSceneTool
            label={t('plowAll')}
            asset="tool-plow-all"
            disabled={busy || counts.plow === 0}
            onClick={() => overlay.dispatch({ type: 'plow-all' })}
          />
        </>
      )}
      <FarmSceneTool
        label={t('careAll')}
        asset="tool-care-all"
        disabled={busy || counts.care === 0}
        onClick={() => overlay.dispatch({ type: 'care-all', ownerId: overlay.snapshot.ownerId })}
      />
      {overlay.own ? (
        <FarmSceneTool label={t('seeds')} asset="tool-seeds" onClick={() => overlay.open('seeds')}>
          <small>{overlay.myFarm?.seeds[overlay.snapshot.selectedSeed] ?? 0}</small>
        </FarmSceneTool>
      ) : (
        <FarmSceneTool
          label={t('home')}
          asset="tool-home"
          onClick={() => {
            if (overlay.myFarm) overlay.visit(overlay.myFarm.uid)
          }}
        />
      )}
      <FarmSceneTool
        label={t('tools')}
        asset="icon-fertilizer"
        onClick={() => overlay.open('tools')}
      />
      <FarmSceneTool label={t('market')} asset="tool-shop" onClick={() => overlay.open('shop')} />
      <FarmSceneTool
        label={t('friends')}
        asset="tool-friends"
        onClick={() => overlay.open('friends')}
      />
    </nav>
  )
}
export { FarmToolDock }
