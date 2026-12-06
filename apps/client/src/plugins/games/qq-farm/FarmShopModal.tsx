import clsx from 'clsx'
import { X } from 'lucide-react'
import { useState } from 'react'
import { FARM_ASSET_URLS, matureCropUrl } from './assets.manifest.ts'
import {
  CROP_CATALOG,
  CROP_IDS,
  SHOP_ITEM_CATALOG,
  SHOP_ITEM_IDS,
  SOIL_CATALOG,
} from './catalog.ts'
import { GUARD_DOG_CONFIG, T3_TIME_CONFIG } from './constants.ts'
import { formatDurationShort } from './growth.helper.ts'
import type { CropId, FarmAction, PlayerFarm } from './types.ts'

interface FarmShopModalProps {
  myFarm: PlayerFarm | undefined
  busy: boolean
  onDispatch: (action: FarmAction) => void
  onSelectSeed: (cropId: CropId) => void
  onClose: () => void
}

const FarmShopModal = ({ myFarm, busy, onDispatch, onSelectSeed, onClose }: FarmShopModalProps) => {
  const [tab, setTab] = useState<'seeds' | 'items'>('seeds')
  const level = myFarm?.level ?? 1
  const coins = myFarm?.coins ?? 0
  const vouchers = myFarm?.vouchers ?? 0
  const dogBreed = myFarm?.dog.breed ?? 'none'

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border-2 border-[#c69755] bg-[#fff7e2] text-[#452b11] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#e5c994] bg-[#784f26] px-5 py-3 text-[#fff9e8]">
          <div className="flex items-center gap-2.5">
            <img
              src={FARM_ASSET_URLS['icon-shop']}
              alt="Market"
              className="h-7 w-7 object-contain"
            />
            <h2 className="text-lg font-extrabold">Farm Market & T3 Voucher Shop</h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 rounded-full bg-[#4f3216] px-2.5 py-1 text-xs font-bold text-[#fde68a]">
              <img src={FARM_ASSET_URLS.coin} alt="Coins" className="h-4 w-4 object-contain" />
              {coins.toLocaleString()}
            </span>
            <span className="flex items-center gap-1 rounded-full bg-[#312e81] px-2.5 py-1 text-xs font-bold text-[#e0e7ff]">
              <img
                src={FARM_ASSET_URLS['icon-voucher']}
                alt="Vouchers"
                className="h-4 w-4 object-contain"
              />
              {vouchers.toLocaleString()}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[#5b3b1b] p-1.5 text-[#fff6dc] hover:bg-[#472d13]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-[#e5c994] bg-[#f8e7bf] px-5 py-2">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('seeds')}
              className={clsx(
                'rounded-xl px-4 py-1.5 text-xs font-bold transition',
                tab === 'seeds'
                  ? 'bg-[#784f26] text-[#fff9e8]'
                  : 'bg-[#fff7e2] text-[#5c3d1e] hover:bg-[#fdecc4]',
              )}
            >
              Crop Seeds (8)
            </button>
            <button
              type="button"
              onClick={() => setTab('items')}
              className={clsx(
                'rounded-xl px-4 py-1.5 text-xs font-bold transition',
                tab === 'items'
                  ? 'bg-[#4338ca] text-[#eef2ff]'
                  : 'bg-[#fff7e2] text-[#5c3d1e] hover:bg-[#fdecc4]',
              )}
            >
              Fertilizer & Guard Dogs
            </button>
          </div>
          <span className="hidden text-[11px] font-semibold text-[#4338ca] sm:inline">
            Earn {T3_TIME_CONFIG.vouchersPerHour} T3 Vouchers / hr online
          </span>
        </div>

        <div className="overflow-y-auto p-4">
          {tab === 'seeds' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CROP_IDS.map((cropId) => {
                const crop = CROP_CATALOG[cropId]
                const locked = level < crop.unlockLevel
                const owned = myFarm?.seeds[cropId] ?? 0
                const soilSpec = SOIL_CATALOG[crop.minSoil]
                const timeLabel =
                  crop.seasons > 1
                    ? `${formatDurationShort(crop.growthSeconds * 1000)} + ${formatDurationShort(crop.reMatureSeconds * 1000)}`
                    : formatDurationShort(crop.growthSeconds * 1000)

                return (
                  <div
                    key={cropId}
                    className={clsx(
                      'flex flex-col justify-between rounded-2xl border p-3 transition',
                      locked
                        ? 'border-[#d6c29b] bg-[#f4e8cd]/60 opacity-75'
                        : 'border-[#dfb878] bg-[#fffdf6] shadow-xs',
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <img
                        src={matureCropUrl(cropId)}
                        alt={crop.name}
                        className="h-14 w-14 shrink-0 object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-sm font-extrabold">{crop.name}</span>
                          <span className="rounded bg-[#f1dcad] px-1.5 py-0.5 text-[10px] font-bold">
                            Bag: {owned}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#7a5b35]">{crop.description}</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-bold">
                          <span className="rounded bg-[#eef6e2] px-1.5 py-0.5 text-[#365314]">
                            {timeLabel}
                          </span>
                          {crop.seasons > 1 && (
                            <span className="rounded bg-[#ede9fe] px-1.5 py-0.5 text-[#5b21b6]">
                              {crop.seasons} Seasons
                            </span>
                          )}
                          <span className="rounded bg-[#fef3c7] px-1.5 py-0.5 text-[#92400e]">
                            {crop.baseYield}/s · {crop.sellPrice}c · {crop.harvestXp} XP
                          </span>
                          <span
                            className="rounded px-1.5 py-0.5 text-white"
                            style={{ backgroundColor: soilSpec.badgeColor }}
                          >
                            {soilSpec.name}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#efe0be] pt-2">
                      {locked ? (
                        <span className="text-xs font-bold text-[#9a3412]">
                          Unlocks at Farm Lv.{crop.unlockLevel}
                        </span>
                      ) : (
                        <>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={busy || coins < crop.seedCost}
                              onClick={() => onDispatch({ type: 'buy-seed', cropId, quantity: 1 })}
                              className="rounded-lg bg-[#65a30d] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#4d7c0f] disabled:opacity-45"
                            >
                              Buy 1 ({crop.seedCost}c)
                            </button>
                            <button
                              type="button"
                              disabled={busy || coins < crop.seedCost * 5}
                              onClick={() => onDispatch({ type: 'buy-seed', cropId, quantity: 5 })}
                              className="rounded-lg bg-[#ca8a04] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#a16207] disabled:opacity-45"
                            >
                              ×5
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSeed(cropId)
                              onClose()
                            }}
                            className="rounded-lg border border-[#c69755] bg-[#fff3d1] px-2.5 py-1 text-xs font-bold text-[#4b3113] hover:bg-[#fde68a]"
                          >
                            Plant
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col justify-between gap-2.5 rounded-2xl border-2 border-[#d99b1e] bg-[#fffbeb] p-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={FARM_ASSET_URLS['dog-awake']}
                      alt="Farm Shiba"
                      className="h-14 w-14 shrink-0 object-contain"
                    />
                    <div>
                      <h3 className="text-sm font-extrabold">Farm Shiba (40% Catch)</h3>
                      <p className="text-[11px] text-[#755733]">
                        Classic farm guard dog. Catches 40% of thieves & recovers up to 25 coins.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {dogBreed !== 'none' ? (
                      <span className="rounded-lg bg-[#dcfce7] px-2.5 py-1 text-xs font-bold text-[#166534]">
                        {dogBreed === 'shiba' ? 'Active Breed' : 'Upgraded to Spotted'}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={
                            busy ||
                            level < GUARD_DOG_CONFIG.shibaUnlockLevel ||
                            coins < GUARD_DOG_CONFIG.shibaCoinCost
                          }
                          onClick={() =>
                            onDispatch({ type: 'adopt-dog', breed: 'shiba', currency: 'coins' })
                          }
                          className="rounded-lg bg-[#b45309] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#92400e] disabled:opacity-45"
                        >
                          Lv.{GUARD_DOG_CONFIG.shibaUnlockLevel} · {GUARD_DOG_CONFIG.shibaCoinCost}c
                        </button>
                        <button
                          type="button"
                          disabled={busy || vouchers < GUARD_DOG_CONFIG.shibaVoucherCost}
                          onClick={() =>
                            onDispatch({ type: 'adopt-dog', breed: 'shiba', currency: 'vouchers' })
                          }
                          className="rounded-lg bg-[#4338ca] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#3730a3] disabled:opacity-45"
                        >
                          {GUARD_DOG_CONFIG.shibaVoucherCost} Vouchers
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-2.5 rounded-2xl border-2 border-[#6366f1] bg-[#eef2ff] p-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={FARM_ASSET_URLS['dog-spotted-awake']}
                      alt="Spotted Guard Dog"
                      className="h-14 w-14 shrink-0 object-contain"
                    />
                    <div>
                      <h3 className="text-sm font-extrabold text-[#1e1b4b]">
                        Spotted Dog (50% Catch)
                      </h3>
                      <p className="text-[11px] text-[#4338ca]">
                        Classic max-tier guard dog! 50% catch rate, unlocks at any level with T3
                        Vouchers.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {dogBreed === 'spotted' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDispatch({ type: 'feed-dog' })}
                        className="rounded-lg bg-[#15803d] px-3 py-1 text-xs font-bold text-white hover:bg-[#166534] disabled:opacity-50"
                      >
                        Feed Spotted Dog (+12h)
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || vouchers < GUARD_DOG_CONFIG.spottedVoucherCost}
                        onClick={() =>
                          onDispatch({ type: 'adopt-dog', breed: 'spotted', currency: 'vouchers' })
                        }
                        className="rounded-lg bg-[#4338ca] px-3 py-1 text-xs font-bold text-white hover:bg-[#3730a3] disabled:opacity-45"
                      >
                        Adopt ({GUARD_DOG_CONFIG.spottedVoucherCost} Vouchers)
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {SHOP_ITEM_IDS.map((itemId) => {
                const item = SHOP_ITEM_CATALOG[itemId]
                const owned =
                  itemId === 'fertilizer-normal'
                    ? (myFarm?.items.fertilizerNormal ?? 0)
                    : itemId === 'fertilizer-fast'
                      ? (myFarm?.items.fertilizerFast ?? 0)
                      : itemId === 'fertilizer-instant'
                        ? (myFarm?.items.fertilizerInstant ?? 0)
                        : (myFarm?.items.dogFood ?? 0)
                const iconUrl =
                  itemId === 'fertilizer-normal'
                    ? FARM_ASSET_URLS['icon-fertilizer']
                    : itemId === 'fertilizer-fast'
                      ? FARM_ASSET_URLS['icon-fertilizer-fast']
                      : itemId === 'fertilizer-instant'
                        ? FARM_ASSET_URLS['icon-fertilizer-instant']
                        : FARM_ASSET_URLS['icon-dog-food']

                return (
                  <div
                    key={itemId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dfb878] bg-[#fffdf6] p-3"
                  >
                    <div className="flex items-center gap-3">
                      <img src={iconUrl} alt={item.name} className="h-12 w-12 object-contain" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold">{item.name}</span>
                          <span className="rounded bg-[#f1dcad] px-1.5 py-0.5 text-[10px] font-bold">
                            Bag: {owned}
                          </span>
                        </div>
                        <p className="text-xs text-[#7a5b35]">{item.description}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-1.5">
                      {item.coinCost !== null && (
                        <button
                          type="button"
                          disabled={busy || coins < item.coinCost}
                          onClick={() =>
                            onDispatch({
                              type: 'buy-item',
                              itemId,
                              quantity: 1,
                              currency: 'coins',
                            })
                          }
                          className="rounded-lg bg-[#65a30d] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#4d7c0f] disabled:opacity-45"
                        >
                          {item.coinCost}c
                        </button>
                      )}
                      {item.voucherCost !== null && (
                        <>
                          <button
                            type="button"
                            disabled={busy || vouchers < item.voucherCost}
                            onClick={() =>
                              onDispatch({
                                type: 'buy-item',
                                itemId,
                                quantity: 1,
                                currency: 'vouchers',
                              })
                            }
                            className="rounded-lg bg-[#4338ca] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3730a3] disabled:opacity-45"
                          >
                            {item.voucherCost} V
                          </button>
                          <button
                            type="button"
                            disabled={busy || vouchers < item.voucherCost * 5}
                            onClick={() =>
                              onDispatch({
                                type: 'buy-item',
                                itemId,
                                quantity: 5,
                                currency: 'vouchers',
                              })
                            }
                            className="rounded-lg bg-[#6366f1] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#4f46e5] disabled:opacity-45"
                          >
                            ×5
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export { FarmShopModal }
