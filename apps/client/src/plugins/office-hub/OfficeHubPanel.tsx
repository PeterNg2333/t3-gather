import { Bell, Dices, Footprints, Signpost } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import type { KernelContext } from '@/kernel/sdk.ts'
import type { OfficeHubTab } from './constants.ts'
import { DeskSignTab } from './DeskSignTab.tsx'
import { FootVoteTab } from './FootVoteTab.tsx'
import type { OfficeHubService } from './office-hub.service.ts'
import { RouletteTab } from './RouletteTab.tsx'
import { ShipItBellTab } from './ShipItBellTab.tsx'

interface OfficeHubPanelProps {
  ctx: KernelContext
  service: OfficeHubService
}

const TAB_ITEMS: readonly { id: OfficeHubTab; label: string; icon: typeof Footprints }[] = [
  { id: 'vote', label: 'Foot Vote', icon: Footprints },
  { id: 'roulette', label: 'Roulette', icon: Dices },
  { id: 'sign', label: 'Desk Sign', icon: Signpost },
  { id: 'bell', label: 'Bell', icon: Bell },
]

const OfficeHubPanel = ({ ctx, service }: OfficeHubPanelProps) => {
  const state = useSyncExternalStore(service.subscribe, service.get, service.get)
  const session = useSyncExternalStore(ctx.session.subscribe, ctx.session.get, ctx.session.get)
  const team = useSyncExternalStore(ctx.team.subscribe, ctx.team.get, ctx.team.get)
  const hostState = useSyncExternalStore(ctx.host.subscribe, ctx.host.getState, ctx.host.getState)
  const office = session?.office
  const meUid = session?.me.uid ?? null
  const mySign = meUid ? state.office.deskSigns[meUid] : undefined
  const hasTomatoKingdom = Boolean(hostState.games['tomato-kingdom'])

  return (
    <section
      aria-label="Office Hub"
      className="flex h-full min-h-0 flex-col bg-(--surface) text-(--text)"
    >
      <div
        role="tablist"
        aria-label="Office Hub sections"
        className="grid shrink-0 grid-cols-4 gap-1 border-b border-[#f5e6cc]/12 p-2"
      >
        {TAB_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = state.activeTab === id
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => service.setTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition ${
                active
                  ? 'bg-[#fff7e2] text-[#4a3525]'
                  : 'text-[#d6c2a5] hover:bg-[#3a2d24] hover:text-[#fdf8f0]'
              }`}
            >
              <Icon size={14} aria-hidden />
              <span className="truncate">{label}</span>
            </button>
          )
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {hasTomatoKingdom && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#e3cba0]/25 bg-[#3a2d24] px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#fdf8f0]">🍅 Tomato Kingdom</p>
              <p className="text-[11px] text-[#cbb697]">Co-working Pomodoro forest clearing</p>
            </div>
            <button
              type="button"
              onClick={() => service.enterTomatoKingdom()}
              className="shrink-0 rounded-lg bg-[#c95a38] px-2.5 py-1.5 text-xs font-semibold text-[#fffaf2] transition hover:bg-[#b54d2d]"
            >
              Enter
            </button>
          </div>
        )}

        {!office && (
          <p className="mb-3 rounded-lg bg-white/10 px-3 py-2 text-xs opacity-80">
            Connect to an office session to interact with live Office Hub features.
          </p>
        )}

        {state.activeTab === 'vote' && (
          <FootVoteTab
            ctx={ctx}
            service={service}
            office={office}
            lunchPlaces={state.office.lunchPlaces}
            footVote={state.footVote}
            meUid={meUid}
            poll={state.office.poll}
          />
        )}
        {state.activeTab === 'roulette' && (
          <RouletteTab
            ctx={ctx}
            service={service}
            office={office}
            team={team}
            lunchPlaces={state.office.lunchPlaces}
            roulette={state.office.roulette}
            lunchDistrict={state.lunchDistrict}
            muted={state.muted}
          />
        )}
        {state.activeTab === 'sign' && <DeskSignTab ctx={ctx} office={office} mySign={mySign} />}
        {state.activeTab === 'bell' && (
          <ShipItBellTab
            ctx={ctx}
            service={service}
            office={office}
            team={team}
            bell={state.office.bell}
            bellClaps={state.office.bellClaps}
            muted={state.muted}
          />
        )}
      </div>
    </section>
  )
}

export { OfficeHubPanel }
