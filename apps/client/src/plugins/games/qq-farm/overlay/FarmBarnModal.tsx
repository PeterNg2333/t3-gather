import { FarmSellQuantity } from './FarmSellQuantity.tsx'
import { FARM_ASSET_URLS, matureCropUrl } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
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
  const { locale } = useFarmLocale()
  return (
    <div className="farm-row">
      <img src={matureCropUrl(id)} alt="" />
      <div className="farm-row-main">
        <strong>{cropName(locale, id)}</strong>
        <span className="farm-muted">×{held}</span>
      </div>
      <FarmSellQuantity
        held={held}
        busy={busy}
        unitPrice={CROP_CATALOG[id].sellPrice}
        onSell={(quantity) => onDispatch({ type: 'sell-crop', cropId: id, quantity })}
      />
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
