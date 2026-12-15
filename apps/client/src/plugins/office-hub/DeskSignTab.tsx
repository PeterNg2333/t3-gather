import { useState } from 'react'
import type { DeskSign, DeskSignPresetId, KernelContext, OfficePort } from '@/kernel/sdk.ts'
import { DESK_SIGN_PRESETS, OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { formatDeskSign } from '@/shared/helpers/office.helper.ts'

interface DeskSignTabProps {
  ctx: KernelContext
  office: OfficePort | undefined
  mySign: DeskSign | undefined
}

const DeskSignTab = ({ ctx, office, mySign }: DeskSignTabProps) => {
  const [selectedPreset, setSelectedPreset] = useState<DeskSignPresetId>(
    () => mySign?.presetId ?? 'pr-review',
  )
  const [customLabel, setCustomLabel] = useState(() => mySign?.label ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeFormatted = formatDeskSign(mySign)

  const applySign = async (presetId: DeskSignPresetId, labelText: string) => {
    if (!office) return
    const trimmed = labelText.trim()
    if (presetId === 'custom' && !trimmed) {
      setError('Enter custom text for a Custom desk sign.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      await office.setDeskSign(presetId, trimmed || undefined)
      ctx.host.toast('Desk sign updated.', { tone: 'success' })
    } catch (signError) {
      setError(signError instanceof Error ? signError.message : 'Could not update desk sign.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between rounded-lg border border-[#d6c18d]/30 bg-[#3a2d24] px-3 py-2">
        <span className="text-[11px] text-[#c7b59e]">Active sign</span>
        {activeFormatted ? (
          <span className="text-xs font-semibold text-[#fff7e2]">
            {activeFormatted.emoji} {activeFormatted.text}
          </span>
        ) : (
          <span className="text-xs text-[#a89680]">None</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {DESK_SIGN_PRESETS.map((preset) => {
          const isSelected = selectedPreset === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              disabled={!office || busy}
              aria-pressed={isSelected}
              onClick={() => {
                setSelectedPreset(preset.id)
                setError(null)
                if (preset.id !== 'custom') void applySign(preset.id, '')
              }}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                isSelected
                  ? 'bg-[#fff7e2] text-[#4a3525]'
                  : 'bg-[#3a2d24] text-[#e6d7c3] hover:bg-[#49392e]'
              }`}
            >
              <span aria-hidden>{preset.emoji}</span>
              <span className="truncate">{preset.label}</span>
            </button>
          )
        })}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          void applySign(selectedPreset, customLabel)
        }}
        className="flex flex-col gap-2"
      >
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-[#d6c2a5]">
            Custom text ({customLabel.length}/{OFFICE_LIMITS.deskSignLabelMax})
          </span>
          <input
            type="text"
            value={customLabel}
            maxLength={OFFICE_LIMITS.deskSignLabelMax}
            onChange={(event) => setCustomLabel(event.target.value)}
            placeholder="Reviewing PR #42"
            className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
          />
        </label>

        {error && (
          <p role="alert" className="text-xs text-[#f29b88]">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!office || busy}
            className="flex-1 rounded-lg bg-[#d9823b] px-3 py-2 text-xs font-bold text-[#231912] hover:bg-[#e5934e] disabled:opacity-40"
          >
            Set sign
          </button>
          <button
            type="button"
            disabled={!office || busy || !mySign}
            onClick={() => {
              if (!office) return
              setBusy(true)
              void office
                .clearDeskSign()
                .then(() => {
                  setCustomLabel('')
                  ctx.host.toast('Desk sign cleared.')
                })
                .catch((clearError: unknown) => {
                  ctx.host.toast(
                    clearError instanceof Error ? clearError.message : 'Could not clear sign.',
                    { tone: 'error' },
                  )
                })
                .finally(() => setBusy(false))
            }}
            className="rounded-lg bg-[#42352c] px-3 py-2 text-xs font-semibold text-[#fdf8f0] hover:bg-[#524236] disabled:opacity-40"
          >
            Clear
          </button>
        </div>
      </form>
    </div>
  )
}

export { DeskSignTab }
