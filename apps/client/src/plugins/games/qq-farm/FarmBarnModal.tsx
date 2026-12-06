import { X } from 'lucide-react'
import { FARM_ASSET_URLS, matureCropUrl } from './assets.manifest.ts'
import { CROP_CATALOG, CROP_IDS } from './catalog.ts'
import type { FarmAction, PlayerFarm } from './types.ts'

interface FarmBarnModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch: (action: FarmAction) => void
  onClose: () => void
}

const FarmBarnModal = ({ myFarm, busy, onDispatch, onClose }: FarmBarnModalProps) => {
  const totalValue = myFarm
    ? CROP_IDS.reduce(
        (sum, cropId) => sum + (myFarm.barn[cropId] ?? 0) * CROP_CATALOG[cropId].sellPrice,
        0,
      )
    : 0

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border-2 border-[#c69755] bg-[#fff7e2] text-[#452b11] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e5c994] bg-[#4d7c0f] px-5 py-3 text-[#f7fee7]">
          <div className="flex items-center gap-2.5">
            <img src={FARM_ASSET_URLS.basket} alt="Barn" className="h-7 w-7 object-contain" />
            <h2 className="text-lg font-extrabold">Harvest Barn</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy || totalValue === 0}
              onClick={() => onDispatch({ type: 'sell-all' })}
              className="rounded-xl bg-[#facc15] px-3 py-1.5 text-xs font-extrabold text-[#3b240b] hover:bg-[#fde047] disabled:opacity-45"
            >
              Sell All (+{totalValue}c)
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#365314] p-1.5 text-[#f7fee7] hover:bg-[#1a2e05]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 overflow-y-auto p-4 sm:grid-cols-2">
          {CROP_IDS.map((cropId) => {
            const crop = CROP_CATALOG[cropId]
            const count = myFarm?.barn[cropId] ?? 0
            const subtotal = count * crop.sellPrice
            return (
              <div
                key={cropId}
                className="flex items-center justify-between gap-2 rounded-2xl border border-[#dfb878] bg-[#fffdf6] p-3"
              >
                <div className="flex items-center gap-2.5">
                  <img
                    src={matureCropUrl(cropId)}
                    alt={crop.name}
                    className="h-11 w-11 object-contain"
                  />
                  <div>
                    <div className="text-sm font-extrabold">{crop.name}</div>
                    <div className="text-xs text-[#7a5b35]">
                      {count} in barn · {crop.sellPrice}c each
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy || count === 0}
                  onClick={() => onDispatch({ type: 'sell-crop', cropId })}
                  className="shrink-0 rounded-xl bg-[#ca8a04] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#a16207] disabled:opacity-40"
                >
                  Sell {subtotal > 0 ? `+${subtotal}c` : ''}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export { FarmBarnModal }
