import { Dices, Shuffle, Users, UtensilsCrossed } from 'lucide-react'
import { useState } from 'react'
import type {
  KernelContext,
  LunchCategory,
  LunchPlace,
  OfficePort,
  OfficeRoulette,
  RouletteMode,
  Teammate,
} from '@/kernel/sdk.ts'
import { LUNCH_CATEGORIES, OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { LUNCH_CATEGORY_LABELS, OFFICE_HUB_CONFIG } from './constants.ts'
import { LunchPocketForm } from './LunchPocketForm.tsx'
import { LunchPocketList } from './LunchPocketList.tsx'
import { pickRandomItems } from './office-hub.helper.ts'
import type { OfficeHubService } from './office-hub.service.ts'
import { RouletteWheel } from './RouletteWheel.tsx'
import { TeamPickerSection } from './TeamPickerSection.tsx'

interface RouletteTabProps {
  ctx: KernelContext
  service: OfficeHubService
  office: OfficePort | undefined
  team: readonly Teammate[]
  lunchPlaces: readonly LunchPlace[]
  roulette: OfficeRoulette | null
  lunchDistrict: string
  muted: boolean
}

const LunchRouletteSection = ({
  ctx,
  service,
  office,
  lunchPlaces,
  lunchDistrict,
  busy,
  onBusyChange,
}: {
  ctx: KernelContext
  service: OfficeHubService
  office: OfficePort | undefined
  lunchPlaces: readonly LunchPlace[]
  lunchDistrict: string
  busy: boolean
  onBusyChange: (busy: boolean) => void
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | LunchCategory>('all')
  const [selectedPlaceIds, setSelectedPlaceIds] = useState<string[]>([])

  const filteredPlaces =
    categoryFilter === 'all'
      ? lunchPlaces
      : lunchPlaces.filter((place) => place.category === categoryFilter)
  const validSelectedIds = selectedPlaceIds.filter((id) =>
    lunchPlaces.some((place) => place.id === id),
  )

  const spinLunch = (places: readonly LunchPlace[]) => {
    if (!office) return
    if (places.length < OFFICE_LIMITS.rouletteMinItems) {
      ctx.host.toast('Pick or add at least 2 lunch places to spin.', { tone: 'warning' })
      return
    }
    onBusyChange(true)
    void office
      .spinRoulette({
        mode: 'lunch',
        items: places.slice(0, OFFICE_LIMITS.rouletteMaxItems).map((place) => ({
          id: place.id,
          label: place.name.slice(0, OFFICE_LIMITS.rouletteLabelMax),
          ...(place.openRiceUrl ? { openRiceUrl: place.openRiceUrl } : {}),
          ...(place.mapsUrl ? { mapsUrl: place.mapsUrl } : {}),
        })),
      })
      .catch((spinError: unknown) => {
        ctx.host.toast(spinError instanceof Error ? spinError.message : 'Could not spin wheel.', {
          tone: 'error',
        })
      })
      .finally(() => onBusyChange(false))
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-xs">
        <span className="font-medium text-[#d6c2a5]">Search area (Google Maps)</span>
        <input
          type="text"
          value={lunchDistrict}
          maxLength={48}
          onChange={(event) => service.setLunchDistrict(event.target.value)}
          placeholder={OFFICE_HUB_CONFIG.defaultLunchDistrict}
          className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
        />
      </label>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={!office || busy || filteredPlaces.length < 2}
          onClick={() =>
            spinLunch(pickRandomItems(filteredPlaces, OFFICE_HUB_CONFIG.rouletteRandomBatchSize))
          }
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#d9823b] px-3 py-2 text-xs font-bold text-[#231912] hover:bg-[#e5934e] disabled:opacity-40"
        >
          <Shuffle size={13} aria-hidden />
          Spin 6 Random
        </button>
        <button
          type="button"
          disabled={
            !office ||
            busy ||
            validSelectedIds.length < OFFICE_LIMITS.rouletteMinItems ||
            validSelectedIds.length > OFFICE_LIMITS.rouletteMaxItems
          }
          onClick={() =>
            spinLunch(lunchPlaces.filter((place) => validSelectedIds.includes(place.id)))
          }
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#42352c] px-3 py-2 text-xs font-semibold text-[#fdf8f0] hover:bg-[#524236] disabled:opacity-40"
        >
          <Dices size={13} aria-hidden />
          Spin Selected ({validSelectedIds.length})
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        {(['all', ...LUNCH_CATEGORIES] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={categoryFilter === cat}
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-md px-2 py-1 text-[11px] font-medium ${
              categoryFilter === cat
                ? 'bg-[#fff7e2] text-[#4a3525]'
                : 'bg-[#3a2d24] text-[#e6d7c3] hover:bg-[#49392e]'
            }`}
          >
            {LUNCH_CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>
      <LunchPocketList
        ctx={ctx}
        office={office}
        lunchPlaces={lunchPlaces}
        filteredPlaces={filteredPlaces}
        validSelectedIds={validSelectedIds}
        lunchDistrict={lunchDistrict}
        busy={busy}
        onBusyChange={onBusyChange}
        onTogglePlace={(placeId) =>
          setSelectedPlaceIds((current) => {
            if (current.includes(placeId)) return current.filter((id) => id !== placeId)
            if (current.length >= OFFICE_LIMITS.rouletteMaxItems) return current
            return [...current, placeId]
          })
        }
        onRemovedPlace={(placeId) =>
          setSelectedPlaceIds((current) => current.filter((id) => id !== placeId))
        }
      />
      <LunchPocketForm ctx={ctx} office={office} busy={busy} onBusyChange={onBusyChange} />
    </div>
  )
}

const RouletteTab = ({
  ctx,
  service,
  office,
  team,
  lunchPlaces,
  roulette,
  lunchDistrict,
  muted,
}: RouletteTabProps) => {
  const [mode, setMode] = useState<RouletteMode>('lunch')
  const [busy, setBusy] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#3a2d24] p-1">
        <button
          type="button"
          aria-pressed={mode === 'lunch'}
          onClick={() => setMode('lunch')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
            mode === 'lunch' ? 'bg-[#fff7e2] text-[#4a3525]' : 'text-[#e6d7c3] hover:bg-[#49392e]'
          }`}
        >
          <UtensilsCrossed size={13} aria-hidden />
          Lunch
        </button>
        <button
          type="button"
          aria-pressed={mode === 'team'}
          onClick={() => setMode('team')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
            mode === 'team' ? 'bg-[#fff7e2] text-[#4a3525]' : 'text-[#e6d7c3] hover:bg-[#49392e]'
          }`}
        >
          <Users size={13} aria-hidden />
          Team Picker
        </button>
      </div>

      <RouletteWheel
        spin={roulette}
        district={lunchDistrict}
        muted={muted}
        now={() => service.now()}
      />

      {mode === 'lunch' ? (
        <LunchRouletteSection
          ctx={ctx}
          service={service}
          office={office}
          lunchPlaces={lunchPlaces}
          lunchDistrict={lunchDistrict}
          busy={busy}
          onBusyChange={setBusy}
        />
      ) : (
        <TeamPickerSection
          ctx={ctx}
          office={office}
          team={team}
          busy={busy}
          onBusyChange={setBusy}
        />
      )}
    </div>
  )
}

export { RouletteTab }
