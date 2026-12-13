import { FARM_ASSET_URLS, type FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import { toolName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmTool, PlayerFarm, PlayerItems } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
interface ToolItem {
  tool: FarmTool
  asset: FarmAssetKey
  stock?: keyof PlayerItems
  owner?: boolean
  visitor?: boolean
}
const TOOLS: ToolItem[] = [
  { tool: 'water', asset: 'icon-water' },
  { tool: 'weed', asset: 'icon-weed' },
  { tool: 'spray', asset: 'icon-spray' },
  { tool: 'harvest', asset: 'basket', owner: true },
  { tool: 'shovel', asset: 'icon-shovel', owner: true },
  { tool: 'fertilize-normal', asset: 'icon-fertilizer', stock: 'fertilizerNormal', owner: true },
  { tool: 'fertilize-fast', asset: 'icon-fertilizer-fast', stock: 'fertilizerFast', owner: true },
  {
    tool: 'fertilize-instant',
    asset: 'icon-fertilizer-instant',
    stock: 'fertilizerInstant',
    owner: true,
  },
  { tool: 'sabotage-weed', asset: 'state-weeds', visitor: true },
  { tool: 'sabotage-pest', asset: 'state-pests', visitor: true },
]
interface FarmToolsModalProps {
  farm: PlayerFarm | undefined
  own: boolean
  onSelect(tool: FarmTool): void
  onMarket(): void
  onClose(): void
  batchActions?: {
    busy: boolean
    careCount: number
    clearCount: number
    onCare(): void
    onClear(): void
  }
}
const FarmToolsModal = ({
  farm,
  own,
  onSelect,
  onMarket,
  onClose,
  batchActions,
}: FarmToolsModalProps) => {
  const { locale, t } = useFarmLocale()
  return (
    <FarmModal
      className="farm-toolbox"
      title={t('tools')}
      onClose={onClose}
      footer={
        <button type="button" className="farm-button secondary full" onClick={onMarket}>
          {t('market')}
        </button>
      }
    >
      {batchActions && (
        <div className="farm-actions farm-toolbox-batches">
          <button
            type="button"
            className="farm-button"
            data-batch="care"
            disabled={batchActions.busy || batchActions.careCount === 0}
            title={t(
              batchActions.busy
                ? 'actionBusy'
                : batchActions.careCount === 0
                  ? 'noCare'
                  : 'hintCareAll',
            )}
            onClick={() => {
              batchActions.onCare()
              onClose()
            }}
          >
            {t('careAll')}
          </button>
          {own && (
            <button
              type="button"
              className="farm-button secondary"
              data-batch="clear"
              disabled={batchActions.busy || batchActions.clearCount === 0}
              title={t(
                batchActions.busy
                  ? 'actionBusy'
                  : batchActions.clearCount === 0
                    ? 'noWithered'
                    : 'hintPlowAll',
              )}
              onClick={() => {
                batchActions.onClear()
                onClose()
              }}
            >
              {t('plowAll')}
            </button>
          )}
        </div>
      )}
      <div className="farm-item-grid">
        {TOOLS.filter((item) => (own ? !item.visitor : !item.owner)).map((item) => (
          <button
            key={item.tool}
            type="button"
            className="farm-item"
            disabled={item.stock && !farm?.items[item.stock]}
            onClick={() => {
              onSelect(item.tool)
              onClose()
            }}
          >
            <img src={FARM_ASSET_URLS[item.asset]} alt="" />
            <strong>{toolName(locale, item.tool)}</strong>
            {item.stock && <span className="farm-stock">×{farm?.items[item.stock] ?? 0}</span>}
          </button>
        ))}
      </div>
    </FarmModal>
  )
}
export { FarmToolsModal }
