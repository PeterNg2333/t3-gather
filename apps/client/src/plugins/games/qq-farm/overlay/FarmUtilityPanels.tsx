import { useFarmLocale } from './locale.context.ts'
import { BookOpen, GraduationCap, House, LandPlot, Landmark, LogOut, Users } from 'lucide-react'
import { projectT3VoucherProgress } from '@/plugins/games/qq-farm/model/t3-time.helper.ts'
import { T3_TIME_CONFIG } from '@/plugins/games/qq-farm/model/constants.ts'
import { farmText } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { FarmModal } from './FarmModal.tsx'
import { FarmDailyModal } from './FarmDailyModal.tsx'
import { FarmBookModal } from './FarmBookModal.tsx'
import { FarmBankModal } from './FarmBankModal.tsx'
import type { FarmRuntime } from '@/plugins/games/qq-farm/farm.sync.ts'
import { FarmTrainingPanel } from './FarmTrainingPanel.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

interface FarmPanelProps {
  runtime: FarmRuntime
  overlay: FarmOverlayModel
}

const FarmClearConfirmation = ({ overlay }: FarmPanelProps) => {
  const { panel, selectedPlot, snapshot, close, dispatch } = overlay
  const { t } = useFarmLocale()
  return (
    <>
      {panel.name === 'confirm-clear' && selectedPlot && (
        <FarmModal title={t('clearConfirm')} onClose={close}>
          <p>{t('clearWarning')}</p>
          <div className="farm-actions">
            <button type="button" className="farm-button secondary" onClick={close}>
              {t('cancel')}
            </button>
            <button
              type="button"
              className="farm-button"
              disabled={snapshot.busy}
              onClick={() => {
                dispatch({ type: 'plow', plotIndex: selectedPlot.index })
                close()
              }}
            >
              {t('plow')}
            </button>
          </div>
        </FarmModal>
      )}
    </>
  )
}

const FarmSettings = ({ runtime, overlay }: FarmPanelProps) => {
  const { panel, snapshot, own, close, open, visit } = overlay
  const { t } = useFarmLocale()
  return (
    <>
      {panel.name === 'menu' && (
        <FarmModal title={t('settings')} onClose={close}>
          <div className="farm-menu-grid">
            <button type="button" onClick={() => open('daily')}>
              {t('daily')}
            </button>
            <button type="button" onClick={() => open('book')}>
              {t('encyclopedia')}
            </button>
            <button type="button" onClick={() => visit(runtime.me.uid)}>
              <House size={22} />
              {t('home')}
            </button>
            <button type="button" onClick={() => open('friends')}>
              <Users size={22} />
              {t('friends')}
            </button>
            {own && (
              <button type="button" onClick={() => open('log')}>
                <BookOpen size={22} />
                {t('log')}
              </button>
            )}
            {own && (
              <button type="button" onClick={() => open('soil')}>
                <LandPlot size={22} />
                {t('land')}
              </button>
            )}
            {own && (
              <button type="button" onClick={() => open('training')}>
                <GraduationCap size={22} />
                {t('training')}
              </button>
            )}
            {own && (
              <button type="button" onClick={() => open('bank')}>
                <Landmark size={22} />
                {t('bank')}
              </button>
            )}
          </div>
          <p className="farm-section-title">{t('language')}</p>
          <div className="farm-tabs">
            {(['en', 'tc'] as const).map((locale) => (
              <button
                type="button"
                key={locale}
                lang={locale === 'tc' ? 'zh-Hant' : 'en'}
                aria-pressed={snapshot.locale === locale}
                onClick={() => runtime.channel.emit('farm:set-locale', { locale })}
              >
                {locale === 'en' ? 'English' : '繁體中文'}
              </button>
            ))}
          </div>
          <button
            className="farm-button secondary full"
            type="button"
            onClick={() => runtime.actions.exit()}
          >
            <LogOut size={17} />
            {t('exit')}
          </button>
        </FarmModal>
      )}
    </>
  )
}

const FarmRewards = ({ overlay }: FarmPanelProps) => {
  const { panel, snapshot, myFarm, now, close, dispatch } = overlay
  const { t } = useFarmLocale()
  const reward = myFarm ? projectT3VoucherProgress(myFarm.t3Time, now) : null
  return (
    <>
      {panel.name === 'rewards' && (
        <FarmModal title={t('rewards')} onClose={close}>
          <p>{t('rewardsHint', { n: T3_TIME_CONFIG.vouchersPerHour })}</p>
          <progress
            className="farm-progress"
            value={reward?.progressRatio ?? 0}
            max={1}
            aria-label={t('rewards')}
          />
          <p>{t('nextVoucher', { n: Math.round((reward?.progressRatio ?? 0) * 100) })}</p>
          <p className="farm-muted">{t('dailyRemaining', { n: reward?.dailyRemaining ?? 0 })}</p>
          <div className="farm-actions">
            <button
              className="farm-button voucher full"
              type="button"
              disabled={snapshot.busy}
              onClick={() => dispatch({ type: 'claim-t3-vouchers' })}
            >
              {t('claim')}
            </button>
          </div>
        </FarmModal>
      )}{' '}
    </>
  )
}

const FarmUtilityPanels = (props: FarmPanelProps) => (
  <>
    {props.overlay.panel.name === 'daily' && <FarmDailyModal overlay={props.overlay} />}
    {props.overlay.panel.name === 'book' && <FarmBookModal overlay={props.overlay} />}
    {props.overlay.panel.name === 'bank' && (
      <FarmBankModal overlay={props.overlay} meUid={props.runtime.me.uid} />
    )}
    {props.overlay.panel.name === 'training' && (
      <FarmModal
        title={farmText(props.overlay.snapshot.locale, 'training')}
        onClose={props.overlay.close}
      >
        <FarmTrainingPanel overlay={props.overlay} domain="farm" />
      </FarmModal>
    )}
    <FarmClearConfirmation {...props} />
    <FarmSettings {...props} />
    <FarmRewards {...props} />
  </>
)

export { FarmUtilityPanels }
