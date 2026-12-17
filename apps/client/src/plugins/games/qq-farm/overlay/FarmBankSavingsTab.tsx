import { useState } from 'react'
import { BANK_CONFIG } from '../model/bank.catalog.ts'
import { projectBankInterest, readBank, type BankInterestSnapshot } from '../model/bank.helper.ts'
import { farmBalance, farmCountdown, farmText, type FarmLocale } from '../model/locale.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { parsePositiveIntDraft } from './bank-ui.helper.ts'
import { useFarmLocale } from './locale.context.ts'

interface FarmBankSavingsTabProps {
  overlay: FarmOverlayModel
}

const interestStatusLabel = (locale: FarmLocale, interest: BankInterestSnapshot): string => {
  if (interest.nextInterestInMs !== null) {
    return farmText(locale, 'bankNextInterest', {
      time: farmCountdown(locale, interest.nextInterestInMs),
    })
  }
  if (interest.atCap) return farmText(locale, 'bankInterestCapped')
  return '—'
}

const FarmBankSavingsTab = ({ overlay }: FarmBankSavingsTabProps) => {
  const { locale, t } = useFarmLocale()
  const { myFarm, now, snapshot, dispatch } = overlay
  const [draft, setDraft] = useState('100')
  if (!myFarm) return null
  const bank = readBank(myFarm, now)
  const interest = projectBankInterest(bank, now)
  const parsed = parsePositiveIntDraft(draft)
  const maxDeposit = Math.max(
    0,
    Math.min(myFarm.coins, BANK_CONFIG.maxVaultCoins - bank.vaultCoins),
  )
  const canDeposit =
    parsed !== null && parsed >= BANK_CONFIG.minDeposit && parsed <= maxDeposit && !snapshot.busy
  const canWithdraw = parsed !== null && parsed <= bank.vaultCoins && !snapshot.busy
  const canClaim = interest.accruedInterest > 0 && !snapshot.busy
  const fillAmount = maxDeposit > 0 ? maxDeposit : bank.vaultCoins

  return (
    <div>
      <div className="farm-bank-cards">
        <div className="farm-bank-card">
          <span className="farm-muted">{t('bankVault')}</span>
          <strong>
            {farmBalance(locale, bank.vaultCoins)} /{' '}
            {farmBalance(locale, BANK_CONFIG.maxVaultCoins)} 🪙
          </strong>
          <small className="farm-muted">
            {t('bankHourlyYield', { n: farmBalance(locale, interest.hourlyInterest) })}
          </small>
        </div>
        <div className="farm-bank-card">
          <span className="farm-muted">{t('bankInterestReady')}</span>
          <strong>{farmBalance(locale, interest.accruedInterest)} 🪙</strong>
          <small className="farm-muted">{interestStatusLabel(locale, interest)}</small>
        </div>
      </div>

      <p className="farm-bank-rule">
        {t('bankInterestRule', {
          min: BANK_CONFIG.minDeposit,
          max: farmBalance(locale, BANK_CONFIG.maxVaultCoins),
        })}
      </p>

      <div className="farm-bank-form">
        <label className="farm-bank-field">
          <span>{t('bankAmountLabel')}</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={draft}
            aria-label={t('bankAmountLabel')}
            onChange={(event) => setDraft(event.target.value)}
          />
        </label>
        <div className="farm-bank-actions">
          {BANK_CONFIG.quickDepositAmounts.map((preset) => (
            <button
              key={preset}
              type="button"
              className="farm-button secondary"
              onClick={() => setDraft(String(preset))}
            >
              {farmBalance(locale, preset)} 🪙
            </button>
          ))}
          <button
            type="button"
            className="farm-button secondary"
            disabled={fillAmount <= 0}
            onClick={() => setDraft(String(fillAmount))}
          >
            {t('bankMax')}
          </button>
        </div>
        <div className="farm-bank-actions">
          <button
            type="button"
            className="farm-button"
            disabled={!canDeposit}
            onClick={() => parsed && dispatch({ type: 'bank-deposit', amount: parsed })}
          >
            {t('bankDeposit')}
          </button>
          <button
            type="button"
            className="farm-button secondary"
            disabled={!canWithdraw}
            onClick={() => parsed && dispatch({ type: 'bank-withdraw', amount: parsed })}
          >
            {t('bankWithdraw')}
          </button>
          <button
            type="button"
            className="farm-button voucher"
            disabled={!canClaim}
            onClick={() => dispatch({ type: 'bank-claim-interest' })}
          >
            {t('bankClaimInterest', { n: farmBalance(locale, interest.accruedInterest) })}
          </button>
        </div>
      </div>
    </div>
  )
}

export { FarmBankSavingsTab }
