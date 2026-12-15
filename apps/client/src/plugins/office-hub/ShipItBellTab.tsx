import { Bell, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import type { BellClap, KernelContext, OfficeBell, OfficePort, Teammate } from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import {
  computeBellClapTotal,
  formatRelativeTime,
  resolveTeammateName,
} from './office-hub.helper.ts'
import { useOfficeTicker } from './office-hub.hooks.ts'
import type { OfficeHubService } from './office-hub.service.ts'

interface ShipItBellTabProps {
  ctx: KernelContext
  service: OfficeHubService
  office: OfficePort | undefined
  team: readonly Teammate[]
  bell: OfficeBell | null
  bellClaps: Readonly<Record<string, BellClap>>
  muted: boolean
}

const ShipItBellTab = ({
  ctx,
  service,
  office,
  team,
  bell,
  bellClaps,
  muted,
}: ShipItBellTabProps) => {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const now = useOfficeTicker(Boolean(bell), () => service.now(), 1000)

  const cooldownMs = bell ? Math.max(0, bell.rungAt + OFFICE_LIMITS.bellCooldownMs - now) : 0
  const cooldownSec = Math.ceil(cooldownMs / 1000)
  const clapTotal = computeBellClapTotal(bell, bellClaps)

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between rounded-lg bg-[#3a2d24] px-3 py-2">
        <span className="text-xs text-[#e6d7c3]">Bell sound</span>
        <button
          type="button"
          aria-pressed={muted}
          onClick={() => service.setMuted(!muted)}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#4c3c30] px-2.5 py-1 text-xs font-medium text-[#fdf8f0] hover:bg-[#5c493b]"
        >
          {muted ? <VolumeX size={13} aria-hidden /> : <Volume2 size={13} aria-hidden />}
          {muted ? 'Muted' : 'On'}
        </button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!office || cooldownMs > 0) return
          setBusy(true)
          void office
            .ringBell(note.trim())
            .then((rang) => {
              if (rang) {
                setNote('')
                ctx.host.toast('Ship-It Bell rung!', { tone: 'success' })
                return
              }
              ctx.host.toast('Bell is cooling down.', { tone: 'warning' })
            })
            .catch((ringError: unknown) => {
              ctx.host.toast(
                ringError instanceof Error ? ringError.message : 'Could not ring bell.',
                { tone: 'error' },
              )
            })
            .finally(() => setBusy(false))
        }}
        className="flex flex-col gap-2"
      >
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-[#d6c2a5]">
            Note ({note.length}/{OFFICE_LIMITS.bellMessageMax})
          </span>
          <input
            type="text"
            value={note}
            maxLength={OFFICE_LIMITS.bellMessageMax}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Shipped v2.4 to prod"
            className="rounded-lg border border-[#f5e6cc]/15 bg-[#3a2d24] px-2.5 py-1.5 text-xs text-[#fdf8f0] placeholder:text-[#c7b59e]/60 outline-none focus-visible:border-[#e9b872]"
          />
        </label>

        <button
          type="submit"
          disabled={!office || busy || cooldownMs > 0}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#c95a38] px-3 py-2 text-xs font-bold text-[#fffaf0] hover:bg-[#b54c2c] disabled:opacity-45"
        >
          <Bell size={14} aria-hidden />
          {cooldownMs > 0 ? `Cooldown (${cooldownSec}s)` : 'Ring Ship-It Bell'}
        </button>
      </form>

      {bell && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#d6c18d] bg-[#fff7e2] p-3 text-[#4a3525]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#8c5a2b]">
              🔔 {resolveTeammateName(team, bell.ringerUid)}
            </span>
            <span className="text-[11px] text-[#7c644b]">
              {formatRelativeTime(bell.rungAt, now)}
            </span>
          </div>
          <p className="text-xs font-medium">{bell.message || 'Shipped!'}</p>
          <button
            type="button"
            disabled={!office}
            onClick={() => {
              if (!office) return
              void office.clapBell(bell.id).catch((clapError: unknown) => {
                ctx.host.toast(
                  clapError instanceof Error ? clapError.message : 'Could not send clap.',
                  { tone: 'error' },
                )
              })
            }}
            className="self-start rounded-lg bg-[#e07a3d] px-3 py-1 text-xs font-bold text-[#fffaf0] hover:bg-[#cc692e] disabled:opacity-40"
          >
            👏 Clap ({clapTotal})
          </button>
        </div>
      )}
    </div>
  )
}

export { ShipItBellTab }
