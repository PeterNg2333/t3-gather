import { useSyncExternalStore } from 'react'
import { PROJECTILE_KINDS } from '@/shared/constants.ts'
import type { SkillService } from '@/plugins/lobby/skill/skill.service.ts'
import type { SavedEffects } from '@/plugins/lobby/fx/saved-effects.service.ts'
import { SavedEffectsBar } from '@/plugins/lobby/fx/SavedEffectsBar.tsx'
import type { LobbyService } from './lobby.service.ts'
import { SkillButton } from './SkillButton.tsx'

const LobbyControls = ({
  lobby,
  skills,
  saved,
}: {
  lobby: LobbyService
  skills: SkillService
  saved: SavedEffects
}) => {
  const selected = useSyncExternalStore(lobby.subscribe, () => lobby.get().projectile)
  const mounted = useSyncExternalStore(lobby.subscribe, () => Boolean(lobby.get().motion?.mount))
  const canMount = useSyncExternalStore(lobby.subscribe, () => {
    const state = lobby.get()
    return Boolean(state.motion && !state.arena.active && !state.frozen)
  })
  const canCast = useSyncExternalStore(lobby.subscribe, () => {
    const state = lobby.get()
    return Boolean(state.motion && !state.frozen)
  })
  return (
    <div className="flex flex-col items-center gap-1">
      <section
        aria-label="Office controls"
        className="flex items-center gap-1 whitespace-nowrap rounded-full bg-black/70 px-2 py-2 text-sm text-white shadow-lg sm:gap-2 sm:px-3 sm:text-base"
      >
        <span className="hidden lg:inline">
          {selected ? 'Click / Space to throw · Esc to move' : 'Click to move · WASD / arrows'}
        </span>
        <button
          type="button"
          aria-pressed={selected === null}
          onClick={() => lobby.selectProjectile(null)}
          className={`min-h-10 rounded-full px-2 py-1 sm:px-3 ${selected === null ? 'bg-white text-slate-950' : 'hover:bg-white/20'}`}
        >
          Move
        </button>
        <button
          type="button"
          aria-label={mounted ? 'Dismount horse' : 'Ride horse'}
          disabled={!canMount}
          onClick={lobby.toggleMount}
          className="min-h-10 rounded-full px-2 py-1 hover:bg-white/20 disabled:opacity-40 sm:px-3"
        >
          {mounted ? 'Dismount' : 'Ride'}
        </button>
        {PROJECTILE_KINDS.map((kind, index) => (
          <button
            key={kind}
            type="button"
            aria-pressed={selected === kind}
            onClick={() => lobby.selectProjectile(kind)}
            className={`min-h-10 rounded-full px-2 py-1 capitalize sm:px-3 ${selected === kind ? 'bg-white text-slate-950' : 'hover:bg-white/20'}`}
          >
            {index + 1} {kind}
          </button>
        ))}
        <SkillButton skills={skills} cast={() => lobby.castSkill()} disabled={!canCast} />
      </section>
      <SavedEffectsBar
        saved={saved}
        replay={(index) => lobby.replayEffect(index)}
        disabled={!canCast}
      />
    </div>
  )
}

export { LobbyControls }
