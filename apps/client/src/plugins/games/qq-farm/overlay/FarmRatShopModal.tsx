import { useState } from 'react'
import {
  MUTATION_TEXT_KEYS,
  RAT_OFFER_TEXT_KEYS,
  WEATHER_TEXT_KEYS,
} from '../model/locale-keys.catalog.ts'
import { farmCountdown } from '../model/locale.helper.ts'
import {
  CROP_MUTATION_CATALOG,
  CROP_MUTATION_IDS,
  MUTATION_LIMITS,
  RAT_SHOP_CATALOG,
  RAT_SHOP_OFFER_IDS,
} from '../model/mutation.catalog.ts'
import {
  dailyBlessUsed,
  formatWeightKg,
  pastureGiantLeaderboard,
  readMutationState,
} from '../model/mutation.helper.ts'
import { currentWeather, weatherForecast } from '../model/weather.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type RatModalTab = 'weather' | 'shop' | 'board'

const WeatherTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { locale, t } = useFarmLocale()
  const weather = currentWeather(overlay.now)
  const forecast = weatherForecast(overlay.now, 3)
  const mutation = readMutationState(overlay.myFarm)
  return (
    <div className="farm-rat-section">
      <article className="farm-card farm-weather-hero" data-weather={weather.id}>
        <strong>
          {weather.spec.icon} {t(WEATHER_TEXT_KEYS[weather.id])}
        </strong>
        <p className="farm-muted">
          {t('weatherMutationBoost', { n: weather.spec.mutationMultiplier })} ·{' '}
          {t('weatherChangesIn', { time: farmCountdown(locale, weather.remainingMs) })}
        </p>
        {weather.spec.favoredVariant && (
          <p className="farm-muted">
            {t('weatherFavored', {
              variant: t(MUTATION_TEXT_KEYS[weather.spec.favoredVariant]),
            })}
            {weather.spec.bonusPinecones > 0
              ? ` · ${t('weatherBonusPinecones', { n: weather.spec.bonusPinecones })}`
              : ''}
          </p>
        )}
      </article>
      <p className="farm-section-title">{t('weatherForecast')}</p>
      <div className="farm-weather-forecast">
        {forecast.map((slot) => (
          <div className="farm-card farm-forecast-item" key={slot.slot}>
            <span>
              {slot.spec.icon} {t(WEATHER_TEXT_KEYS[slot.id])}
            </span>
            <small>{t('weatherMutationBoost', { n: slot.spec.mutationMultiplier })}</small>
          </div>
        ))}
      </div>
      <p className="farm-section-title">{t('mutationSummary', { n: mutation.cropMutatedTotal })}</p>
      <div className="farm-mutation-tally">
        {CROP_MUTATION_IDS.map((id) => (
          <span className="farm-chip" key={id}>
            {CROP_MUTATION_CATALOG[id].icon} {t(MUTATION_TEXT_KEYS[id])} ×
            {mutation.variantCounts[id] ?? 0}
          </span>
        ))}
      </div>
    </div>
  )
}

const RatShopTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const mutation = readMutationState(overlay.myFarm)
  const blessUsed = dailyBlessUsed(overlay.myFarm, overlay.now)
  return (
    <div className="farm-rat-section">
      <p className="farm-muted">{t('ratShopIntro')}</p>
      <div className="farm-rat-balances">
        <span className="farm-chip">🌲 {t('pineconeCount', { n: mutation.pinecones })}</span>
        <span className="farm-chip">
          🧪 {t('ratOfferCatalyst')} ×{mutation.catalysts}
        </span>
        <span className="farm-chip">
          🔮 {t('ratOfferGiantCharm')} ×{mutation.giantCharms}
        </span>
        <span className="farm-chip">
          {t('dailyBlessProgress', { used: blessUsed, max: MUTATION_LIMITS.dailyBlessLimit })}
        </span>
      </div>
      <div className="farm-rat-offers">
        {RAT_SHOP_OFFER_IDS.map((offerId) => {
          const offer = RAT_SHOP_CATALOG[offerId]
          const keys = RAT_OFFER_TEXT_KEYS[offerId]
          const canAfford = mutation.pinecones >= offer.pineconeCost
          return (
            <article className="farm-card farm-rat-offer" key={offerId} data-offer={offerId}>
              <div>
                <strong>
                  {offer.icon} {t(keys.title)}
                </strong>
                <p className="farm-muted">{t(keys.desc)}</p>
              </div>
              <button
                type="button"
                className="farm-button"
                disabled={overlay.snapshot.busy || !overlay.myFarm || !canAfford}
                title={canAfford ? t(keys.title) : t('notEnoughPinecones')}
                onClick={() => overlay.dispatch({ type: 'buy-rat-offer', offerId })}
              >
                {t('buyWithPinecones', { n: offer.pineconeCost })}
              </button>
            </article>
          )
        })}
      </div>
    </div>
  )
}

const WeightBoardTabPanel = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const entries = pastureGiantLeaderboard(overlay.snapshot.roomState?.players)
  return (
    <div className="farm-rat-section">
      <p className="farm-muted">{t('weightBoardIntro')}</p>
      <p className="farm-muted">{t('giantGiftHint')}</p>
      {entries.length === 0 ? (
        <p className="farm-card farm-muted">{t('noGiantRecords')}</p>
      ) : (
        <ol className="farm-weight-board">
          {entries.map((entry, index) => (
            <li className="farm-card farm-weight-row" key={entry.uid}>
              <strong>
                #{index + 1} {entry.displayName}
              </strong>
              <span>
                {t(entry.species)} · {formatWeightKg(entry.weightTenths)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

const FarmRatShopModal = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const [tab, setTab] = useState<RatModalTab>('weather')
  return (
    <FarmModal title={t('weatherAndRat')} onClose={overlay.close}>
      <div className="farm-tabs" role="tablist">
        {(
          [
            ['weather', 'weatherTab'],
            ['shop', 'ratShopTab'],
            ['board', 'weightBoardTab'],
          ] as const
        ).map(([id, key]) => (
          <button
            type="button"
            role="tab"
            key={id}
            aria-selected={tab === id}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {tab === 'weather' && <WeatherTabPanel overlay={overlay} />}
      {tab === 'shop' && <RatShopTabPanel overlay={overlay} />}
      {tab === 'board' && <WeightBoardTabPanel overlay={overlay} />}
    </FarmModal>
  )
}

export { FarmRatShopModal }
