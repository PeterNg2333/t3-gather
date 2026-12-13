import { Menu } from 'lucide-react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { farmBalance } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { getProgress, isDomainLevelCapped } from '../model/progression.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import './farm-hud.css'
interface FarmHudBarProps {
  myFarm: PlayerFarm | undefined
  viewedFarm: PlayerFarm | undefined
  ownerName: string
  isOwnFarm: boolean
  viewHasFarm?: boolean | null
  domain?: 'farm' | 'pasture' | 'workshop'
  onOpenMenu(): void
  onOpenRewards(): void
}
const FarmProfile = ({
  viewedFarm,
  ownerName,
  isOwnFarm,
  viewHasFarm,
  domain = 'farm',
}: Pick<FarmHudBarProps, 'viewedFarm' | 'ownerName' | 'isOwnFarm' | 'domain' | 'viewHasFarm'>) => {
  const { t } = useFarmLocale()
  if (!viewedFarm)
    return (
      <div className="farm-profile farm-profile-card" aria-busy={viewHasFarm !== false}>
        <span className="farm-owner">{ownerName}</span>
        <span>{t(viewHasFarm === false ? 'noFarm' : 'loading')}</span>
      </div>
    )
  const { level, xp } = getProgress(viewedFarm, domain)
  const name = t(domain)
  const nextLevelXp = xpForNextLevel(level)
  const capped = isDomainLevelCapped(viewedFarm, domain)
  return (
    <div className="farm-profile farm-profile-card">
      <span className="farm-level" title={t('domainLevel', { name, level })}>
        {level}
      </span>
      <div>
        <span
          className="farm-owner"
          data-short={isOwnFarm ? name : ownerName}
          title={isOwnFarm ? t('domainLevel', { name, level }) : t('visiting', { name: ownerName })}
        >
          {isOwnFarm ? t('domainLevel', { name, level }) : t('visiting', { name: ownerName })}
        </span>
        <progress
          className="farm-xp"
          aria-label={t('domainProgress', { name })}
          value={xp}
          max={nextLevelXp}
        />
        <span className="farm-xp-value">
          {capped
            ? t('farmLevelCap', { n: viewedFarm?.level ?? 1 })
            : t('xpValue', { xp: xp.toLocaleString(), total: nextLevelXp.toLocaleString() })}
        </span>
      </div>
    </div>
  )
}

const FarmWallet = ({
  myFarm,
  onOpenRewards,
  onOpenMenu,
}: Pick<FarmHudBarProps, 'myFarm' | 'onOpenRewards' | 'onOpenMenu'>) => {
  const { locale, t } = useFarmLocale()
  const coins = myFarm?.coins
  const vouchers = myFarm?.vouchers
  return (
    <div className="farm-wallet">
      <span
        className="farm-currency"
        aria-label={t('coins') + ': ' + (coins ?? t('loading'))}
        title={coins?.toLocaleString() ?? t('loading')}
      >
        <img src={FARM_ASSET_URLS.coin} alt="" />
        {coins === undefined ? '…' : farmBalance(locale, coins)}
      </span>
      <button
        className="farm-currency"
        type="button"
        onClick={onOpenRewards}
        disabled={!myFarm}
        aria-label={t('vouchers') + ': ' + (vouchers ?? t('loading'))}
        title={vouchers?.toLocaleString() ?? t('loading')}
      >
        <img src={FARM_ASSET_URLS['icon-voucher']} alt="" />
        {vouchers === undefined ? '…' : farmBalance(locale, vouchers)}
      </button>
      <button
        className="farm-icon-button"
        type="button"
        onClick={onOpenMenu}
        aria-label={t('menu')}
        title={t('menu')}
      >
        <Menu size={20} />
      </button>
    </div>
  )
}

const FarmHudBar = (props: FarmHudBarProps) => (
  <header className="farm-hud">
    <FarmProfile
      viewedFarm={props.viewedFarm}
      ownerName={props.ownerName}
      isOwnFarm={props.isOwnFarm}
      domain={props.domain}
      viewHasFarm={props.viewHasFarm}
    />
    <FarmWallet
      myFarm={props.myFarm}
      onOpenRewards={props.onOpenRewards}
      onOpenMenu={props.onOpenMenu}
    />
  </header>
)
export { FarmHudBar }
