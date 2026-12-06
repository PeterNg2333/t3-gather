import clsx from 'clsx'
import { ArrowLeft, BookOpen, LogOut, ShieldAlert, Users } from 'lucide-react'
import { FARM_ASSET_URLS } from './assets.manifest.ts'
import { T3_TIME_CONFIG } from './constants.ts'
import {
  formatDurationShort,
  isDogActive,
  isDogOwned,
  projectT3VoucherProgress,
  xpForNextLevel,
} from './growth.helper.ts'
import type { PlayerFarm } from './types.ts'

interface FarmHudBarProps {
  myFarm: PlayerFarm | undefined
  viewedFarm: PlayerFarm | undefined
  ownerName: string
  isOwnFarm: boolean
  now: number
  statusMessage: string
  statusTone: 'info' | 'success' | 'warning' | 'error'
  busy: boolean
  onReturnHome: () => void
  onClaimVouchers: () => void
  onOpenFriends: () => void
  onOpenLog: () => void
  onOpenShop: () => void
  onFeedDog: () => void
  onExit: () => void
}

const FarmHudBar = ({
  myFarm,
  viewedFarm,
  ownerName,
  isOwnFarm,
  now,
  statusMessage,
  statusTone,
  busy,
  onReturnHome,
  onClaimVouchers,
  onOpenFriends,
  onOpenLog,
  onOpenShop,
  onFeedDog,
  onExit,
}: FarmHudBarProps) => {
  const level = myFarm?.level ?? 1
  const xp = myFarm?.xp ?? 0
  const nextXp = xpForNextLevel(level)
  const xpPct = Math.min(100, Math.round((xp / Math.max(1, nextXp)) * 100))
  const unlockedPlots = viewedFarm ? viewedFarm.plots.filter((plot) => plot.unlocked).length : 0
  const dog = myFarm?.dog
  const dogOwned = dog ? isDogOwned(dog) : false
  const dogGuarding = dog ? isDogActive(dog, now) : false
  const t3Progress = myFarm ? projectT3VoucherProgress(myFarm.t3Time, now) : null

  return (
    <header className="pointer-events-none flex flex-wrap items-start justify-between gap-2 p-3">
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border-2 border-[#c69755] bg-[#fff5dc]/95 px-3 py-2 text-[#442d16] shadow-lg backdrop-blur-xs">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-[#e5be75] bg-[#5b8c3e] text-base font-bold text-[#fffbeb]">
          {ownerName.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-bold">
              {isOwnFarm ? `${ownerName}'s Farm` : `Visiting ${ownerName}`}
            </span>
            <span className="rounded-full bg-[#e6b84c] px-2 py-0.5 text-[11px] font-bold text-[#3d260d]">
              Lv.{viewedFarm?.level ?? level}
            </span>
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] text-[#755733]">
            {isOwnFarm ? (
              <>
                <div className="h-2 w-24 overflow-hidden rounded-full bg-[#dcc599]">
                  <div
                    className="h-full rounded-full bg-[#5ea33a] transition-all"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
                <span>
                  {xp}/{nextXp} XP · {unlockedPlots}/18 plots
                </span>
              </>
            ) : (
              <button
                type="button"
                onClick={onReturnHome}
                className="inline-flex items-center gap-1 rounded-md bg-[#6b8f3c] px-2 py-0.5 font-semibold text-[#fffdf5] hover:bg-[#597a30]"
              >
                <ArrowLeft className="h-3 w-3" />
                Back to My Farm
              </button>
            )}
          </div>
        </div>
      </div>

      <div
        className={clsx(
          'pointer-events-auto hidden max-w-md items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold shadow-md backdrop-blur-xs xl:flex',
          statusTone === 'error'
            ? 'border-red-300 bg-red-950/90 text-red-100'
            : statusTone === 'warning'
              ? 'border-amber-300 bg-amber-950/90 text-amber-100'
              : statusTone === 'success'
                ? 'border-emerald-300 bg-emerald-950/90 text-emerald-100'
                : 'border-[#d6b170] bg-[#3b2814]/90 text-[#fef7df]',
        )}
      >
        <span>{busy ? 'Syncing with farm...' : statusMessage}</span>
      </div>

      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
        <div
          title="Farm Coins"
          className="flex items-center gap-1.5 rounded-xl border-2 border-[#c69755] bg-[#fff5dc]/95 px-2.5 py-1.5 text-sm font-extrabold text-[#4b3113] shadow-lg"
        >
          <img src={FARM_ASSET_URLS.coin} alt="Coins" className="h-5 w-5 object-contain" />
          <span>{(myFarm?.coins ?? 0).toLocaleString()}</span>
        </div>

        <div
          title="T3 Vouchers earned by time spent online in T3 (100/hr)"
          className="flex items-center gap-1.5 rounded-xl border-2 border-[#6366f1] bg-[#eef2ff]/95 px-2.5 py-1.5 text-sm font-extrabold text-[#312e81] shadow-lg"
        >
          <img
            src={FARM_ASSET_URLS['icon-voucher']}
            alt="T3 Vouchers"
            className="h-5 w-5 object-contain"
          />
          <span>{(myFarm?.vouchers ?? 0).toLocaleString()}</span>
        </div>

        {t3Progress && (
          <button
            type="button"
            disabled={busy}
            onClick={onClaimVouchers}
            title={`T3 Online Reward: ${T3_TIME_CONFIG.vouchersPerHour} Vouchers/hr (${t3Progress.dailyRemaining} remaining today)`}
            className={clsx(
              'flex items-center gap-1.5 rounded-xl border-2 px-2.5 py-1 text-left text-[11px] font-bold shadow-lg transition',
              t3Progress.pendingVouchers > 0
                ? 'border-[#818cf8] bg-[#4338ca] text-[#eef2ff] hover:bg-[#3730a3]'
                : 'border-[#a5b4fc] bg-[#eef2ff]/95 text-[#312e81] hover:bg-[#e0e7ff]',
            )}
          >
            <img
              src={FARM_ASSET_URLS['icon-t3-clock']}
              alt="T3 Online Reward"
              className="h-5 w-5 shrink-0 object-contain"
            />
            <div className="leading-tight">
              <div>
                {t3Progress.pendingVouchers > 0
                  ? `Claim +${t3Progress.pendingVouchers} V`
                  : t3Progress.dailyRemaining <= 0
                    ? 'Daily Cap'
                    : `+1V in ${formatDurationShort(t3Progress.nextVoucherInMs)}`}
              </div>
              <div className="mt-0.5 h-1 w-16 overflow-hidden rounded-full bg-black/20">
                <div
                  className="h-full rounded-full bg-[#fbbf24] transition-all"
                  style={{ width: `${Math.round(t3Progress.progressRatio * 100)}%` }}
                />
              </div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => (dogOwned ? onFeedDog() : onOpenShop())}
          title={
            dogOwned
              ? dogGuarding
                ? `Guard Dog active (${formatDurationShort((dog?.fedUntil ?? 0) - now)})`
                : 'Click to feed Guard Dog'
              : 'Adopt a Guard Dog in Market'
          }
          className={clsx(
            'flex items-center gap-1 rounded-xl border-2 px-2.5 py-1.5 text-xs font-bold shadow-lg transition',
            dogGuarding
              ? 'border-[#6cb553] bg-[#ecfdf5]/95 text-[#14532d]'
              : 'border-[#c69755] bg-[#fff5dc]/95 text-[#5c3d1e] hover:bg-[#fdecc4]',
          )}
        >
          <ShieldAlert className="h-4 w-4" />
          <span className="hidden md:inline">
            {dogOwned
              ? dogGuarding
                ? `${dog?.breed === 'spotted' ? 'Spotted' : 'Shiba'} ${formatDurationShort((dog?.fedUntil ?? 0) - now)}`
                : 'Feed Dog'
              : 'No Dog'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenLog}
          title="Farm Activity Log"
          className="flex items-center gap-1 rounded-xl border-2 border-[#c69755] bg-[#fff5dc]/95 px-2.5 py-1.5 text-xs font-bold text-[#4b3113] shadow-lg hover:bg-[#fdecc4]"
        >
          <BookOpen className="h-4 w-4" />
          <span className="hidden md:inline">Log</span>
        </button>

        <button
          type="button"
          onClick={onOpenFriends}
          title="Teammates"
          className="flex items-center gap-1 rounded-xl border-2 border-[#c69755] bg-[#fff5dc]/95 px-2.5 py-1.5 text-xs font-bold text-[#4b3113] shadow-lg hover:bg-[#fdecc4]"
        >
          <Users className="h-4 w-4" />
          <span className="hidden md:inline">Friends</span>
        </button>

        <button
          type="button"
          onClick={onExit}
          title="Exit QQ Farm"
          className="flex items-center gap-1 rounded-xl border-2 border-[#b46a55] bg-[#7c2d12]/95 px-2.5 py-1.5 text-xs font-bold text-[#fff7ed] shadow-lg hover:bg-[#9a3412]"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden md:inline">Exit</span>
        </button>
      </div>
    </header>
  )
}

export { FarmHudBar }
