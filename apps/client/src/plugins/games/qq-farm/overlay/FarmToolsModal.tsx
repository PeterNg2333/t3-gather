import { cursorArt } from './tool-cursor.helper.ts'
import { toolName } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmTool, PlayerFarm, PlayerItems } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import { useFarmLocale } from './locale.context.ts'
interface ToolItem {
  tool: FarmTool
  stock?: keyof PlayerItems
  owner?: boolean
  visitor?: boolean
}
const TOOLS: ToolItem[] = [
  { tool: 'water' },
  { tool: 'weed' },
  { tool: 'spray' },
  { tool: 'harvest', owner: true },
  { tool: 'shovel', owner: true },
  { tool: 'fertilize-normal', stock: 'fertilizerNormal', owner: true },
  { tool: 'fertilize-fast', stock: 'fertilizerFast', owner: true },
  {
    tool: 'fertilize-instant',
    stock: 'fertilizerInstant',
    owner: true,
  },
  { tool: 'sabotage-weed', visitor: true },
  { tool: 'sabotage-pest', visitor: true },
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
const resolveBatchTitleKey = (
  busy: boolean,
  count: number,
  emptyKey: 'noCare' | 'noWithered',
  readyKey: 'hintCareAll' | 'hintPlowAll',
) => {
  if (busy) return 'actionBusy' as const
  if (count === 0) return emptyKey
  return readyKey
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
              resolveBatchTitleKey(
                batchActions.busy,
                batchActions.careCount,
                'noCare',
                'hintCareAll',
              ),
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
                resolveBatchTitleKey(
                  batchActions.busy,
                  batchActions.clearCount,
                  'noWithered',
                  'hintPlowAll',
                ),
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
            <img src={cursorArt(item.tool) ?? undefined} alt="" />
            <strong>{toolName(locale, item.tool)}</strong>
            {item.stock && <span className="farm-stock">×{farm?.items[item.stock] ?? 0}</span>}
          </button>
        ))}
      </div>
    </FarmModal>
  )
}
export { FarmToolsModal }
