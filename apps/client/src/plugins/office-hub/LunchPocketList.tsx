import { ExternalLink, MapPin, Plus, Trash2 } from 'lucide-react'
import type { KernelContext, LunchPlace, OfficePort } from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { buildGoogleMapsUrl, buildOpenRiceUrl } from '@/shared/helpers/office.helper.ts'
import { DEFAULT_LUNCH_PLACES } from './constants.ts'

interface LunchPocketListProps {
  ctx: KernelContext
  office: OfficePort | undefined
  lunchPlaces: readonly LunchPlace[]
  filteredPlaces: readonly LunchPlace[]
  validSelectedIds: readonly string[]
  lunchDistrict: string
  busy: boolean
  onBusyChange: (busy: boolean) => void
  onTogglePlace: (placeId: string) => void
  onRemovedPlace: (placeId: string) => void
}

const LunchPocketList = ({
  ctx,
  office,
  lunchPlaces,
  filteredPlaces,
  validSelectedIds,
  lunchDistrict,
  busy,
  onBusyChange,
  onTogglePlace,
  onRemovedPlace,
}: LunchPocketListProps) => {
  const savedNamesLower = new Set(lunchPlaces.map((place) => place.name.trim().toLowerCase()))
  const starterSuggestions = DEFAULT_LUNCH_PLACES.filter(
    (item) => !savedNamesLower.has(item.name.toLowerCase()),
  )

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#f2e5d2]">
            Pocket List ({filteredPlaces.length})
          </span>
          <span className="text-[11px] text-[#c7b59e]">
            Pick {OFFICE_LIMITS.rouletteMinItems}-{OFFICE_LIMITS.rouletteMaxItems}
          </span>
        </div>

        {filteredPlaces.length === 0 ? (
          <p className="rounded-lg bg-[#3a2d24] px-3 py-2 text-xs text-[#d6c2a5]">
            No saved lunch spots yet. Add one below or click a starter.
          </p>
        ) : (
          <ul className="flex max-h-44 flex-col gap-1 overflow-y-auto pr-0.5">
            {filteredPlaces.map((place) => (
              <li
                key={place.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-[#3a2d24] px-2.5 py-1.5 text-xs"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={validSelectedIds.includes(place.id)}
                    onChange={() => onTogglePlace(place.id)}
                    className="accent-[#d9823b]"
                  />
                  <span className="truncate font-medium">{place.name}</span>
                  <span className="shrink-0 rounded bg-[#4c3c30] px-1.5 py-0.5 text-[10px] capitalize text-[#d6c2a5]">
                    {place.category}
                  </span>
                </label>
                <div className="flex shrink-0 items-center gap-1">
                  <a
                    href={buildOpenRiceUrl(place.name, place.openRiceUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${place.name} on OpenRice`}
                    title="OpenRice"
                    className="rounded p-1 text-[#d6c2a5] hover:bg-[#4c3c30] hover:text-[#fff7e2]"
                  >
                    <ExternalLink size={12} aria-hidden />
                  </a>
                  <a
                    href={buildGoogleMapsUrl(place.name, lunchDistrict, place.mapsUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${place.name} on Google Maps`}
                    title="Google Maps"
                    className="rounded p-1 text-[#d6c2a5] hover:bg-[#4c3c30] hover:text-[#fff7e2]"
                  >
                    <MapPin size={12} aria-hidden />
                  </a>
                  <button
                    type="button"
                    aria-label={`Delete ${place.name}`}
                    disabled={!office || busy}
                    onClick={() => {
                      if (!office) return
                      onBusyChange(true)
                      void office
                        .removeLunchPlace(place.id)
                        .then(() => onRemovedPlace(place.id))
                        .catch((removeError: unknown) => {
                          ctx.host.toast(
                            removeError instanceof Error
                              ? removeError.message
                              : 'Could not remove.',
                            { tone: 'error' },
                          )
                        })
                        .finally(() => onBusyChange(false))
                    }}
                    className="rounded p-1 text-[#e89c8a] hover:bg-[#5b362d] disabled:opacity-40"
                  >
                    <Trash2 size={12} aria-hidden />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {starterSuggestions.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-[#c7b59e]">Quick-add starters</span>
          <div className="flex flex-wrap gap-1">
            {starterSuggestions.slice(0, 6).map((starter) => (
              <button
                key={starter.name}
                type="button"
                disabled={!office || busy}
                onClick={() => {
                  if (!office) return
                  onBusyChange(true)
                  void office
                    .saveLunchPlace({ name: starter.name, category: starter.category })
                    .then(() => ctx.host.toast(`Added ${starter.name}.`, { tone: 'success' }))
                    .catch((addError: unknown) => {
                      ctx.host.toast(
                        addError instanceof Error ? addError.message : 'Could not add place.',
                        { tone: 'error' },
                      )
                    })
                    .finally(() => onBusyChange(false))
                }}
                className="inline-flex items-center gap-1 rounded-md bg-[#3a2d24] px-2 py-0.5 text-[11px] text-[#f2e5d2] hover:bg-[#49392e] disabled:opacity-40"
              >
                <Plus size={10} aria-hidden />
                {starter.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

export { LunchPocketList }
