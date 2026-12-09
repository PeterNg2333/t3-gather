import { useState } from 'react'
import { FARM_ASSET_URLS, matureCropUrl } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { clampSellQuantity } from '@/plugins/games/qq-farm/model/format.helper.ts'
import { cropName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { CropId, FarmAction, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
interface FarmBarnModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch(action: FarmAction): void
  onClose(): void
}
interface FarmBarnRowProps {
  id: CropId
  held: number
  busy: boolean
  onDispatch(action: FarmAction): void
}
const FarmBarnRow = ({ id, held, busy, onDispatch }: FarmBarnRowProps) => {
  const { locale, t } = useFarmLocale()
  const [draft, setDraft] = useState(String(held))
  const quantity = clampSellQuantity(draft, held)
  const step = (delta: number): void => {
    setDraft(String(Math.max(1, Math.min(held, (quantity || 1) + delta))))
  }
  return (
    <div className="farm-row">
      <img src={matureCropUrl(id)} alt="" />
      <div className="farm-row-main">
        <strong>{cropName(locale, id)}</strong>
        <span className="farm-muted">×{held}</span>
      </div>
      <div className="farm-barn-sell">
        <div className="farm-qty">
          <button
            type="button"
            aria-label={t('sellLess')}
            disabled={busy || quantity <= 1}
            onClick={() => step(-1)}
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={held}
            step={1}
            value={draft}
            aria-label={t('sellQuantity')}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={() => setDraft(String(quantity || 1))}
          />
          <button
            type="button"
            aria-label={t('sellMore')}
            disabled={busy || quantity >= held}
            onClick={() => step(1)}
          >
            +
          </button>
        </div>
        <button
          type="button"
          className="farm-button"
          disabled={busy || quantity === 0}
          onClick={() => onDispatch({ type: 'sell-crop', cropId: id, quantity })}
        >
          {t('sell')} +{quantity * CROP_CATALOG[id].sellPrice} 🪙
        </button>
      </div>
    </div>
  )
}
const FarmBarnModal = ({ myFarm, busy, onDispatch, onClose }: FarmBarnModalProps) => {
  const { t } = useFarmLocale()
  const crops = CROP_IDS.filter((id) => (myFarm?.barn[id] ?? 0) > 0)
  const total = crops.reduce((sum, id) => sum + myFarm!.barn[id] * CROP_CATALOG[id].sellPrice, 0)
  return (
    <FarmModal
      title={t('barn')}
      onClose={onClose}
      footer={
        total > 0 && (
          <button
            type="button"
            className="farm-button full"
            disabled={busy}
            onClick={() => onDispatch({ type: 'sell-all' })}
          >
            {t('sellAll')} · +{total} 🪙
          </button>
        )
      }
    >
      {crops.length === 0 ? (
        <div className="farm-empty">
          <img src={FARM_ASSET_URLS.basket} alt="" />
          <h3>{t('barnEmpty')}</h3>
          <p className="farm-muted">{t('barnHint')}</p>
        </div>
      ) : (
        crops.map((id) => (
          <FarmBarnRow
            key={`${id}:${myFarm!.barn[id]}`}
            id={id}
            held={myFarm!.barn[id]}
            busy={busy}
            onDispatch={onDispatch}
          />
        ))
      )}
    </FarmModal>
  )
}
export { FarmBarnModal }
