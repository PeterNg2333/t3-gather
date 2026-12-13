import { useEffect, useState, useSyncExternalStore } from 'react'
import { formatCountdown } from '@/shared/helpers/index.ts'
import { ARENA } from '@/shared/lobby/arena/arena.helper.ts'
import { castDamageOf } from '@/shared/lobby/skill/skill-balance.helper.ts'
import { powerOf, rarityOf } from '@/shared/lobby/skill/skill-budget.helper.ts'
import { parseSkillSpec } from '@/shared/lobby/skill/skill-spec.dto.ts'
import type { ArenaControls } from '@/plugins/lobby/types.ts'
import type { SkillService } from '@/plugins/lobby/skill/skill.service.ts'

const SkillCard = ({ skills }: { skills: SkillService }) => {
  const doc = useSyncExternalStore(skills.subscribe, () => skills.mine())
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((value) => value + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  const parsed = doc ? parseSkillSpec(doc.spec) : null
  if (!parsed?.ok)
    return (
      <p className="text-sm opacity-70">
        You have no skill yet. Type /skill and a description in the chat box to make one.
      </p>
    )
  const { spec } = parsed
  const wait = skills.readyInMs()
  return (
    <section aria-label="Your skill" className="space-y-1 rounded-xl bg-white/10 p-3">
      <h3 className="font-medium">
        {spec.name} · {rarityOf(spec)}
      </h3>
      <p className="text-sm opacity-80">{spec.flavor}</p>
      <p className="text-sm opacity-80">
        {spec.skillKind} · {spec.element} · {spec.shape} · {castDamageOf(spec.skillKind)} damage
        over {spec.hits} hits · status {spec.status.type} · cooldown{' '}
        {Math.round(spec.cooldownMs / 100) / 10} s · power {Math.round(powerOf(spec))}
      </p>
      <p className="text-sm opacity-80">Press 4 to cast it.</p>
      {wait > 0 && (
        <p className="text-xs opacity-70">You can save a new skill in {formatCountdown(wait)}.</p>
      )}
    </section>
  )
}

const ArenaPanel = ({ lobby, skills }: { lobby: ArenaControls; skills: SkillService }) => {
  const arena = useSyncExternalStore(lobby.subscribe, () => lobby.get().arena)
  const effects = useSyncExternalStore(lobby.subscribe, () => lobby.get().effects)
  return (
    <section className="space-y-4 p-4">
      <p>
        Walk south from the fountain to duel. Choose 1, 2 or 3, then click to aim or press Space to
        shoot. Each hit costs {ARENA.damage} HP. Press 4 to cast your saved skill. At 0 HP, you
        cannot move or attack until you respawn in {ARENA.respawnMs / 1000} seconds.
      </p>
      <label className="flex items-center justify-between gap-3">
        Maximum HP
        <input
          aria-label="Maximum HP"
          type="number"
          min={ARENA.minHp}
          max={ARENA.maxHp}
          step="1"
          defaultValue={arena.maxHp}
          disabled={arena.active}
          onBlur={(event) => {
            if (event.currentTarget.checkValidity())
              lobby.setMaxHp(Number(event.currentTarget.value))
            else event.currentTarget.value = String(arena.maxHp)
          }}
          className="w-24 rounded-lg bg-white/10 p-2"
        />
      </label>
      <p className="text-sm opacity-70">
        Choose 10–500 HP before entering. Your HP is visible to other players. Players outside the
        arena are protected from arena shots.
      </p>
      <SkillCard skills={skills} />
      {effects.length > 0 && (
        <ul aria-label="Active effects" className="flex flex-wrap gap-2 text-sm">
          {effects.map((effect) => (
            <li key={effect} className="rounded-lg bg-white/10 px-2 py-1">
              {effect}
            </li>
          ))}
        </ul>
      )}
      {arena.active && (
        <output aria-label="Arena health">
          {arena.hp} / {arena.maxHp} HP
        </output>
      )}
    </section>
  )
}

export { ArenaPanel }
