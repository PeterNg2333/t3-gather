import { useState } from 'react'
import { BANK_CONFIG } from '../model/bank.catalog.ts'
import { readBank } from '../model/bank.helper.ts'
import { CROP_IDS } from '../model/crops.catalog.ts'
import { cropName, farmBalance } from '../model/locale.helper.ts'
import type { CropId } from '../model/types.ts'
import {
  activeFarmTeammates,
  buildTransferAsset,
  canSendBankTransfer,
  initialSeedCropId,
  parsePositiveIntDraft,
  teammateOffersFrom,
} from './bank-ui.helper.ts'
import { FarmBankOffersSection } from './FarmBankOffersSection.tsx'
import { friendsFor } from './friend-rail.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmBankTradeTabProps {
  overlay: FarmOverlayModel
  meUid: string
}

const FarmBankTradeTab = ({ overlay, meUid }: FarmBankTradeTabProps) => {
  const { locale, t } = useFarmLocale()
  const { myFarm, now, snapshot, teammates, dispatch } = overlay
  const [recipientId, setRecipientId] = useState('')
  const [assetKind, setAssetKind] = useState<'coins' | 'seed'>('coins')
  const [cropId, setCropId] = useState<CropId>(() => initialSeedCropId(myFarm?.seeds))
  const [amountDraft, setAmountDraft] = useState('50')

  if (!myFarm) return null
  const friends = friendsFor(meUid, teammates, snapshot.roomState, now, snapshot.farmSeats)
  const recipients = activeFarmTeammates(friends)
  const resolvedRecipient = recipients.some((item) => item.uid === recipientId)
    ? recipientId
    : (recipients[0]?.uid ?? '')
  const bank = readBank(myFarm, now)
  const transferAsset = buildTransferAsset(assetKind, cropId, parsePositiveIntDraft(amountDraft))
  const canTransfer = canSendBankTransfer(
    myFarm,
    bank.transferredCoins,
    resolvedRecipient,
    transferAsset,
    snapshot.busy,
  )
  const teammateOffers = teammateOffersFrom(snapshot.roomState, meUid, teammates)

  return (
    <div>
      <p className="farm-muted">
        {t('bankTransferQuota', {
          count: farmBalance(locale, bank.transferredCoins),
          cap: farmBalance(locale, BANK_CONFIG.dailyTransferCoinCap),
        })}
      </p>

      <div className="farm-bank-form">
        <h3>{t('bankDirectTransfer')}</h3>
        {!recipients.length ? (
          <p className="farm-muted">{t('bankNoTeammates')}</p>
        ) : (
          <>
            <label className="farm-bank-field">
              <span>{t('bankRecipient')}</span>
              <select
                value={resolvedRecipient}
                onChange={(event) => setRecipientId(event.target.value)}
              >
                {recipients.map((friend) => (
                  <option key={friend.uid} value={friend.uid}>
                    {friend.displayName}
                  </option>
                ))}
              </select>
            </label>
            <div className="farm-bank-offer-grid">
              <label className="farm-bank-field">
                <span>{t('bankAssetKind')}</span>
                <select
                  value={assetKind}
                  onChange={(event) =>
                    setAssetKind(event.target.value === 'seed' ? 'seed' : 'coins')
                  }
                >
                  <option value="coins">{t('bankAssetCoins')}</option>
                  <option value="seed">{t('bankAssetSeed')}</option>
                </select>
              </label>
              {assetKind === 'seed' && (
                <label className="farm-bank-field">
                  <span>{t('bankSelectSeed')}</span>
                  <select
                    value={cropId}
                    onChange={(event) => setCropId(event.target.value as CropId)}
                  >
                    {CROP_IDS.map((id) => (
                      <option key={id} value={id}>
                        {cropName(locale, id)} ({myFarm.seeds[id] ?? 0})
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
                  value={amountDraft}
                  onChange={(event) => setAmountDraft(event.target.value)}
                />
              </label>
            </div>
            <button
              type="button"
              className="farm-button"
              disabled={!canTransfer}
              onClick={() =>
                transferAsset &&
                resolvedRecipient &&
                dispatch({
                  type: 'bank-transfer',
                  ownerId: resolvedRecipient,
                  asset: transferAsset,
                })
              }
            >
              {t('bankSendTransfer')}
            </button>
          </>
        )}
      </div>

      <FarmBankOffersSection
        myOffers={bank.offers}
        teammateOffers={teammateOffers}
        myCoins={myFarm.coins}
        mySeeds={myFarm.seeds}
        busy={snapshot.busy}
        onCreateOffer={(give, want) => dispatch({ type: 'bank-create-offer', give, want })}
        onCancelOffer={(offerId) => dispatch({ type: 'bank-cancel-offer', offerId })}
        onAcceptOffer={(ownerId, offerId) =>
          dispatch({ type: 'bank-accept-offer', ownerId, offerId })
        }
      />
    </div>
  )
}

export { FarmBankTradeTab }
