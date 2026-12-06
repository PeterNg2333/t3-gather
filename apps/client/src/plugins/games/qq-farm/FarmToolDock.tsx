import clsx from 'clsx'
import { Sparkles } from 'lucide-react'
import { FARM_ASSET_URLS, matureCropUrl } from './assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from './catalog.ts'
import { FERTILIZER_CONFIG } from './constants.ts'
import { formatDurationShort } from './growth.helper.ts'
import type { CropId, FarmTool, PlayerFarm } from './types.ts'

interface FarmToolDockProps {
  myFarm: PlayerFarm | undefined
  isOwnFarm: boolean
  selectedTool: FarmTool
  selectedSeed: CropId
  onSelectTool: (tool: FarmTool) => void
  onSelectSeed: (cropId: CropId) => void
  onOpenShop: () => void
  onOpenBarn: () => void
  onOpenSoil: () => void
  onReturnHome: () => void
}

interface DockToolItem {
  tool: FarmTool
  label: string
  iconUrl: string
  badge?: string | number
}

const FarmToolDock = ({
  myFarm,
  isOwnFarm,
  selectedTool,
  selectedSeed,
  onSelectTool,
  onSelectSeed,
  onOpenShop,
  onOpenBarn,
  onOpenSoil,
  onReturnHome,
}: FarmToolDockProps) => {
  const barnTotal = myFarm
    ? CROP_IDS.reduce((sum, cropId) => sum + (myFarm.barn[cropId] ?? 0), 0)
    : 0
  const fertNormal = myFarm?.items.fertilizerNormal ?? 0
  const fertFast = myFarm?.items.fertilizerFast ?? 0
  const fertInstant = myFarm?.items.fertilizerInstant ?? 0

  const ownerTools: DockToolItem[] = [
    { tool: 'smart', label: 'Auto', iconUrl: FARM_ASSET_URLS['icon-steal'] },
    {
      tool: 'plant',
      label: 'Plant',
      iconUrl: matureCropUrl(selectedSeed),
      badge: myFarm?.seeds[selectedSeed] ?? 0,
    },
    { tool: 'harvest', label: 'Harvest', iconUrl: FARM_ASSET_URLS.basket },
    { tool: 'water', label: 'Water', iconUrl: FARM_ASSET_URLS['icon-water'] },
    { tool: 'weed', label: 'Weed', iconUrl: FARM_ASSET_URLS['icon-weed'] },
    { tool: 'spray', label: 'Spray', iconUrl: FARM_ASSET_URLS['icon-spray'] },
    { tool: 'shovel', label: 'Plow', iconUrl: FARM_ASSET_URLS['icon-shovel'] },
    {
      tool: 'fertilize-normal',
      label: formatDurationShort(FERTILIZER_CONFIG.normalReductionMs),
      iconUrl: FARM_ASSET_URLS['icon-fertilizer'],
      badge: fertNormal,
    },
    {
      tool: 'fertilize-fast',
      label: formatDurationShort(FERTILIZER_CONFIG.fastReductionMs),
      iconUrl: FARM_ASSET_URLS['icon-fertilizer-fast'],
      badge: fertFast,
    },
    {
      tool: 'fertilize-instant',
      label: 'Instant',
      iconUrl: FARM_ASSET_URLS['icon-fertilizer-instant'],
      badge: fertInstant,
    },
    { tool: 'upgrade-soil', label: 'Soil+', iconUrl: FARM_ASSET_URLS['icon-upgrade'] },
  ]

  const visitorTools: DockToolItem[] = [
    { tool: 'steal', label: 'Steal', iconUrl: FARM_ASSET_URLS['icon-steal'] },
    { tool: 'water', label: 'Water', iconUrl: FARM_ASSET_URLS['icon-water'] },
    { tool: 'weed', label: 'Weed', iconUrl: FARM_ASSET_URLS['icon-weed'] },
    { tool: 'spray', label: 'Spray', iconUrl: FARM_ASSET_URLS['icon-spray'] },
    { tool: 'sabotage-weed', label: 'Drop Weed', iconUrl: FARM_ASSET_URLS['state-weeds'] },
    { tool: 'sabotage-pest', label: 'Drop Bug', iconUrl: FARM_ASSET_URLS['state-pests'] },
  ]

  const activeTools = isOwnFarm ? ownerTools : visitorTools

  return (
    <div className="pointer-events-none flex flex-col items-center gap-2 px-3 pb-3">
      {isOwnFarm && (selectedTool === 'plant' || selectedTool === 'smart') && (
        <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl border-2 border-[#c69755] bg-[#fff5dc]/95 px-2.5 py-1.5 shadow-md backdrop-blur-xs">
          {CROP_IDS.map((cropId) => {
            const crop = CROP_CATALOG[cropId]
            const locked = (myFarm?.level ?? 1) < crop.unlockLevel
            const owned = myFarm?.seeds[cropId] ?? 0
            return (
              <button
                key={cropId}
                type="button"
                disabled={locked}
                onClick={() => onSelectSeed(cropId)}
                title={`${crop.name} (${crop.seedCost}c · Lv.${crop.unlockLevel}${crop.seasons > 1 ? ` · ${crop.seasons} seasons` : ''})`}
                className={clsx(
                  'relative flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1 text-[11px] font-bold transition',
                  selectedSeed === cropId
                    ? 'border-[#b45309] bg-[#fde68a] text-[#451a03] shadow-xs'
                    : locked
                      ? 'cursor-not-allowed border-[#d6c29b] bg-[#efe3c6]/60 text-[#9c8663] opacity-60'
                      : 'border-[#d6b782] bg-[#fffaf0] text-[#4b3113] hover:bg-[#fef0c7]',
                )}
              >
                <img
                  src={matureCropUrl(cropId)}
                  alt={crop.name}
                  className="h-5 w-5 object-contain"
                />
                <span>{crop.name.split(' ')[0]}</span>
                {crop.seasons > 1 && (
                  <span className="rounded bg-[#ede9fe] px-1 text-[9px] font-extrabold text-[#5b21b6]">
                    {crop.seasons}S
                  </span>
                )}
                <span className="rounded bg-[#5c3d1e]/15 px-1 text-[10px]">
                  {owned > 0 ? `×${owned}` : `${crop.seedCost}c`}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl border-2 border-[#d4aa63] bg-[#6d4724]/95 px-2.5 py-2 shadow-2xl backdrop-blur-xs">
        {activeTools.map((item) => (
          <button
            key={item.tool}
            type="button"
            onClick={() => onSelectTool(item.tool)}
            className={clsx(
              'relative flex h-14 min-w-13 shrink-0 flex-col items-center justify-center rounded-xl border px-1.5 transition',
              selectedTool === item.tool
                ? 'border-[#fef08a] bg-[#e7c167] text-[#3a220b] shadow-inner'
                : 'border-[#a77a45] bg-[#835830] text-[#fff6dc] hover:bg-[#996839]',
            )}
          >
            <img src={item.iconUrl} alt={item.label} className="h-7 w-7 object-contain" />
            <span className="mt-0.5 text-[10px] leading-tight font-bold">{item.label}</span>
            {item.badge !== undefined && (
              <span className="absolute -top-1 -right-1 rounded-full bg-[#3d260e] px-1.5 text-[9px] font-bold text-[#fef08a]">
                {item.badge}
              </span>
            )}
          </button>
        ))}

        <div className="mx-1 h-10 w-px shrink-0 bg-[#a77a45]" />

        <button
          type="button"
          onClick={onOpenShop}
          className="flex h-14 min-w-13 shrink-0 flex-col items-center justify-center rounded-xl border border-[#eab308] bg-[#92400e] px-1.5 text-[#fef9c3] transition hover:bg-[#b45309]"
        >
          <img src={FARM_ASSET_URLS['icon-shop']} alt="Shop" className="h-7 w-7 object-contain" />
          <span className="mt-0.5 text-[10px] leading-tight font-bold">Market</span>
        </button>

        <button
          type="button"
          onClick={onOpenBarn}
          className="relative flex h-14 min-w-13 shrink-0 flex-col items-center justify-center rounded-xl border border-[#84cc16] bg-[#3f6212] px-1.5 text-[#f7fee7] transition hover:bg-[#4d7c0f]"
        >
          <img src={FARM_ASSET_URLS.basket} alt="Barn" className="h-7 w-7 object-contain" />
          <span className="mt-0.5 text-[10px] leading-tight font-bold">Barn</span>
          {barnTotal > 0 && (
            <span className="absolute -top-1 -right-1 rounded-full bg-[#facc15] px-1.5 text-[9px] font-extrabold text-[#3b240b]">
              {barnTotal}
            </span>
          )}
        </button>

        {isOwnFarm ? (
          <button
            type="button"
            onClick={onOpenSoil}
            className="flex h-14 min-w-13 shrink-0 flex-col items-center justify-center rounded-xl border border-[#c69755] bg-[#784f26] px-1.5 text-[#fef3c7] transition hover:bg-[#8d5d2e]"
          >
            <Sparkles className="h-6 w-6 text-[#fde047]" />
            <span className="mt-0.5 text-[10px] leading-tight font-bold">Land</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onReturnHome}
            className="flex h-14 min-w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-[#86efac] bg-[#166534] px-2 text-[#f0fdf4] transition hover:bg-[#15803d]"
          >
            <img
              src={FARM_ASSET_URLS['radish-mature']}
              alt="Home"
              className="h-7 w-7 object-contain"
            />
            <span className="mt-0.5 text-[10px] leading-tight font-bold">Home</span>
          </button>
        )}
      </div>
    </div>
  )
}

export { FarmToolDock }
