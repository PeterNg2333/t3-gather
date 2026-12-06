import { Menu } from 'lucide-react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'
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
  return (
    <div className="farm-profile">
      <span className="farm-level" title={t('level', { level })}>
        {level}
      </span>
      <div>
        <span className="farm-owner">
          {isOwnFarm ? t('farm') : t('visiting', { name: ownerName })}
        </span>
        <progress
          className="farm-xp"
          aria-label={t('levelProgress')}
          value={viewedFarm?.xp ?? 0}
          max={xpForNextLevel(level)}
        />
      </div>
    </div>
  )
}

const FarmWallet = ({
  myFarm,
  onOpenRewards,
  onOpenMenu,
}: Pick<FarmHudBarProps, 'myFarm' | 'onOpenRewards' | 'onOpenMenu'>) => {
  const { t } = useFarmLocale()
  const coins = myFarm?.coins ?? 0
  const vouchers = myFarm?.vouchers ?? 0
  return (
    <div className="farm-wallet">
      <span className="farm-currency" aria-label={t('coins') + ': ' + coins}>
        <img src={FARM_ASSET_URLS.coin} alt="" />
        {coins.toLocaleString()}
      </span>
      <button
        className="farm-currency"
        type="button"
        onClick={onOpenRewards}
        aria-label={t('vouchers') + ': ' + vouchers}
      >
        <img src={FARM_ASSET_URLS['icon-voucher']} alt="" />
        {vouchers.toLocaleString()}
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
