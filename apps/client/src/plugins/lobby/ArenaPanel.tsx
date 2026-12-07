import { useSyncExternalStore } from 'react'
import { ARENA } from '@/shared/lobby/arena.helper.ts'
import type { LobbyService } from './lobby.service.ts'

const ArenaPanel = ({ lobby }: { lobby: LobbyService }) => {
  const arena = useSyncExternalStore(lobby.subscribe, () => lobby.get().arena)
  return (
    <section className="space-y-4 p-4">
      <p>
        Walk into the marked arena south of the cafe to duel. Choose 1, 2 or 3, then click to aim or
        press Space to shoot. Each hit costs 10 HP. You respawn after 3 seconds.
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
      {arena.active && (
        <output aria-label="Arena health">
          {arena.hp} / {arena.maxHp} HP
        </output>
      )}
    </section>
  )
}

export { ArenaPanel }
