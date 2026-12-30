import { useState } from 'react'
import { CROP_IDS } from '../model/crops.catalog.ts'
import {
  EXPEDITION_BONUS_TEXT_KEYS,
  EXPEDITION_COMPANION_TEXT_KEYS,
  EXPEDITION_SATCHEL_TEXT_KEYS,
  EXPEDITION_ZONE_TEXT_KEYS,
  RELIC_TEXT_KEYS,
} from '../model/locale-keys.catalog.ts'
import { cropName, farmCountdown, farmDuration, farmItemName } from '../model/locale.helper.ts'
import {
  COMPANION_POWER,
  EXPEDITION_SATCHEL_CATALOG,
  EXPEDITION_SATCHEL_IDS,
  EXPEDITION_ZONE_CATALOG,
  EXPEDITION_ZONE_IDS,
  SANCTUARY_LIMITS,
} from '../model/sanctuary.catalog.ts'
import {
  expeditionStatus,
  readSanctuaryState,
  unlockedCompanions,
} from '../model/sanctuary.helper.ts'
import type {
  CropId,
  ExpeditionCompanionId,
  ExpeditionPostcard,
  ExpeditionSatchelId,
  ExpeditionZoneId,
  PlayerFarm,
  ProductId,
} from '../model/types.ts'
import { PRODUCT_IDS } from '../model/workshop.catalog.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const isSatchelReady = (
  farm: PlayerFarm | undefined,
  satchelId: ExpeditionSatchelId,
  activeCrop: CropId | '',
  activeProduct: ProductId | '',
): boolean => {
  if (!farm) return false
  if (satchelId === 'coin-pouch') {
    return farm.coins >= EXPEDITION_SATCHEL_CATALOG[satchelId].coinCost
  }
  if (satchelId === 'crop-bento') return activeCrop !== ''
  if (satchelId === 'workshop-crate') return activeProduct !== ''
  return (
    readSanctuaryState(farm).apiary.honey >= EXPEDITION_SATCHEL_CATALOG[satchelId].honeyQuantity
  )
}

const SatchelSourcePicker = ({
  farm,
  satchelId,
  cropChoices,
  productChoices,
  activeCrop,
  activeProduct,
  onCropChange,
  onProductChange,
}: {
  farm: PlayerFarm | undefined
  satchelId: ExpeditionSatchelId
  cropChoices: readonly CropId[]
  productChoices: readonly ProductId[]
  activeCrop: CropId | ''
  activeProduct: ProductId | ''
  onCropChange(id: CropId): void
  onProductChange(id: ProductId): void
}) => {
  const { locale, t } = useFarmLocale()
  if (satchelId === 'crop-bento') {
    return (
      <label className="farm-sanctuary-select">
        <span>{t('expeditionCropSource')}</span>
        {cropChoices.length > 0 ? (
          <select
            value={activeCrop}
            onChange={(event) => onCropChange(event.target.value as CropId)}
          >
            {cropChoices.map((id) => (
              <option key={id} value={id}>
                {cropName(locale, id)} (×{farm?.barn[id] ?? 0})
              </option>
            ))}
          </select>
        ) : (
          <small className="farm-muted">{t('expeditionNoCropStock')}</small>
        )}
      </label>
    )
  }
  if (satchelId !== 'workshop-crate') return null
  return (
    <label className="farm-sanctuary-select">
      <span>{t('expeditionProductSource')}</span>
      {productChoices.length > 0 ? (
        <select
          value={activeProduct}
          onChange={(event) => onProductChange(event.target.value as ProductId)}
        >
          {productChoices.map((id) => (
            <option key={id} value={id}>
              {farmItemName(locale, id)} (×{farm?.production?.products[id] ?? 0})
            </option>
          ))}
        </select>
      ) : (
        <small className="farm-muted">{t('expeditionNoProductStock')}</small>
      )}
    </label>
  )
}

