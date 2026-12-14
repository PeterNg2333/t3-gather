import { useRef, useState } from 'react'
import { SERVER_TIME, type SessionPort } from '@/kernel/sdk.ts'
import { APPEARANCE_SIZE, appearanceHeight } from '@/shared/assets/appearance-size.helper.ts'

const AppearanceSize = ({ session }: { session: SessionPort }) => {
  const saved = appearanceHeight(session.me.appearanceHeightTiles)
  const [draft, setDraft] = useState<number | null>(null)
  const [error, setError] = useState('')
  const saving = useRef<number | null>(null)
  const tiles = draft ?? saved
  const save = async () => {
    if (draft === null || saving.current === draft) return
    saving.current = draft
    setError('')
    try {
      if (draft !== session.me.appearanceHeightTiles)
        await session.data.update(
          { collection: 'members', id: session.me.uid },
          { appearanceHeightTiles: draft, updatedAt: SERVER_TIME },
        )
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the character size.')
    } finally {
      if (saving.current === draft) saving.current = null
      setDraft((current) => (current === draft ? null : current))
    }
  }
  return (
    <div className="space-y-1 text-sm">
      <label htmlFor="appearance-size" className="flex justify-between gap-2">
        <span>Character size</span>
        <output htmlFor="appearance-size">{tiles.toFixed(1)} tiles</output>
      </label>
      <input
        id="appearance-size"
        type="range"
        min={APPEARANCE_SIZE.min}
        max={APPEARANCE_SIZE.max}
        step={APPEARANCE_SIZE.step}
        value={tiles}
        aria-valuetext={`${tiles.toFixed(1)} tiles`}
        aria-describedby="appearance-size-limit"
        aria-busy={draft !== null}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={() => void save()}
        onKeyUp={() => void save()}
        onBlur={() => void save()}
        className="w-full accent-sky-400"
      />
      <p id="appearance-size-limit" className="text-xs opacity-70">
        Wide characters stop growing when a pose is {APPEARANCE_SIZE.max} tiles wide.
      </p>
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </div>
  )
}

export { AppearanceSize }
