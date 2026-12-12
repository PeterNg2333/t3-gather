import { Fragment, useState } from 'react'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { projectProduction } from '../model/production-view.helper.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import { MACHINE_ANCHORS } from '../scene/production-layout.catalog.ts'
import { FarmProductionContext } from './FarmProductionContext.tsx'
import { FarmMachineContext, FarmWorkshopUpgrade } from './FarmWorkshopRecipe.tsx'
import { FarmOrdersPanel } from './FarmOrdersPanel.tsx'
import { FarmWorkshopStock } from './FarmWorkshopStock.tsx'
import { FarmProductionToolbar, FarmSceneTool } from './FarmProductionToolbar.tsx'
import { recipeName } from './recipe-display.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FarmTrainingPanel } from './FarmTrainingPanel.tsx'

const FarmWorkshopView = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const [selected, select] = useState<number | 'orders' | 'stock' | 'upgrade' | 'training' | null>(
    null,
  )
  const stock = projectProduction(overlay.viewedFarm, overlay.now)
  const point = typeof selected === 'number' ? MACHINE_ANCHORS[selected] : { x: 930, y: 260 }
  const title =
    typeof selected === 'number'
      ? t('machineNumber', { n: selected + 1 })
      : selected === 'orders'
        ? t('hotOrders')
        : selected === 'stock'
          ? t('workshopStock')
          : selected === 'training'
            ? t('training')
            : t('upgradeMachine')
  return (
    <div
      className="farm-production-world"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) select(null)
      }}
    >
      <img
        className="farm-production-background"
        src={FARM_ASSET_URLS['workshop-scene-v2']}
        alt=""
      />
      {MACHINE_ANCHORS.map((anchor, slot) => {
        const job = stock.machines.find((machine) => machine.slot === slot)
        const state = job
          ? job.readyAt <= overlay.now
            ? 'ready'
            : 'running'
          : slot < stock.workshop
            ? 'idle'
            : 'locked'
        const status = t(
          state === 'ready'
            ? 'machineReady'
            : state === 'running'
              ? 'machineRunning'
              : state === 'idle'
                ? 'machineIdle'
                : 'locked',
        )
        return (
          <Fragment key={slot}>
            <button
              type="button"
              className="farm-world-machine"
              data-machine={slot}
              data-state={state}
              style={{ left: anchor.x, top: anchor.y, zIndex: Math.round(anchor.y) }}
              aria-label={t('machineLabel', { n: slot + 1, status })}
              aria-describedby={`farm-machine-status-${slot}`}
              onClick={() => select(slot)}
            >
              <img src={FARM_ASSET_URLS['workshop-machine']} alt="" />
              <span className="farm-machine-number">{slot + 1}</span>
              {job && <span className="sr-only">{recipeName(locale, job.recipeId)}</span>}
            </button>
            <span
              id={`farm-machine-status-${slot}`}
              className="farm-small-bubble farm-machine-status"
              style={{ left: anchor.x, top: anchor.y }}
              role="status"
            >
              {job
                ? job.readyAt <= overlay.now
                  ? t('machineReady')
                  : farmCountdown(locale, job.readyAt - overlay.now)
                : status}
            </span>
          </Fragment>
        )
      })}
      <button
        type="button"
        className="farm-orders-toggle"
        aria-expanded={selected === 'orders'}
        aria-label={t('hotOrders')}
        onClick={() => select(selected === 'orders' ? null : 'orders')}
      >
        <img src={FARM_ASSET_URLS['icon-orders']} alt="" />
        <strong>{t('hotOrders')}</strong>
      </button>
      <FarmProductionToolbar overlay={overlay}>
        {overlay.own && (
          <FarmSceneTool
            label={t('upgradeMachine')}
            compactLabel={t('unlockMachineShort')}
            asset="icon-upgrade"
            onClick={() => select('upgrade')}
          />
        )}
        <FarmSceneTool
          label={t('workshopStock')}
          compactLabel={t('recipeGoods')}
          asset="basket"
          onClick={() => select('stock')}
        />
        {overlay.own && (
          <FarmSceneTool
            label={t('training')}
            hint={t('trainingIntro')}
            asset="icon-upgrade"
            onClick={() => select('training')}
          />
        )}
      </FarmProductionToolbar>
      {selected !== null && (
        <FarmProductionContext
          expanded={selected !== 'upgrade'}
          key={selected}
          overlay={overlay}
          point={point}
          title={title}
          onClose={() => select(null)}
        >
          {typeof selected === 'number' && (
            <FarmMachineContext overlay={overlay} stock={stock} slot={selected} />
          )}
          {selected === 'orders' && <FarmOrdersPanel overlay={overlay} stock={stock} />}
          {selected === 'stock' && <FarmWorkshopStock overlay={overlay} stock={stock} />}
          {selected === 'upgrade' && <FarmWorkshopUpgrade overlay={overlay} stock={stock} />}
          {selected === 'training' && <FarmTrainingPanel overlay={overlay} domain="workshop" />}
        </FarmProductionContext>
      )}
    </div>
  )
}
export { FarmWorkshopView }
