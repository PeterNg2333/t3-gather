import { useState } from 'react'
import { BANK_CONFIG } from '../model/bank.catalog.ts'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { cropName, farmBalance } from '../model/locale.helper.ts'
import type { BankAsset, BankTradeOffer, CropId } from '../model/types.ts'
import {
  formatBankAsset,
  initialSeedCropId,
  parsePositiveIntDraft,
  type TeammateBankOffer,
} from './bank-ui.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmBankOffersSectionProps {
  myOffers: readonly BankTradeOffer[]
  teammateOffers: readonly TeammateBankOffer[]
  myCoins: number
  mySeeds: Readonly<Record<CropId, number>>
  busy: boolean
  onCreateOffer(give: BankAsset, want: BankAsset): void
  onCancelOffer(offerId: string): void
  onAcceptOffer(ownerId: string, offerId: string): void
}

interface AssetDraftState {
  kind: 'coins' | 'seed'
  cropId: CropId
  draft: string
}

const buildOfferAsset = (state: AssetDraftState): BankAsset | null => {
  const amount = parsePositiveIntDraft(state.draft)
  if (!amount) return null
  if (state.kind === 'coins') {
    return amount <= BANK_CONFIG.maxOfferCoins ? { kind: 'coins', amount } : null
  }
  return amount <= BANK_CONFIG.maxOfferSeeds ? { kind: 'seed', cropId: state.cropId, amount } : null
}

const sameOfferKind = (give: BankAsset, want: BankAsset): boolean => {
  if (give.kind !== want.kind) return false
  if (give.kind === 'coins') return true
  return want.kind === 'seed' && give.cropId === want.cropId
}

const AssetSelectorField = ({
  title,
  state,
  onChange,
}: {
  title: string
  state: AssetDraftState
  onChange(next: AssetDraftState): void
}) => {
  const { locale, t } = useFarmLocale()
  return (
    <div className="farm-bank-fieldset">
      <strong>{title}</strong>
      <label className="farm-bank-field">
        <span>{t('bankAssetKind')}</span>
        <select
          value={state.kind}
          onChange={(event) =>
            onChange({ ...state, kind: event.target.value === 'seed' ? 'seed' : 'coins' })
          }
        >
          <option value="coins">{t('bankAssetCoins')}</option>
          <option value="seed">{t('bankAssetSeed')}</option>
        </select>
      </label>
      {state.kind === 'seed' && (
        <label className="farm-bank-field">
          <span>{t('bankSelectSeed')}</span>
          <select
            value={state.cropId}
            onChange={(event) => onChange({ ...state, cropId: event.target.value as CropId })}
          >
            {CROP_IDS.map((cropId) => (
              <option key={cropId} value={cropId}>
                {cropName(locale, cropId)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="farm-bank-field">
        <span>{t('bankTransferAmount')}</span>
        <input
          type="number"
          min={1}
          inputMode="numeric"
          value={state.draft}
          onChange={(event) => onChange({ ...state, draft: event.target.value })}
        />
      </label>
    </div>
  )
}

const FarmBankOffersSection = ({
  myOffers,
  teammateOffers,
  myCoins,
  mySeeds,
  busy,
  onCreateOffer,
  onCancelOffer,
  onAcceptOffer,
}: FarmBankOffersSectionProps) => {
  const { locale, t } = useFarmLocale()
  const [giveState, setGiveState] = useState<AssetDraftState>(() => ({
    kind: 'seed',
    cropId: initialSeedCropId(mySeeds),
    draft: '5',
  }))
  const [wantState, setWantState] = useState<AssetDraftState>({
    kind: 'coins',
    cropId: CROP_IDS[0],
    draft: '100',
  })
  const giveAsset = buildOfferAsset(giveState)
  const wantAsset = buildOfferAsset(wantState)
  const hasGiveBalance =
    giveAsset !== null &&
    (giveAsset.kind === 'coins'
      ? myCoins >= giveAsset.amount
      : (mySeeds[giveAsset.cropId] ?? 0) >= giveAsset.amount)
  const canPost =
    giveAsset !== null &&
    wantAsset !== null &&
    hasGiveBalance &&
    !sameOfferKind(giveAsset, wantAsset) &&
    myOffers.length < BANK_CONFIG.maxOpenOffers &&
    !busy

  return (
    <div>
      <div className="farm-bank-form">
        <h3>{t('bankCreateOffer')}</h3>
        <div className="farm-bank-offer-grid">
          <AssetSelectorField
            title={t('bankOfferGive')}
            state={giveState}
            onChange={setGiveState}
          />
          <AssetSelectorField
            title={t('bankOfferWant')}
            state={wantState}
            onChange={setWantState}
          />
        </div>
        <button
          type="button"
          className="farm-button"
          disabled={!canPost}
          onClick={() => giveAsset && wantAsset && onCreateOffer(giveAsset, wantAsset)}
        >
          {t('bankPostOffer', {
            count: myOffers.length,
            max: BANK_CONFIG.maxOpenOffers,
          })}
        </button>
      </div>

      <p className="farm-section-title">{t('bankMyOffers')}</p>
      {!myOffers.length && <p className="farm-muted">{t('bankNoMyOffers')}</p>}
      {myOffers.map((offer) => (
        <div key={offer.id} className="farm-row">
          <div className="farm-row-main">
            <strong>
              {formatBankAsset(locale, offer.give)} → {formatBankAsset(locale, offer.want)}
            </strong>
          </div>
          <button
            type="button"
            className="farm-button secondary"
            disabled={busy}
            onClick={() => onCancelOffer(offer.id)}
          >
            {t('bankCancelOffer')}
          </button>
        </div>
      ))}

      <p className="farm-section-title">{t('bankTeammateOffers')}</p>
      {!teammateOffers.length && <p className="farm-muted">{t('bankNoTeammateOffers')}</p>}
      {teammateOffers.map(({ ownerId, ownerName, offer }) => (
        <div key={`${ownerId}-${offer.id}`} className="farm-row">
          <div className="farm-row-main">
            <strong>
              {t('bankOfferSwapSummary', {
                name: ownerName,
                give: formatBankAsset(locale, offer.give),
                want: formatBankAsset(locale, offer.want),
              })}
            </strong>
            <small className="farm-muted">
              {offer.want.kind === 'coins'
                ? farmBalance(locale, offer.want.amount)
                : formatBankAsset(locale, offer.want)}
            </small>
          </div>
          <button
            type="button"
            className="farm-button"
            disabled={busy}
            onClick={() => onAcceptOffer(ownerId, offer.id)}
          >
            {t('bankAcceptOffer')}
          </button>
        </div>
      ))}
    </div>
  )
}

export { FarmBankOffersSection }
