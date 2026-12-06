import { House, Users, Wrench } from 'lucide-react'
import { FARM_ASSET_URLS, matureCropUrl } from '@/plugins/games/qq-farm/assets.manifest.ts'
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
        <button
          type="button"
          className="farm-dock-button"
          aria-pressed={automatic}
          onClick={() => props.onSelectTool(props.isOwnFarm ? 'smart' : 'steal')}
        >
          <img src={FARM_ASSET_URLS['icon-steal']} alt="" />
          <span>{t(props.isOwnFarm ? 'smart' : 'steal')}</span>
        </button>
        {props.isOwnFarm ? (
          <button
            type="button"
            className="farm-dock-button"
            aria-pressed={props.selectedTool === 'plant'}
            onClick={props.onOpenSeeds}
          >
            <img src={matureCropUrl(props.selectedSeed)} alt="" />
            <span>{t('seeds')}</span>
            <small>{props.myFarm?.seeds[props.selectedSeed] ?? 0}</small>
          </button>
        ) : (
          <button type="button" className="farm-dock-button" onClick={props.onReturnHome}>
            <House size={27} />
            <span>{t('home')}</span>
          </button>
        )}
        <button
          type="button"
          className="farm-dock-button"
          aria-pressed={!automatic && props.selectedTool !== 'plant'}
          onClick={props.onOpenTools}
        >
          <Wrench size={27} />
          <span>{t('tools')}</span>
        </button>
        <button type="button" className="farm-dock-button" onClick={props.onOpenFriends}>
          <Users size={27} />
          <span>{t('friends')}</span>
        </button>
      </nav>
    </div>
  )
}
export { FarmToolDock }
