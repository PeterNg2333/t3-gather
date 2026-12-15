import { Plus } from 'lucide-react'
import { useState } from 'react'
import type { KernelContext, LunchCategory, OfficePort } from '@/kernel/sdk.ts'
import { LUNCH_CATEGORIES, OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { isSafeExternalUrl, parseRestaurantFromUrl } from '@/shared/helpers/office.helper.ts'
import { LUNCH_CATEGORY_LABELS } from './constants.ts'

interface LunchPocketFormProps {
  ctx: KernelContext
  office: OfficePort | undefined
  busy: boolean
  onBusyChange: (busy: boolean) => void
}

const LunchPocketForm = ({ ctx, office, busy, onBusyChange }: LunchPocketFormProps) => {
  const [pasteUrl, setPasteUrl] = useState('')
  const [placeName, setPlaceName] = useState('')
  const [placeCategory, setPlaceCategory] = useState<LunchCategory>('noodles')
  const [openRiceUrl, setOpenRiceUrl] = useState('')
  const [mapsUrl, setMapsUrl] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (!office) return
        const cleanName = placeName.trim()
        const cleanOpenRice = openRiceUrl.trim()
        const cleanMaps = mapsUrl.trim()
        if (!cleanName) {
          setFormError('Enter a restaurant name or paste an OpenRice / Google Maps URL.')
          return
        }
        if (cleanOpenRice && !isSafeExternalUrl(cleanOpenRice, 'openrice')) {
          setFormError('OpenRice URL must be an HTTPS openrice.com link.')
          return
        }
        if (cleanMaps && !isSafeExternalUrl(cleanMaps, 'maps')) {
          setFormError('Google Maps URL must be an HTTPS google.com/maps or maps.app.goo.gl link.')
          return
        }
        setFormError(null)
        onBusyChange(true)
        void office
          .saveLunchPlace({
            name: cleanName,
            category: placeCategory,
            ...(cleanOpenRice ? { openRiceUrl: cleanOpenRice } : {}),
            ...(cleanMaps ? { mapsUrl: cleanMaps } : {}),
          })
          .then(() => {
            setPasteUrl('')
            setPlaceName('')
            setOpenRiceUrl('')
            setMapsUrl('')
            ctx.host.toast(`Added ${cleanName} to Lunch List.`, { tone: 'success' })
          })
          .catch((saveError: unknown) => {
            setFormError(saveError instanceof Error ? saveError.message : 'Could not save place.')
          })
          .finally(() => onBusyChange(false))
      }}
      className="flex flex-col gap-2 border-t border-[#f5e6cc]/12 pt-3"
    >
      <span className="text-xs font-semibold text-[#f2e5d2]">Add restaurant</span>
      <input
        type="url"
        value={pasteUrl}
        onChange={(event) => {
          const raw = event.target.value
          setPasteUrl(raw)
          const parsed = parseRestaurantFromUrl(raw)
          if (parsed.openRiceUrl) setOpenRiceUrl(parsed.openRiceUrl)
          if (parsed.mapsUrl) setMapsUrl(parsed.mapsUrl)
          if (parsed.name && !placeName.trim()) setPlaceName(parsed.name)
        }}
        placeholder="Paste OpenRice or Google Maps URL"
        aria-label="Paste OpenRice or Google Maps URL"
        className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="text"
          value={placeName}
          maxLength={OFFICE_LIMITS.placeNameMax}
          onChange={(event) => setPlaceName(event.target.value)}
          placeholder="Restaurant name"
          aria-label="Restaurant name"
          className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872] sm:col-span-2"
        />
        <select
          value={placeCategory}
          aria-label="Category"
          onChange={(event) => setPlaceCategory(event.target.value as LunchCategory)}
          className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] outline-none focus-visible:border-[#e9b872]"
        >
          {LUNCH_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {LUNCH_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <input
          type="url"
          value={openRiceUrl}
          maxLength={OFFICE_LIMITS.urlMax}
          onChange={(event) => setOpenRiceUrl(event.target.value)}
          placeholder="OpenRice URL (optional)"
          aria-label="OpenRice URL"
          className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
        />
        <input
          type="url"
          value={mapsUrl}
          maxLength={OFFICE_LIMITS.urlMax}
          onChange={(event) => setMapsUrl(event.target.value)}
          placeholder="Google Maps URL (optional)"
          aria-label="Google Maps URL"
          className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
        />
      </div>
      {formError && (
        <p role="alert" className="text-xs text-[#f29b88]">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={!office || busy}
        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#42352c] px-3 py-1.5 text-xs font-semibold text-[#fdf8f0] hover:bg-[#524236] disabled:opacity-40"
      >
        <Plus size={13} aria-hidden />
        Save restaurant
      </button>
    </form>
  )
}

export { LunchPocketForm }
