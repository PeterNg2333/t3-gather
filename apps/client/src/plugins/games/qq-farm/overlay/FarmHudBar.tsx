import { Menu } from 'lucide-react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { xpForNextLevel } from '@/plugins/games/qq-farm/model/growth.helper.ts'
import { WEATHER_TEXT_KEYS } from '@/plugins/games/qq-farm/model/locale-keys.catalog.ts'
import { farmBalance } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { currentWeather } from '@/plugins/games/qq-farm/model/weather.helper.ts'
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
  now?: number
  onOpenMenu(): void
  onOpenWeather?(): void
  onOpenSanctuary?(): void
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
  now = 0,
  onOpenMenu,
  onOpenWeather,
  onOpenSanctuary,
}: Pick<
  FarmHudBarProps,
  'myFarm' | 'now' | 'onOpenMenu' | 'onOpenWeather' | 'onOpenSanctuary'
>) => {
  const { locale, t } = useFarmLocale()
  const coins = myFarm?.coins
  const weather = currentWeather(now)
  const weatherLabel = t(WEATHER_TEXT_KEYS[weather.id])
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
      {onOpenWeather && (
        <button
          className="farm-weather-pill"
          type="button"
          data-weather={weather.id}
          onClick={onOpenWeather}
          aria-label={`${t('weatherAndRat')}: ${weatherLabel}`}
          title={`${weatherLabel} · ${t('weatherMutationBoost', { n: weather.spec.mutationMultiplier })}`}
        >
          <span aria-hidden="true">{weather.spec.icon}</span>
          <span className="farm-weather-pill-label">{weatherLabel}</span>
        </button>
      )}
      {onOpenSanctuary && (
        <button
          className="farm-sanctuary-pill"
          type="button"
          onClick={onOpenSanctuary}
          aria-label={t('sanctuaryTitle')}
          title={t('sanctuaryTitle')}
        >
          <span aria-hidden="true">✨</span>
          <span className="farm-sanctuary-pill-label">{t('sanctuary')}</span>
        </button>
      )}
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
      now={props.now}
      onOpenMenu={props.onOpenMenu}
      onOpenWeather={props.onOpenWeather}
      onOpenSanctuary={props.onOpenSanctuary}
    />
  </header>
)
export { FarmHudBar }
