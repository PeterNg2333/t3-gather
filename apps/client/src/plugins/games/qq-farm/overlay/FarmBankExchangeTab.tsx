import { BANK_CONFIG } from '../model/bank.catalog.ts'
import { nextExchangeResetMs, readBank } from '../model/bank.helper.ts'
import { CROP_CATALOG } from '../model/crops.catalog.ts'
import { cropName, farmBalance, farmCountdown } from '../model/locale.helper.ts'
import { matureCropUrl } from '../assets.manifest.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { sortedExchangeQuotes, TREND_LABEL_KEYS } from './bank-ui.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmBankExchangeTabProps {
  overlay: FarmOverlayModel
}

const FarmBankExchangeTab = ({ overlay }: FarmBankExchangeTabProps) => {
  const { locale, t } = useFarmLocale()
  const { myFarm, now, snapshot, dispatch } = overlay
  if (!myFarm) return null
  const bank = readBank(myFarm, now)
  const remainingBuy = Math.max(0, BANK_CONFIG.dailyExchangeBuyCap - bank.exchangeBought)
  const quotes = sortedExchangeQuotes(now, myFarm.seeds)
  const resetCountdown = farmCountdown(locale, nextExchangeResetMs(now))

  return (
    <div>
      <div className="farm-bank-quote-header">
        <span>{t('bankExchangeRefresh', { time: resetCountdown })}</span>
        <strong>
          {t('bankExchangeQuota', {
            count: bank.exchangeBought,
            cap: BANK_CONFIG.dailyExchangeBuyCap,
          })}
        </strong>
      </div>
      {quotes.map((quote) => {
        const crop = CROP_CATALOG[quote.cropId]
        const held = myFarm.seeds[quote.cropId] ?? 0
        const unlocked = myFarm.level >= crop.unlockLevel
        const canBuyOne =
          quote.buyPrice !== null &&
          unlocked &&
          remainingBuy >= 1 &&
          held + 1 <= BANK_CONFIG.maxSeedStock &&
          myFarm.coins >= quote.buyPrice &&
          !snapshot.busy
        const canBuyFive =
          quote.buyPrice !== null &&
          unlocked &&
          remainingBuy >= 5 &&
          held + 5 <= BANK_CONFIG.maxSeedStock &&
          myFarm.coins >= quote.buyPrice * 5 &&
          !snapshot.busy

        return (
          <div
            key={quote.cropId}
            className="farm-row farm-bank-quote"
            data-exchange-crop={quote.cropId}
          >
            <img src={matureCropUrl(quote.cropId)} alt="" />
            <div className="farm-row-main">
              <strong>
                {cropName(locale, quote.cropId)}
                <span className="farm-bank-trend" data-trend={quote.trend}>
                  {t(TREND_LABEL_KEYS[quote.trend])}
                </span>
              </strong>
              <small className="farm-muted">
                {quote.buyPrice === null
                  ? t('bankWorkshopCashout')
                  : `${t('bankBuyPrice', { n: quote.buyPrice })} · `}
                {t('bankSellPrice', { n: quote.sellPrice })} · {t('bankSeedsHeld', { n: held })}
              </small>
            </div>
            <div className="farm-bank-quote-actions">
              {quote.buyPrice !== null && (
                <>
                  <button
                    type="button"
                    className="farm-button"
                    disabled={!canBuyOne}
                    onClick={() =>
                      dispatch({ type: 'bank-buy-seed', cropId: quote.cropId, quantity: 1 })
                    }
                  >
                    {t('bankBuyN', { n: 1 })}
                  </button>
                  <button
                    type="button"
                    className="farm-button"
                    disabled={!canBuyFive}
                    onClick={() =>
                      dispatch({ type: 'bank-buy-seed', cropId: quote.cropId, quantity: 5 })
                    }
                  >
                    {t('bankBuyN', { n: 5 })}
                  </button>
                </>
              )}
              {held > 0 && (
                <>
                  <button
                    type="button"
                    className="farm-button secondary"
                    disabled={snapshot.busy}
                    onClick={() =>
                      dispatch({ type: 'bank-sell-seed', cropId: quote.cropId, quantity: 1 })
                    }
                  >
                    {t('bankSellN', { n: 1 })} ({farmBalance(locale, quote.sellPrice)})
                  </button>
                  {held > 1 && (
                    <button
                      type="button"
                      className="farm-button secondary"
                      disabled={snapshot.busy}
                      onClick={() =>
                        dispatch({ type: 'bank-sell-seed', cropId: quote.cropId, quantity: held })
                      }
                    >
                      {t('bankSellAll')}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export { FarmBankExchangeTab }
