import { Menu } from 'lucide-react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { farmBalance } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'
import './farm-hud.css'
interface FarmHudBarProps {
  myFarm: PlayerFarm | undefined
  viewedFarm: PlayerFarm | undefined
  ownerName: string
  isOwnFarm: boolean
  onOpenMenu(): void
  onOpenRewards(): void
}
const FarmProfile = ({
  viewedFarm,
  ownerName,
  isOwnFarm,
}: Pick<FarmHudBarProps, 'viewedFarm' | 'ownerName' | 'isOwnFarm'>) => {
  const { t } = useFarmLocale()
  const level = viewedFarm?.level ?? 1
  const xp = viewedFarm?.xp ?? 0
  const nextLevelXp = xpForNextLevel(level)
  return (
    <div className="farm-profile farm-profile-card">
      <span className="farm-level" title={t('level', { level })}>
        {level}
      </span>
      <div>
        <span
          className="farm-owner"
          title={isOwnFarm ? t('farm') : t('visiting', { name: ownerName })}
        >
          {isOwnFarm ? t('farm') : t('visiting', { name: ownerName })}
        </span>
        <progress
          className="farm-xp"
          aria-label={t('levelProgress')}
          value={xp}
          max={nextLevelXp}
        />
        <span className="farm-xp-value">
          {xp.toLocaleString()} / {nextLevelXp.toLocaleString()} XP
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
  const coins = myFarm?.coins ?? 0
  const vouchers = myFarm?.vouchers ?? 0
  return (
    <div className="farm-wallet">
      <span
        className="farm-currency"
        aria-label={t('coins') + ': ' + coins}
        title={coins.toLocaleString()}
      >
        <img src={FARM_ASSET_URLS.coin} alt="" />
        {farmBalance(locale, coins)}
      </span>
      <button
        className="farm-currency"
        type="button"
        onClick={onOpenRewards}
        aria-label={t('vouchers') + ': ' + vouchers}
        title={vouchers.toLocaleString()}
      >
        <img src={FARM_ASSET_URLS['icon-voucher']} alt="" />
        {farmBalance(locale, vouchers)}
      </button>
      <button
        className="farm-icon-button"
        type="button"
        onClick={onOpenMenu}
        aria-label={t('menu')}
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
    />
    <FarmWallet
      myFarm={props.myFarm}
      onOpenRewards={props.onOpenRewards}
      onOpenMenu={props.onOpenMenu}
    />
  </header>
)
export { FarmHudBar }
