import { Wrench } from 'lucide-react'
import { FARM_ASSET_URLS } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { toolName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { CropId, FarmTool, PlayerFarm } from '@/plugins/games/qq-farm/model/types.ts'
import { useFarmLocale } from './locale.context.ts'
interface FarmToolDockProps {
  myFarm: PlayerFarm | undefined
  isOwnFarm: boolean
  selectedTool: FarmTool
  selectedSeed: CropId
  onSelectTool(tool: FarmTool): void
  onOpenSeeds(): void
  onOpenTools(): void
  onOpenFriends(): void
  onReturnHome(): void
  onOpenShop(): void
  onOpenWorkshop(): void
}
const FarmToolHint = ({
  automatic,
  selectedTool,
  isOwnFarm,
}: { automatic: boolean } & Pick<FarmToolDockProps, 'selectedTool' | 'isOwnFarm'>) => {
  const { locale, t } = useFarmLocale()
  const hint = automatic
    ? t(isOwnFarm ? 'tapHint' : 'visitHint')
    : selectedTool === 'plant'
      ? t('seedHint')
      : t('toolHint', { tool: toolName(locale, selectedTool) })
  return <p className={automatic ? 'sr-only' : 'farm-hint'}>{hint}</p>
}

const FarmToolDock = (props: FarmToolDockProps) => {
  const { t } = useFarmLocale()
  const automatic = props.selectedTool === 'smart' || props.selectedTool === 'steal'
  return (
    <div className="farm-dock-wrap">
      <FarmToolHint
        automatic={automatic}
        selectedTool={props.selectedTool}
        isOwnFarm={props.isOwnFarm}
      />
      <nav className="farm-dock" aria-label={t('tools')}>
        {props.isOwnFarm && (
          <button
            type="button"
            className="farm-dock-button"
            title={t('plow')}
            aria-label={t('plow')}
            aria-pressed={props.selectedTool === 'shovel'}
            onClick={() => props.onSelectTool('shovel')}
          >
            <img src={FARM_ASSET_URLS['tool-shovel']} alt="" />
          </button>
        )}
        <button
          type="button"
          className="farm-dock-button"
          title={t('water')}
          aria-label={t('water')}
          aria-pressed={props.selectedTool === 'water'}
          onClick={() => props.onSelectTool('water')}
        >
          <img src={FARM_ASSET_URLS['tool-water']} alt="" />
        </button>
        <button
          type="button"
          className="farm-dock-button"
          aria-pressed={automatic}
          aria-label={t(props.isOwnFarm ? 'smart' : 'steal')}
          title={t(props.isOwnFarm ? 'smart' : 'steal')}
          onClick={() => props.onSelectTool(props.isOwnFarm ? 'smart' : 'steal')}
        >
          <img src={FARM_ASSET_URLS['tool-harvest']} alt="" />
          <span>{t(props.isOwnFarm ? 'smart' : 'steal')}</span>
        </button>
        {props.isOwnFarm ? (
          <button
            type="button"
            className="farm-dock-button"
            aria-pressed={props.selectedTool === 'plant'}
            onClick={props.onOpenSeeds}
            title={t('seeds')}
          >
            <img src={FARM_ASSET_URLS['tool-seeds']} alt="" />
            <span>{t('seeds')}</span>
            <small>{props.myFarm?.seeds[props.selectedSeed] ?? 0}</small>
          </button>
        ) : (
          <button type="button" className="farm-dock-button" onClick={props.onReturnHome}>
            <img src={FARM_ASSET_URLS['tool-home']} alt="" />
            <span>{t('home')}</span>
          </button>
        )}
        <button
          type="button"
          className="farm-dock-button"
          aria-pressed={!automatic && props.selectedTool !== 'plant'}
          onClick={props.onOpenTools}
          title={t('tools')}
        >
          <Wrench size={27} />
          <span>{t('tools')}</span>
        </button>
        <button
          type="button"
          className="farm-dock-button"
          aria-label={t('market')}
          title={t('market')}
          onClick={props.onOpenShop}
        >
          <img src={FARM_ASSET_URLS['tool-shop']} alt="" />
        </button>
        <button
          type="button"
          className="farm-dock-button"
          aria-label={t('workshop')}
          title={t('workshop')}
          onClick={props.onOpenWorkshop}
        >
          <img src={FARM_ASSET_URLS['tool-workshop']} alt="" />
        </button>
        <button
          type="button"
          className="farm-dock-button"
          onClick={props.onOpenFriends}
          title={t('friends')}
        >
          <img src={FARM_ASSET_URLS['tool-friends']} alt="" />
          <span>{t('friends')}</span>
        </button>
      </nav>
    </div>
  )
}
export { FarmToolDock }