const PostcardList = ({ postcards }: { postcards: readonly ExpeditionPostcard[] }) => {
  const { locale, t } = useFarmLocale()
  if (postcards.length === 0) {
    return <p className="farm-card farm-muted">{t('expeditionNoPostcards')}</p>
  }
  return (
    <ul className="farm-sanctuary-list">
      {postcards.map((card) => (
        <li className="farm-card farm-sanctuary-row" key={card.id}>
          <div>
            <strong>
              {EXPEDITION_ZONE_CATALOG[card.zoneId].icon}{' '}
              {t(EXPEDITION_ZONE_TEXT_KEYS[card.zoneId])}
            </strong>
            <p className="farm-muted">
              {t(EXPEDITION_COMPANION_TEXT_KEYS[card.companion])} · +{card.coins} 🪙 · +
              {card.pinecones} 🌲
            </p>
          </div>
          <div className="farm-sanctuary-chips">
            {card.relicId && (
              <span className="farm-chip">✨ {t(RELIC_TEXT_KEYS[card.relicId])}</span>
            )}
            {card.seedId && <span className="farm-chip">🌱 {cropName(locale, card.seedId)}</span>}
            {card.bonusItem && (
              <span className="farm-chip">🎁 {t(EXPEDITION_BONUS_TEXT_KEYS[card.bonusItem])}</span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

const ExpeditionSetupForm = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const farm = overlay.myFarm
  const companions = unlockedCompanions(farm)
  const cropChoices = CROP_IDS.filter((id) => (farm?.barn[id] ?? 0) >= 5)
  const productChoices = PRODUCT_IDS.filter((id) => (farm?.production?.products[id] ?? 0) >= 1)
  const [companion, setCompanion] = useState<ExpeditionCompanionId>('starter-pup')
  const [zoneId, setZoneId] = useState<ExpeditionZoneId>('meadow-trail')
  const [satchelId, setSatchelId] = useState<ExpeditionSatchelId>('coin-pouch')
  const [cropId, setCropId] = useState<CropId | ''>('')
  const [productId, setProductId] = useState<ProductId | ''>('')
  const activeCompanion = companions.includes(companion) ? companion : companions[0]
  const activeCrop = cropChoices.includes(cropId as CropId)
    ? (cropId as CropId)
    : (cropChoices[0] ?? '')
  const activeProduct = productChoices.includes(productId as ProductId)
    ? (productId as ProductId)
    : (productChoices[0] ?? '')
  const satchelReady = isSatchelReady(farm, satchelId, activeCrop, activeProduct)

  const handleDispatch = () => {
    overlay.dispatch({
      type: 'start-expedition',
      zoneId,
      companion: activeCompanion,
      satchelId,
      ...(satchelId === 'crop-bento' && activeCrop ? { cropId: activeCrop } : {}),
      ...(satchelId === 'workshop-crate' && activeProduct ? { productId: activeProduct } : {}),
    })
  }

  return (
    <div className="farm-sanctuary-form">
      <p className="farm-section-title">{t('expeditionCompanion')}</p>
      <div className="farm-sanctuary-pills">
        {companions.map((id) => (
          <button
            type="button"
            key={id}
            className="farm-chip-btn"
            aria-pressed={activeCompanion === id}
            onClick={() => setCompanion(id)}
          >
            {t(EXPEDITION_COMPANION_TEXT_KEYS[id])} ·{' '}
            {t('expeditionPower', { n: COMPANION_POWER[id] })}
          </button>
        ))}
      </div>
      <p className="farm-section-title">{t('expeditionZone')}</p>
      <div className="farm-sanctuary-grid">
        {EXPEDITION_ZONE_IDS.map((id) => {
          const spec = EXPEDITION_ZONE_CATALOG[id]
          return (
            <button
              type="button"
              key={id}
              className="farm-card farm-select-card"
              data-zone={id}
              aria-pressed={zoneId === id}
              onClick={() => setZoneId(id)}
            >
              <strong>
                {spec.icon} {t(EXPEDITION_ZONE_TEXT_KEYS[id])}
              </strong>
              <small>
                {farmDuration(locale, spec.durationMs)} · +{spec.basePinecones} 🌲
              </small>
            </button>
          )
        })}
      </div>
      <p className="farm-section-title">{t('expeditionSatchel')}</p>
      <div className="farm-sanctuary-grid">
        {EXPEDITION_SATCHEL_IDS.map((id) => {
          const spec = EXPEDITION_SATCHEL_CATALOG[id]
          const keys = EXPEDITION_SATCHEL_TEXT_KEYS[id]
          return (
            <button
              type="button"
              key={id}
              className="farm-card farm-select-card"
              data-satchel={id}
              aria-pressed={satchelId === id}
              onClick={() => setSatchelId(id)}
            >
              <strong>
                {spec.icon} {t(keys.title)}
              </strong>
              <small>{t(keys.desc)}</small>
            </button>
          )
        })}
      </div>
      <SatchelSourcePicker
        farm={farm}
        satchelId={satchelId}
        cropChoices={cropChoices}
        productChoices={productChoices}
        activeCrop={activeCrop}
        activeProduct={activeProduct}
        onCropChange={setCropId}
        onProductChange={setProductId}
      />
      <button
        type="button"
        className="farm-button full"
        disabled={overlay.snapshot.busy || !satchelReady}
        onClick={handleDispatch}
      >
        {t('startExpedition')}
      </button>
    </div>
  )
}

const ExpeditionTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const { expedition } = readSanctuaryState(overlay.myFarm)
  const status = expeditionStatus(expedition, overlay.now)
  return (
    <div className="farm-sanctuary-section">
      <p className="farm-muted">{t('expeditionIntro')}</p>
      {status.active ? (
        <article className="farm-card farm-sanctuary-hero" data-expedition-ready={status.ready}>
          <strong>
            {EXPEDITION_ZONE_CATALOG[status.active.zoneId].icon}{' '}
            {t('expeditionActive', {
              pet: t(EXPEDITION_COMPANION_TEXT_KEYS[status.active.companion]),
              zone: t(EXPEDITION_ZONE_TEXT_KEYS[status.active.zoneId]),
            })}
          </strong>
          <p className="farm-muted">
            {status.ready
              ? t('expeditionReady')
              : t('expeditionReturnsIn', { time: farmCountdown(locale, status.remainingMs) })}
          </p>
          <button
            type="button"
            className="farm-button"
            disabled={overlay.snapshot.busy || !status.ready}
            onClick={() => overlay.dispatch({ type: 'claim-expedition' })}
          >
            {t('claimExpedition')}
          </button>
        </article>
      ) : (
        <ExpeditionSetupForm overlay={overlay} />
      )}
      <p className="farm-section-title">
        {t('expeditionPostcards', {
          count: expedition.postcards.length,
          max: SANCTUARY_LIMITS.maxPostcards,
        })}
      </p>
      <PostcardList postcards={expedition.postcards} />
    </div>
  )
}

export { ExpeditionTabPanel }
