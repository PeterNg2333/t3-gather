import { X } from 'lucide-react'
import { FARM_ASSET_URLS } from './assets.manifest.ts'
import { SOIL_CATALOG, SOIL_TIER_ORDER, getExpansionSpec, nextSoilTier } from './catalog.ts'
import type { FarmAction, PlayerFarm } from './types.ts'

interface FarmSoilModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch: (action: FarmAction) => void
  onClose: () => void
}

const FarmSoilModal = ({ myFarm, busy, onDispatch, onClose }: FarmSoilModalProps) => {
  const unlockedCount = myFarm ? myFarm.plots.filter((plot) => plot.unlocked).length : 0
  const nextLocked = myFarm?.plots.find((plot) => !plot.unlocked)
  const expansionSpec = nextLocked ? getExpansionSpec(nextLocked.index) : null
  const level = myFarm?.level ?? 1
  const coins = myFarm?.coins ?? 0
  const vouchers = myFarm?.vouchers ?? 0

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#c69755] bg-[#fff7e2] text-[#452b11] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e5c994] bg-[#784f26] px-5 py-3 text-[#fff9e8]">
          <div className="flex items-center gap-2">
            <img
              src={FARM_ASSET_URLS['icon-upgrade']}
              alt="Land"
              className="h-7 w-7 object-contain"
            />
            <h2 className="text-lg font-extrabold">Land Expansion & Soil Tiers</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#5b3b1b] p-1.5 text-[#fff6dc] hover:bg-[#472d13]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-4">
          <div className="rounded-2xl border-2 border-[#a3b86c] bg-[#f7fee7] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold">Unlocked Plots: {unlockedCount} / 18</h3>
                {expansionSpec ? (
                  <p className="text-xs text-[#4d7c0f]">
                    Plot #{expansionSpec.plotIndex + 1}: Lv.{expansionSpec.unlockLevel} &{' '}
                    {expansionSpec.cost.toLocaleString()} coins — or unlock early with{' '}
                    {expansionSpec.voucherCost} T3 Vouchers.
                  </p>
                ) : (
                  <p className="text-xs text-[#4d7c0f]">All 18 plots are unlocked!</p>
                )}
              </div>
              {expansionSpec && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={
                      busy || level < expansionSpec.unlockLevel || coins < expansionSpec.cost
                    }
                    onClick={() =>
                      onDispatch({
                        type: 'expand-plot',
                        plotIndex: expansionSpec.plotIndex,
                        currency: 'coins',
                      })
                    }
                    className="rounded-xl bg-[#4d7c0f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3f6212] disabled:opacity-45"
                  >
                    {expansionSpec.cost.toLocaleString()}c
                  </button>
                  <button
                    type="button"
                    disabled={busy || vouchers < expansionSpec.voucherCost}
                    onClick={() =>
                      onDispatch({
                        type: 'expand-plot',
                        plotIndex: expansionSpec.plotIndex,
                        currency: 'vouchers',
                      })
                    }
                    className="rounded-xl bg-[#4338ca] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3730a3] disabled:opacity-45"
                  >
                    {expansionSpec.voucherCost} Vouchers
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {SOIL_TIER_ORDER.map((tier) => {
              const spec = SOIL_CATALOG[tier]
              return (
                <div
                  key={tier}
                  className="flex flex-col items-center rounded-2xl border border-[#dfb878] bg-[#fffdf6] p-2.5 text-center"
                >
                  <img
                    src={FARM_ASSET_URLS[`soil-${tier}`]}
                    alt={spec.name}
                    className="h-14 w-16 object-contain"
                  />
                  <span className="mt-1 text-xs font-extrabold">{spec.name}</span>
                  <span className="text-[10px] text-[#7a5b35]">
                    +{Math.round((spec.yieldMultiplier - 1) * 100)}% yield · -
                    {Math.round((1 - spec.growthTimeMultiplier) * 100)}% time
                  </span>
                  <span className="mt-0.5 text-[10px] font-bold text-[#92400e]">
                    {spec.upgradeCost > 0
                      ? `Lv.${spec.unlockLevel} · ${spec.upgradeCost.toLocaleString()}c`
                      : 'Base'}
                  </span>
                  {spec.voucherCost > 0 && (
                    <span className="text-[10px] font-bold text-[#4338ca]">
                      or {spec.voucherCost} Vouchers
                    </span>
                  )}
                </div>
              )
            })}
          </div>

          {myFarm && (
            <div>
              <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wide text-[#755733]">
                Upgrade Empty Plots (Coins or Vouchers)
              </h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {myFarm.plots
                  .filter((plot) => plot.unlocked)
                  .map((plot) => {
                    const nextTier = nextSoilTier(plot.soil)
                    const nextSpec = nextTier ? SOIL_CATALOG[nextTier] : null
                    const isEmpty = !plot.cropId && !plot.withered
                    const canCoins =
                      nextSpec !== null &&
                      isEmpty &&
                      level >= nextSpec.unlockLevel &&
                      coins >= nextSpec.upgradeCost
                    const canVouchers =
                      nextSpec !== null && isEmpty && vouchers >= nextSpec.voucherCost

                    return (
                      <div
                        key={plot.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#dfb878] bg-[#fffdf6] p-2 text-[11px]"
                      >
                        <div>
                          <div className="font-extrabold">Plot #{plot.index + 1}</div>
                          <span
                            className="mt-0.5 inline-block rounded px-1.5 py-0.5 text-[9px] font-bold text-white"
                            style={{ backgroundColor: SOIL_CATALOG[plot.soil].badgeColor }}
                          >
                            {SOIL_CATALOG[plot.soil].name}
                          </span>
                        </div>
                        {nextSpec ? (
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              disabled={busy || !canCoins}
                              onClick={() =>
                                onDispatch({
                                  type: 'upgrade-soil',
                                  plotIndex: plot.index,
                                  currency: 'coins',
                                })
                              }
                              className="rounded bg-[#65a30d] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#4d7c0f] disabled:opacity-40"
                            >
                              {nextSpec.upgradeCost.toLocaleString()}c
                            </button>
                            <button
                              type="button"
                              disabled={busy || !canVouchers}
                              onClick={() =>
                                onDispatch({
                                  type: 'upgrade-soil',
                                  plotIndex: plot.index,
                                  currency: 'vouchers',
                                })
                              }
                              className="rounded bg-[#4338ca] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#3730a3] disabled:opacity-40"
                            >
                              {nextSpec.voucherCost} V
                            </button>
                          </div>
                        ) : (
                          <span className="font-extrabold text-[#b45309]">MAX</span>
                        )}
                      </div>
                    )
                  })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export { FarmSoilModal }
