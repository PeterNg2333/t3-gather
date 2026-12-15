import { Dices } from 'lucide-react'
import { useState } from 'react'
import type { KernelContext, OfficePort, Teammate } from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'

interface TeamPickerSectionProps {
  ctx: KernelContext
  office: OfficePort | undefined
  team: readonly Teammate[]
  busy: boolean
  onBusyChange: (busy: boolean) => void
}

const TeamPickerSection = ({ ctx, office, team, busy, onBusyChange }: TeamPickerSectionProps) => {
  const [teamOverrides, setTeamOverrides] = useState<Record<string, boolean>>({})
  const defaultOnlineOnly = team.filter((member) => member.online).length >= 2
  const selectedMembers = team.filter((member) => {
    const override = teamOverrides[member.uid]
    if (override !== undefined) return override
    return defaultOnlineOnly ? member.online : true
  })

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[#f2e5d2]">
          Teammates ({selectedMembers.length} selected)
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setTeamOverrides(
                Object.fromEntries(team.map((member) => [member.uid, member.online])),
              )
            }
            className="rounded bg-[#3a2d24] px-2 py-0.5 text-[11px] text-[#f2e5d2] hover:bg-[#49392e]"
          >
            Online
          </button>
          <button
            type="button"
            onClick={() =>
              setTeamOverrides(Object.fromEntries(team.map((member) => [member.uid, true])))
            }
            className="rounded bg-[#3a2d24] px-2 py-0.5 text-[11px] text-[#f2e5d2] hover:bg-[#49392e]"
          >
            All
          </button>
        </div>
      </div>

      {team.length === 0 ? (
        <p className="rounded-lg bg-[#3a2d24] px-3 py-2 text-xs text-[#d6c2a5]">
          No teammates loaded yet.
        </p>
      ) : (
        <ul className="flex max-h-44 flex-col gap-1 overflow-y-auto pr-0.5">
          {team.map((member) => {
            const checked = selectedMembers.some((candidate) => candidate.uid === member.uid)
            return (
              <li
                key={member.uid}
                className="flex items-center justify-between rounded-lg bg-[#3a2d24] px-2.5 py-1.5 text-xs"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setTeamOverrides((current) => ({ ...current, [member.uid]: !checked }))
                    }
                    className="accent-[#d9823b]"
                  />
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      member.online ? 'bg-[#74b572]' : 'bg-[#8a7968]'
                    }`}
                  />
                  <span className="truncate font-medium">
                    {member.displayName}
                    {member.isSelf ? ' (you)' : ''}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      )}

      <button
        type="button"
        disabled={!office || busy || selectedMembers.length < OFFICE_LIMITS.rouletteMinItems}
        onClick={() => {
          if (!office) return
          const candidates = selectedMembers.slice(0, OFFICE_LIMITS.rouletteMaxItems)
          if (candidates.length < OFFICE_LIMITS.rouletteMinItems) {
            ctx.host.toast('Select at least 2 teammates to spin.', { tone: 'warning' })
            return
          }
          onBusyChange(true)
          void office
            .spinRoulette({
              mode: 'team',
              items: candidates.map((member) => ({
                id: member.uid,
                label: member.displayName.slice(0, OFFICE_LIMITS.rouletteLabelMax),
                uid: member.uid,
              })),
            })
            .catch((spinError: unknown) => {
              ctx.host.toast(
                spinError instanceof Error ? spinError.message : 'Could not spin wheel.',
                { tone: 'error' },
              )
            })
            .finally(() => onBusyChange(false))
        }}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#d9823b] px-3 py-2 text-xs font-bold text-[#231912] hover:bg-[#e5934e] disabled:opacity-40"
      >
        <Dices size={14} aria-hidden />
        Spin Team Wheel ({Math.min(selectedMembers.length, OFFICE_LIMITS.rouletteMaxItems)})
      </button>
    </div>
  )
}

export { TeamPickerSection }
